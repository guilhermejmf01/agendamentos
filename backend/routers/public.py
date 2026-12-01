"""Public (no-login) endpoints: config, availability, first access/PIN, bookings."""

import uuid
from datetime import date as Date

from fastapi import APIRouter, BackgroundTasks, HTTPException
from pymongo.errors import DuplicateKeyError

from lib.db import db
from lib.email import send_booking_notice, send_code
from lib.schedule import (MSG_24H, RESOURCES, SHIFTS, find_slot, holiday_name, holidays_between,
                          is_business_day, is_locked, max_date, now_local, slot_start, sort_key, today_local)
from lib.security import (EMAIL_DOMAIN, check_institutional, consume_code, create_code, hash_secret,
                          normalize_email, utcnow, verify_secret)
from models.schemas import (AppConfig, Availability, Booking, BookingCreate, CancelRequest, CodeRequest,
                            Holiday, Message, ResourceDef, SetPin, ShiftDef, SlotStatus)

router = APIRouter()


def parse_date(v: str) -> Date:
    try:
        return Date.fromisoformat(v)
    except ValueError:
        raise HTTPException(400, "Data inválida")


def to_booking(doc: dict) -> Booking:
    return Booking(**{k: v for k, v in doc.items() if k != "_id"})


def sort_bookings(docs: list[dict]) -> list[dict]:
    return sorted(docs, key=lambda b: sort_key(b["date"], b["shift"], b["slot"]))


@router.get("/config", response_model=AppConfig)
async def get_config():
    today, maxd = today_local(), max_date()
    return AppConfig(
        today=today.isoformat(),
        now=now_local().isoformat(),
        max_date=maxd.isoformat(),
        resources=[ResourceDef(id=k, **v) for k, v in RESOURCES.items()],
        shifts=[ShiftDef(**s) for s in SHIFTS],
        holidays=[Holiday(date=d.isoformat(), name=n) for d, n in holidays_between(today, maxd)],
        email_domain=EMAIL_DOMAIN,
    )


@router.get("/availability", response_model=Availability)
async def availability(resource: str, date: str):
    if resource not in RESOURCES:
        raise HTTPException(404, "Recurso inexistente")
    d = parse_date(date)
    reason = None
    if d.weekday() >= 5:
        reason = "Agendamentos apenas de segunda a sexta-feira"
    elif holiday_name(d):
        reason = f"Feriado nacional: {holiday_name(d)}"
    shared = RESOURCES[resource].get("shared", False)
    booked: dict[tuple, list[dict]] = {}
    async for b in db.bookings.find({"resource": resource, "date": d.isoformat()}).sort("created_at", 1):
        booked.setdefault((b["shift"], b["slot"]), []).append(b)
    slots: list[SlotStatus] = []
    for shift in SHIFTS:
        for s in shift["slots"]:
            items = booked.get((shift["id"], s["id"]), [])
            closed = bool(reason or is_locked(d, s) or d > max_date())
            by, detail = None, None
            if items and not shared:
                status, by = "ocupado", items[0]["user_name"]
                detail = f"Turma: {items[0]['turma']}" if items[0].get("turma") else f"{items[0].get('quantidade')} tablets"
            else:
                status = "bloqueado" if closed else "disponivel"
                if items:  # shared resource (tablets): list who already booked
                    by = ", ".join(b["user_name"] for b in items)
                    total = sum(b.get("quantidade") or 0 for b in items)
                    detail = f"{len(items)} agendamento(s) · {total} tablets"
            slots.append(SlotStatus(shift=shift["id"], slot=s["id"], label=s["label"], start=s["start"],
                                    end=s["end"], status=status, booked_by=by, detail=detail,
                                    started=slot_start(d, s) <= now_local(), bookings_count=len(items)))
    return Availability(resource=resource, date=d.isoformat(), business_day=reason is None,
                        reason=reason, slots=slots)


@router.post("/users/request-code", response_model=Message)
async def request_user_code(body: CodeRequest):
    email = check_institutional(body.email)
    user = await db.users.find_one({"email": email})
    name = (body.name or "").strip() or (user or {}).get("name", "")
    if len(name) < 3:
        raise HTTPException(400, "Informe seu nome completo")
    code = await create_code(email, "user_pin", {"name": name})
    await send_code(to=email, name=name, code=code, purpose="criar sua senha de 4 números")
    return Message(message=f"Código enviado para {email}")


@router.post("/users/set-pin", response_model=Message)
async def set_pin(body: SetPin):
    email = check_institutional(body.email)
    if not (len(body.pin) == 4 and body.pin.isdigit()):
        raise HTTPException(400, "A senha deve conter exatamente 4 números")
    extra = await consume_code(email, "user_pin", body.code)
    user = await db.users.find_one({"email": email})
    if user:
        update = {"pin_hash": hash_secret(body.pin)}
        if extra.get("name"):
            update["name"] = extra["name"]
        await db.users.update_one({"id": user["id"]}, {"$set": update})
    else:
        await db.users.insert_one({"id": str(uuid.uuid4()), "name": extra.get("name", ""), "email": email,
                                   "pin_hash": hash_secret(body.pin), "created_at": utcnow()})
    return Message(message="Senha de 4 números cadastrada com sucesso")


async def auth_user(email: str, pin: str) -> dict:
    user = await db.users.find_one({"email": normalize_email(email)})
    if not user or not user.get("pin_hash"):
        raise HTTPException(403, "E-mail não cadastrado. Faça o primeiro acesso para criar sua senha.")
    if not verify_secret(pin, user["pin_hash"]):
        raise HTTPException(403, "Senha de 4 números incorreta")
    return user


@router.post("/bookings", response_model=Booking)
async def create_booking(body: BookingCreate, bg: BackgroundTasks):
    res = RESOURCES.get(body.resource)
    slot = find_slot(body.shift, body.slot)
    if not res or not slot:
        raise HTTPException(400, "Recurso ou horário inválido")
    d = parse_date(body.date)
    if not is_business_day(d):
        raise HTTPException(400, "Agendamentos apenas em dias úteis (segunda a sexta-feira, exceto feriados)")
    if is_locked(d, slot):
        raise HTTPException(400, MSG_24H)
    if d > max_date():
        raise HTTPException(400, "Agendamentos permitidos somente até 60 dias úteis à frente")
    turma, qtd = None, None
    if res["extra"] == "turma":
        turma = (body.turma or "").strip()
        if not turma:
            raise HTTPException(400, "Identifique a turma de alunos")
    else:
        qtd = body.quantidade
        if not qtd:
            raise HTTPException(400, "Informe a quantidade de tablets")
    user = await auth_user(body.email, body.pin)
    key = {"date": d.isoformat(), "shift": body.shift, "slot": body.slot}
    if not res.get("shared") and await db.bookings.find_one({**key, "resource": body.resource}):
        raise HTTPException(409, "Este horário já está ocupado para este recurso")
    mine = await db.bookings.find_one({**key, "user_id": user["id"]})
    if mine:
        raise HTTPException(409, f"Você já possui agendamento neste horário ({mine['resource_label']})")
    shift = next(s for s in SHIFTS if s["id"] == body.shift)
    doc = {"id": str(uuid.uuid4()), "resource": body.resource, "resource_label": res["label"], **key,
           "shift_label": shift["label"], "slot_label": slot["label"], "start": slot["start"], "end": slot["end"],
           "user_id": user["id"], "user_name": user["name"], "user_email": user["email"],
           "turma": turma, "quantidade": qtd, "exclusive": not res.get("shared", False), "created_at": utcnow()}
    try:
        await db.bookings.insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(409, "Este horário acabou de ser ocupado. Escolha outro.")
    bg.add_task(send_booking_notice, dict(doc), "confirmado")
    return to_booking(doc)


@router.post("/bookings/mine", response_model=list[Booking])
async def my_bookings(body: CancelRequest):
    """Requires email + 4-digit PIN before listing the user's upcoming bookings."""
    user = await auth_user(body.email, body.pin)
    docs = await db.bookings.find({"user_id": user["id"], "date": {"$gte": today_local().isoformat()}}).to_list(1000)
    return [to_booking(b) for b in sort_bookings(docs)]


@router.post("/bookings/{id}/cancel", response_model=Message)
async def cancel_booking(id: str, body: CancelRequest, bg: BackgroundTasks):
    b = await db.bookings.find_one({"id": id})
    if not b:
        raise HTTPException(404, "Agendamento não encontrado")
    user = await auth_user(body.email, body.pin)
    if b["user_id"] != user["id"]:
        raise HTTPException(403, "Você só pode cancelar os seus próprios agendamentos")
    await db.bookings.delete_one({"id": id})
    bg.add_task(send_booking_notice, b, "cancelado")
    return Message(message="Agendamento cancelado")
