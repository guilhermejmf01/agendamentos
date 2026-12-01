"""Technician (Heberte / Guilherme) auth + management of bookings and users."""

import hashlib
import secrets
import uuid
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from pymongo.errors import DuplicateKeyError

from lib.db import db
from lib.email import send_booking_notice, send_code, send_welcome
from lib.schedule import (RESOURCES, SHIFT_BY_ID, find_slot, is_business_day, max_date, now_local,
                          slot_start, today_local)
from lib.security import (SESSION_COOKIE, check_institutional, SESSION_TTL, check_password_strength, consume_code, create_code,
                          current_tech, hash_secret, only_digits, utcnow, verify_secret)
from models.schemas import AdminUserCreate, BatchBookingCreate, Booking, Message, TechCodeRequest, TechLogin, TechOut, TechSetPassword, UserOut
from routers.public import parse_date, sort_bookings, to_booking

router = APIRouter()


def tech_out(t: dict) -> TechOut:
    return TechOut(id=t["id"], name=t["name"], cpf=t["cpf"], email=t["email"])


def mask_email(e: str) -> str:
    local, _, dom = e.partition("@")
    return f"{local[:2]}***@{dom}"


async def find_tech(cpf: str) -> dict:
    t = await db.technicians.find_one({"cpf": only_digits(cpf)})
    if not t:
        raise HTTPException(404, "CPF não cadastrado como técnico")
    return t


# ---------- auth ----------
@router.post("/auth/request-code", response_model=Message)
async def tech_request_code(body: TechCodeRequest):
    t = await find_tech(body.cpf)
    code = await create_code(t["cpf"], "tech_password")
    await send_code(to=t["email"], name=t["name"], code=code, purpose="cadastrar sua senha de técnico")
    return Message(message=f"Código enviado para {mask_email(t['email'])}")


@router.post("/auth/set-password", response_model=Message)
async def tech_set_password(body: TechSetPassword):
    t = await find_tech(body.cpf)
    check_password_strength(body.password)
    await consume_code(t["cpf"], "tech_password", body.code)
    await db.technicians.update_one({"id": t["id"]}, {"$set": {"password_hash": hash_secret(body.password)}})
    return Message(message="Senha cadastrada com sucesso. Faça login.")


@router.post("/auth/login", response_model=TechOut)
async def tech_login(body: TechLogin, response: Response):
    t = await db.technicians.find_one({"cpf": only_digits(body.cpf)})
    if not t or not verify_secret(body.password, t.get("password_hash")):
        raise HTTPException(401, "CPF ou senha incorretos")
    token = secrets.token_urlsafe(32)
    await db.tech_sessions.insert_one({"token_hash": hashlib.sha256(token.encode()).hexdigest(),
                                       "tech_id": t["id"], "expires_at": utcnow() + SESSION_TTL})
    response.set_cookie(SESSION_COOKIE, token, httponly=True, secure=True, samesite="lax",
                        max_age=int(SESSION_TTL.total_seconds()), path="/")
    return tech_out(t)


@router.post("/auth/logout", response_model=Message)
async def tech_logout(request: Request, response: Response):
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        await db.tech_sessions.delete_one({"token_hash": hashlib.sha256(token.encode()).hexdigest()})
    response.delete_cookie(SESSION_COOKIE, path="/")
    return Message(message="Sessão encerrada")


@router.get("/auth/me", response_model=TechOut)
async def tech_me(tech: dict = Depends(current_tech)):
    return tech_out(tech)


# ---------- management ----------
@router.get("/admin/bookings", response_model=list[Booking])
async def admin_bookings(resource: Optional[str] = None, date: Optional[str] = None, shift: Optional[str] = None,
                         q: Optional[str] = None, include_past: bool = False,
                         date_from: Optional[str] = None, date_to: Optional[str] = None,
                         _: dict = Depends(current_tech)):
    f: dict = {}
    if resource:
        f["resource"] = resource
    if shift:
        f["shift"] = shift
    if date:
        f["date"] = date
    elif date_from and date_to:
        f["date"] = {"$gte": date_from, "$lte": date_to}
    elif not include_past:
        f["date"] = {"$gte": today_local().isoformat()}
    if q:
        rx = {"$regex": q.strip(), "$options": "i"}
        f["$or"] = [{"user_name": rx}, {"user_email": rx}, {"turma": rx}]
    docs = await db.bookings.find(f).to_list(5000)
    return [to_booking(b) for b in sort_bookings(docs)]


@router.delete("/admin/bookings/{id}", response_model=Message)
async def admin_delete_booking(id: str, bg: BackgroundTasks, _: dict = Depends(current_tech)):
    b = await db.bookings.find_one({"id": id})
    if not b:
        raise HTTPException(404, "Agendamento não encontrado")
    await db.bookings.delete_one({"id": id})
    bg.add_task(send_booking_notice, b, "cancelado", True)
    return Message(message="Agendamento cancelado")


@router.get("/admin/users", response_model=list[UserOut])
async def admin_users(_: dict = Depends(current_tech)):
    users = await db.users.find({}, {"_id": 0}).sort("name", 1).to_list(5000)
    today = today_local().isoformat()
    counts = {c["_id"]: c["n"] async for c in db.bookings.aggregate([
        {"$match": {"date": {"$gte": today}}}, {"$group": {"_id": "$user_id", "n": {"$sum": 1}}}])}
    return [UserOut(id=u["id"], name=u["name"], email=u["email"], has_pin=bool(u.get("pin_hash")),
                    created_at=u["created_at"], bookings_count=counts.get(u["id"], 0)) for u in users]


@router.post("/admin/users/{id}/reset-pin", response_model=Message)
async def admin_reset_pin(id: str, _: dict = Depends(current_tech)):
    r = await db.users.update_one({"id": id}, {"$set": {"pin_hash": None}})
    if not r.matched_count:
        raise HTTPException(404, "Usuário não encontrado")
    return Message(message="Senha redefinida. O usuário deverá criar uma nova senha no primeiro acesso.")


@router.delete("/admin/users/{id}", response_model=Message)
async def admin_delete_user(id: str, _: dict = Depends(current_tech)):
    r = await db.users.delete_one({"id": id})
    if not r.deleted_count:
        raise HTTPException(404, "Usuário não encontrado")
    await db.bookings.delete_many({"user_id": id, "date": {"$gte": today_local().isoformat()}})
    return Message(message="Usuário e seus agendamentos futuros foram removidos")


@router.post("/admin/users", response_model=UserOut)
async def admin_create_user(body: AdminUserCreate, bg: BackgroundTasks, _: dict = Depends(current_tech)):
    email = check_institutional(body.email)
    name = body.name.strip()
    if len(name) < 3:
        raise HTTPException(400, "Informe o nome completo")
    if not (len(body.pin) == 4 and body.pin.isdigit()):
        raise HTTPException(400, "A senha deve conter exatamente 4 números")
    if await db.users.find_one({"email": email}):
        raise HTTPException(409, "Já existe um usuário com este e-mail")
    doc = {"id": str(uuid.uuid4()), "name": name, "email": email, "pin_hash": hash_secret(body.pin),
           "created_at": utcnow()}
    try:
        await db.users.insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(409, "Já existe um usuário com este e-mail")
    bg.add_task(send_welcome, to=email, name=name)
    return UserOut(id=doc["id"], name=name, email=email, has_pin=True, created_at=doc["created_at"])


@router.post("/admin/bookings/batch", response_model=list[Booking])
async def admin_batch_booking(body: BatchBookingCreate, bg: BackgroundTasks, _: dict = Depends(current_tech)):
    """Technicians book several slots at once for a registered user. No 24h rule; business days and
    the 60-business-day limit still apply; slots that already started are rejected."""
    res = RESOURCES.get(body.resource)
    if not res:
        raise HTTPException(400, "Recurso inválido")
    d = parse_date(body.date)
    if not is_business_day(d):
        raise HTTPException(400, "Agendamentos apenas em dias úteis (segunda a sexta-feira, exceto feriados)")
    if d > max_date():
        raise HTTPException(400, "Agendamentos permitidos somente até 60 dias úteis à frente")
    user = await db.users.find_one({"id": body.user_id})
    if not user:
        raise HTTPException(404, "Usuário não encontrado")
    turma, qtd = None, None
    if res["extra"] == "turma":
        turma = (body.turma or "").strip()
        if not turma:
            raise HTTPException(400, "Identifique a turma de alunos")
    else:
        qtd = body.quantidade
        if not qtd:
            raise HTTPException(400, "Informe a quantidade de tablets")
    refs = list({(r.shift, r.slot): r for r in body.slots}.values())
    docs, problems = [], []
    for r in refs:
        slot = find_slot(r.shift, r.slot)
        if not slot:
            raise HTTPException(400, "Horário inválido")
        shift = SHIFT_BY_ID[r.shift]
        name = f"{shift['label']} · {slot['label']}"
        if slot_start(d, slot) <= now_local():
            problems.append(f"{name} (horário já iniciado)")
            continue
        key = {"date": d.isoformat(), "shift": r.shift, "slot": r.slot}
        if not res.get("shared") and await db.bookings.find_one({**key, "resource": body.resource}):
            problems.append(f"{name} (ocupado)")
            continue
        mine = await db.bookings.find_one({**key, "user_id": user["id"]})
        if mine:
            problems.append(f"{name} (usuário já tem {mine['resource_label']})")
            continue
        docs.append({"id": str(uuid.uuid4()), "resource": body.resource, "resource_label": res["label"], **key,
                     "shift_label": shift["label"], "slot_label": slot["label"], "start": slot["start"],
                     "end": slot["end"], "user_id": user["id"], "user_name": user["name"],
                     "user_email": user["email"], "turma": turma, "quantidade": qtd,
                     "exclusive": not res.get("shared", False), "created_at": utcnow()})
    if problems:
        raise HTTPException(409, "Nenhum horário foi agendado. Indisponíveis: " + "; ".join(problems))
    inserted: list[str] = []
    try:
        for doc in docs:
            await db.bookings.insert_one(doc)
            inserted.append(doc["id"])
    except DuplicateKeyError:
        await db.bookings.delete_many({"id": {"$in": inserted}})  # all-or-nothing
        raise HTTPException(409, "Um dos horários acabou de ser ocupado. Nenhum horário foi agendado.")
    docs = sort_bookings(docs)
    bg.add_task(send_booking_notice, [dict(x) for x in docs], "confirmado", True)
    return [to_booking(x) for x in docs]
