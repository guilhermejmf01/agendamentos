"""Transactional email sent by SMTP over SSL (default: Gmail).

Env (only from environment variables): SMTP_HOST (default smtp.gmail.com), SMTP_PORT (default 465),
SMTP_USER, SMTP_PASSWORD, EMAIL_FROM (sender address), EMAIL_FROM_NAME (display name).
"""

import ipaddress
import logging
import os
import re
from html import escape
from html.parser import HTMLParser
from urllib.parse import urlparse

import asyncio
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr, make_msgid

from fastapi import HTTPException

logger = logging.getLogger(__name__)

SMTP_TIMEOUT = 20

_SHORTENERS = ("bit.ly", "tinyurl.com", "t.co", "is.gd", "cutt.ly", "goo.gl", "rebrand.ly")
_CRED_ASK = ("reply with your password", "reply with the code", "send your password", "cvv",
             "send us your password", "enter your password below", "confirm your card number",
             "your full card number", "seed phrase", "recovery phrase", "verify your card",
             "social security number", "confirm your bank details")
_HOSTISH = re.compile(r"\b(?:https?://)?((?:[a-z0-9-]+\.)+[a-z]{2,})", re.I)


def _host_ok(host: str) -> bool:
    if not host or "xn--" in host:
        return False
    try:
        ipaddress.ip_address(host)
        return False
    except ValueError:
        pass
    return not any(host == s or host.endswith("." + s) for s in _SHORTENERS)


def _same_site(shown: str, real: str) -> bool:
    return shown == real or real.endswith("." + shown) or shown.endswith("." + real)


class _EmailScan(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags, self.urls, self.anchors = set(), [], []
        self._href, self._text = None, []

    def handle_starttag(self, tag, attrs):
        self.tags.add(tag.lower())
        self.urls += [v for k, v in attrs if k.lower() in ("href", "src") and v]
        if tag.lower() == "a":
            self._href = dict((k.lower(), v) for k, v in attrs).get("href")
            self._text = []

    def handle_data(self, data):
        if self._href is not None:
            self._text.append(data)

    def handle_endtag(self, tag):
        if tag.lower() == "a" and self._href is not None:
            self.anchors.append((self._href, "".join(self._text)))
            self._href, self._text = None, []


def _assert_safe_email(subject: str, html: str) -> None:
    scan = _EmailScan()
    scan.feed(html)
    if scan.tags & {"form", "input", "textarea", "select"}:
        raise ValueError("No forms or input fields in email (G2)")
    body = f"{subject}\n{html}".lower()
    for p in _CRED_ASK:
        if p in body:
            raise ValueError(f"Email asks the recipient for credentials: {p!r} (G2)")
    for url in scan.urls:
        low = url.strip().lower()
        if low.startswith(("mailto:", "tel:", "cid:", "#")):
            continue
        if not low.startswith("https://"):
            raise ValueError(f"Email links/assets must be absolute https: {url!r} (G3)")
        host = urlparse(low).hostname or ""
        if not _host_ok(host) or urlparse(low).username is not None:
            raise ValueError(f"Shortened, numeric-host or credential-bearing URL: {url!r} (G3)")
    for href, text in scan.anchors:
        real = urlparse(href.strip().lower()).hostname or ""
        if not real:
            continue
        for m in _HOSTISH.finditer(text):
            if not _same_site(m.group(1).lower(), real):
                raise ValueError(f"Anchor text {m.group(1)!r} ≠ real link host {real!r} (G3)")


def _html_to_text(html: str) -> str:
    """Plain-text alternative for the HTML body."""
    text = re.sub(r"(?i)<br\s*/?>|</p>|</tr>", "\n", html)
    text = re.sub(r"<[^>]+>", " ", text)
    from html import unescape
    lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in unescape(text).splitlines()]
    return "\n".join(ln for ln in lines if ln)


def _smtp_send(msg: EmailMessage, host: str, port: int, user: str, password: str) -> None:
    ctx = ssl.create_default_context()
    with smtplib.SMTP_SSL(host, port, context=ctx, timeout=SMTP_TIMEOUT) as server:
        server.login(user, password)
        server.send_message(msg)


async def send_email(*, to: str, subject: str, html: str) -> str | None:
    _assert_safe_email(subject, html)
    host = os.environ.get("SMTP_HOST") or "smtp.gmail.com"
    port = int(os.environ.get("SMTP_PORT") or 465)
    user = os.environ.get("SMTP_USER")
    password = os.environ.get("SMTP_PASSWORD")
    sender = os.environ.get("EMAIL_FROM")
    if not user or not password or not sender:
        missing = [k for k, v in (("SMTP_USER", user), ("SMTP_PASSWORD", password), ("EMAIL_FROM", sender)) if not v]
        logger.error(f"Email not configured: missing environment variable(s) {', '.join(missing)}")
        raise HTTPException(status_code=503, detail="Envio de e-mail temporariamente indisponível")

    msg = EmailMessage()
    msg["From"] = formataddr((os.environ.get("EMAIL_FROM_NAME", ""), sender.strip()))
    msg["To"] = to
    msg["Subject"] = subject
    msg_id = make_msgid(domain=sender.split("@")[-1].strip(" >"))
    msg["Message-ID"] = msg_id
    msg.set_content(_html_to_text(html))
    msg.add_alternative(html, subtype="html")

    try:
        await asyncio.to_thread(_smtp_send, msg, host, port, user, password)
        return msg_id
    except smtplib.SMTPAuthenticationError as e:
        # never log the password; smtp_code/first line of the server reply only
        logger.error(f"SMTP authentication failed for user {user} at {host}:{port} (code {e.smtp_code})")
    except (smtplib.SMTPException, OSError) as e:
        logger.error(f"SMTP send failed to {to} via {host}:{port}: {type(e).__name__}: {str(e)[:200]}")
    raise HTTPException(status_code=502, detail="Falha ao enviar o e-mail")


# Every booking notice is also copied to the school's supervision inbox (override with NOTIFY_EMAIL).
DEFAULT_NOTIFY_EMAIL = "supervisaomariadelourdes25@gmail.com"


def _notify_email() -> str:
    return (os.environ.get("NOTIFY_EMAIL") or DEFAULT_NOTIFY_EMAIL).strip().lower()


def _booking_html(*, title: str, greeting: str, who: str, b0: dict, when: str, slots: str, plural: bool,
                  extra: str, note: str) -> str:
    brand = escape(os.environ.get("EMAIL_FROM_NAME", ""))
    who_row = (f'<tr><td style="padding:4px 12px 4px 0;color:#475569">Usuário</td><td>{escape(who)}</td></tr>'
               if who else "")
    return (
        '<table role="presentation" width="100%"><tr><td style="padding:24px;font-family:Arial,sans-serif;color:#0F172A">'
        f'<p style="font-size:20px;font-weight:bold;color:#0C4A6E">{title}</p>'
        f'<p style="font-size:15px">Olá, {escape(greeting)}.</p>'
        '<table role="presentation" style="font-size:15px;border-collapse:collapse">'
        f'{who_row}'
        f'<tr><td style="padding:4px 12px 4px 0;color:#475569">Recurso</td><td><strong>{escape(b0["resource_label"])}</strong></td></tr>'
        f'<tr><td style="padding:4px 12px 4px 0;color:#475569">Data</td><td>{escape(when)}</td></tr>'
        f'<tr><td style="padding:4px 12px 4px 0;color:#475569;vertical-align:top">{"Horários" if plural else "Horário"}</td><td>{slots}</td></tr>'
        f'<tr><td style="padding:4px 12px 4px 0;color:#475569">Detalhe</td><td>{escape(extra)}</td></tr>'
        '</table>'
        f'<p style="font-size:14px;color:#475569">{escape(note)}</p>'
        f'<p style="font-size:12px;color:#888">Enviado por {brand} · Escola Municipal Maria de Lourdes Pinheiro.</p>'
        '</td></tr></table>'
    )


async def send_booking_notice(booking: dict | list[dict], kind: str, by_tech: bool = False) -> None:
    """kind: 'confirmado' | 'cancelado'. Accepts one booking or several of the same user/resource/date.
    Sent to the person who booked AND a copy to the supervision inbox.
    Never raises — a mail failure must not affect the booking."""
    from lib.schedule import WEEKDAYS_PT
    from datetime import date as _date
    items = booking if isinstance(booking, list) else [booking]
    if not items:
        return
    b0 = items[0]
    to = b0["user_email"]
    if is_test_address(to):
        logger.info(f"[TEST EMAIL] booking {kind} for {to} (+ copy to supervision): {[b['id'] for b in items]}")
        return
    d = _date.fromisoformat(b0["date"])
    when = f"{WEEKDAYS_PT[d.weekday()]}, {d.strftime('%d/%m/%Y')}"
    extra = f"Turma: {b0['turma']}" if b0.get("turma") else f"Quantidade: {b0.get('quantidade')} tablets"
    plural = len(items) > 1
    title = ("Agendamentos confirmados" if plural else "Agendamento confirmado") if kind == "confirmado" \
        else ("Agendamentos cancelados" if plural else "Agendamento cancelado")
    slots = "<br>".join(f"{escape(b['shift_label'])} · {escape(b['slot_label'])}" for b in items)
    subject = f"{title}: {b0['resource_label']} em {d.strftime('%d/%m/%Y')}"

    # 1) the person who booked
    note = ""
    if kind == "confirmado" and by_tech:
        note = "Este agendamento foi feito para você pela equipe técnica da escola."
    if kind == "cancelado":
        note = ("Este agendamento foi cancelado pela equipe técnica da escola."
                if by_tech else "Este agendamento foi cancelado por você.")
    try:
        await send_email(to=to, subject=subject, html=_booking_html(
            title=title, greeting=b0["user_name"], who="", b0=b0, when=when, slots=slots,
            plural=plural, extra=extra, note=note))
    except Exception as e:  # noqa: BLE001
        logger.error(f"booking notice failed for {b0.get('id')}: {e}")

    # 2) copy to supervision (skipped if the booker is the supervision inbox itself)
    sup = _notify_email()
    if not sup or sup == to.lower():
        return
    if kind == "confirmado":
        sup_note = ("Agendamento feito pela equipe técnica em nome do usuário." if by_tech
                    else "Agendamento feito pelo próprio usuário.")
    else:
        sup_note = ("Cancelado pela equipe técnica da escola." if by_tech
                    else "Cancelado pelo próprio usuário.")
    try:
        await send_email(to=sup, subject=f"[Supervisão] {subject} — {b0['user_name']}", html=_booking_html(
            title=title, greeting="Supervisão", who=f"{b0['user_name']} ({to})", b0=b0, when=when,
            slots=slots, plural=plural, extra=extra, note=sup_note))
    except Exception as e:  # noqa: BLE001
        logger.error(f"supervision copy failed for {b0.get('id')}: {e}")


async def send_welcome(*, to: str, name: str) -> None:
    """Account created by a technician. Never includes the PIN. Never raises."""
    if is_test_address(to):
        logger.info(f"[TEST EMAIL] welcome for {to}")
        return
    try:
        brand = escape(os.environ["EMAIL_FROM_NAME"])
        html = (
            '<table role="presentation" width="100%"><tr><td style="padding:24px;font-family:Arial,sans-serif;color:#0F172A">'
            '<p style="font-size:20px;font-weight:bold;color:#0C4A6E">Bem-vindo(a) ao agendamento de recursos</p>'
            f'<p style="font-size:15px">Olá, {escape(name)}.</p>'
            '<p style="font-size:15px">A equipe técnica criou seu cadastro no sistema de agendamento do Laboratório de '
            'Informática, Tablets educacionais e Projetor da Escola Municipal Maria de Lourdes Pinheiro.</p>'
            '<p style="font-size:15px">Sua senha de 4 números será informada pessoalmente pelos técnicos. Para agendar, '
            'use este e-mail institucional e essa senha. Se preferir outra senha, use a opção “Primeiro acesso” do site.</p>'
            f'<p style="font-size:12px;color:#888">Enviado por {brand}. Nunca pedimos sua senha por e-mail.</p>'
            '</td></tr></table>'
        )
        await send_email(to=to, subject="Seu cadastro no agendamento de recursos da escola", html=html)
    except Exception as e:  # noqa: BLE001
        logger.error(f"welcome email failed for {to}: {e}")


def is_test_address(email: str) -> bool:
    """Addresses whose local part starts with `test_` are QA accounts: code is logged, not emailed."""
    return email.lower().startswith("test_")


async def send_code(*, to: str, name: str, code: str, purpose: str) -> None:
    if is_test_address(to):
        logger.info(f"[TEST EMAIL] code for {to} ({purpose}): {code}")
        return
    brand = escape(os.environ["EMAIL_FROM_NAME"])
    subject = f"Seu código de verificação: {code}"
    html = (
        '<table role="presentation" width="100%"><tr><td style="padding:24px;font-family:Arial,sans-serif;color:#0F172A">'
        f'<p style="font-size:16px">Olá, {escape(name)}.</p>'
        f'<p style="font-size:15px">Use o código abaixo para {escape(purpose)} no sistema de agendamento '
        'da Escola Municipal Maria de Lourdes Pinheiro:</p>'
        f'<p style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#0C4A6E">{escape(code)}</p>'
        '<p style="font-size:14px;color:#475569">O código expira em 15 minutos. Digite-o apenas no site de '
        'agendamento. Se você não solicitou, ignore esta mensagem.</p>'
        f'<p style="font-size:12px;color:#888">Enviado por {brand}. Nunca pedimos sua senha por e-mail.</p>'
        '</td></tr></table>'
    )
    await send_email(to=to, subject=subject, html=html)
