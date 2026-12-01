# SPEC — Agendamento E. M. Maria de Lourdes Pinheiro

Public booking site (pt-BR) for teachers/supervisors/director + technician admin panel.

## Rules
- Resources: laboratorio (needs `turma`), tablets (needs `quantidade` 1-200), projetor (needs `turma`).
- Shifts/slots (backend/lib/schedule.py): manhã m1-m5, tarde t1-t5, noite n0 (Pré-horário), n1-n4 (Primeiro a Quarto horário). Slot start times are estimates (editable in schedule.py).
- Only Mon-Fri, excluding national holidays (fixed + Sexta-feira Santa). Up to 60 business days ahead.
- Slot start must be >= 24h from now (America/Sao_Paulo) else 400 "o agendamento deve ser feito com ao menos 24h de antecedência".
- One booking per resource/date/shift/slot (unique index); same user can't hold two resources in the same date/shift/slot (unique index) -> 409.

## Users (no login)
- First access: name + email (must end @edu.montesclaros.mg.gov.br) -> 6-digit code e-mailed (Resend, Emergent-managed) -> create 4-digit PIN. Repeating the flow resets the PIN.
- Booking & self-cancel require email + PIN.
- QA: emails whose local part starts with `test_` are NOT emailed; code is logged in /var/log/supervisor/backend.err.log as `[TEST EMAIL] code for ...`.

## Technicians (admin)
- Collection `technicians` seeded by `python seed.py` (Heberte 09463211675 heberte.danilo@gmail.com, Guilherme 12763811663 guilhermejmf01@gmail.com).
- First access: CPF -> code to technician's email -> password (>=8 chars, letters + numbers). Login CPF + password -> httpOnly cookie `tec_session` (12h).
- /admin: bookings list (filters resource/shift/date/search/include past, cancel) and users (reset PIN, delete user + their future bookings).

## API (all /api)
GET /config, GET /availability?resource&date, POST /users/request-code, POST /users/set-pin,
POST /bookings, POST /bookings/mine {email,pin} (PIN required, 403 otherwise), POST /bookings/{id}/cancel,
POST /auth/request-code, POST /auth/set-password, POST /auth/login, POST /auth/logout, GET /auth/me,
GET /admin/bookings, DELETE /admin/bookings/{id}, GET /admin/users, POST /admin/users/{id}/reset-pin, DELETE /admin/users/{id}

## Update 2
- Public pages show only slot names (no clock times); times remain in schedule.py for the 24h rule.
- E-mail to the user on booking confirmed and on cancel (self or by technician) — lib/email.py send_booking_notice, sent via BackgroundTasks; failures only logged. test_ addresses are logged, not sent.
- Admin tab "Visão da semana": Mon–Fri grid of all shifts/slots with every booking, week navigation, "Imprimir" (print CSS = A4 landscape, only the grid). Uses GET /admin/bookings?date_from&date_to.

## Update 3 (technician-only)
- POST /admin/users {name,email,pin}: technician creates a ready-to-use user (institutional domain, 4-digit PIN); welcome e-mail WITHOUT the PIN (send_welcome).
- POST /admin/bookings/batch {user_id,resource,date,slots[{shift,slot}],turma|quantidade}: several slots at once for a registered user. NO 24h rule; business-day + 60-business-day limits apply; already-started slots rejected. All-or-nothing (409 lists unavailable slots). One summary e-mail to the user.
- SlotStatus gained `started: bool`.
- Admin tabs: Agendamentos · Agendar vários horários · Visão da semana · Usuários (with "Novo usuário" dialog).

## Update 4
- Tablets are SHARED: unlimited bookings per slot by different users (RESOURCES["tablets"]["shared"]=True). Lab/projector stay exclusive.
- Bookings carry `exclusive` (False for tablets); unique index `resource_slot_exclusive` is partial on exclusive=true. Startup `_migrate()` in lib/db.py backfills `exclusive` and drops the old `resource_slot` index (idempotent, runs in prod too).
- Same user still can't hold two bookings in the same date/shift/slot (any resource).
- Availability for tablets stays "disponivel" with bookings_count, booked_by (names) and detail ("N agendamento(s) · X tablets").

## Update 5 — Vercel-ready, no Emergent dependencies
- vercel.json + api/index.py (FastAPI as serverless function for /api/*), root requirements.txt, .vercelignore.
- @emergentbase/overlay and @emergentbase/visual-edits removed (package.json, yarn.lock, vite.config.ts). emergentintegrations removed from requirements.
- Email: SMTP over SSL (smtplib.SMTP_SSL via asyncio.to_thread, timeout 20s). Env SMTP_HOST (smtp.gmail.com), SMTP_PORT (465), SMTP_USER, SMTP_PASSWORD, EMAIL_FROM, EMAIL_FROM_NAME. Missing config -> 503 "Envio de e-mail temporariamente indisponível"; auth/send failure -> 502 "Falha ao enviar o e-mail". test_ addresses still skip sending.
- lib/db.py: lazy Motor client per running event loop (`db` is a proxy), no lifespan; ensure_indexes_once() runs inline on first request via middleware in server.py.

## Update 6
- Every booking notice (confirmed and cancelled, by user or technician, any resource) is also sent as a separate copy to the supervision inbox: NOTIFY_EMAIL env, default supervisaomariadelourdes25@gmail.com (lib/email.py DEFAULT_NOTIFY_EMAIL). Subject prefixed "[Supervisão]" and includes the user's name/email. Skipped for test_ users.
