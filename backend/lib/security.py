"""Hashing, verification codes and technician session handling."""

import hashlib
import hmac
import re
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, Request

from lib.db import db

EMAIL_DOMAIN = "@edu.montesclaros.mg.gov.br"
SESSION_COOKIE = "tec_session"
SESSION_TTL = timedelta(hours=12)
CODE_TTL = timedelta(minutes=15)


def hash_secret(secret: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", secret.encode(), salt.encode(), 200_000)
    return f"{salt}${dk.hex()}"


def verify_secret(secret: str, stored: str | None) -> bool:
    if not stored or "$" not in stored:
        return False
    salt, h = stored.split("$", 1)
    dk = hashlib.pbkdf2_hmac("sha256", secret.encode(), salt.encode(), 200_000)
    return hmac.compare_digest(dk.hex(), h)


def normalize_email(email: str) -> str:
    return email.strip().lower()


def check_institutional(email: str) -> str:
    e = normalize_email(email)
    if not re.fullmatch(r"[a-z0-9._%+\-]+" + re.escape(EMAIL_DOMAIN), e):
        raise HTTPException(400, f"Use obrigatoriamente o e-mail institucional ({EMAIL_DOMAIN})")
    return e


def only_digits(v: str) -> str:
    return re.sub(r"\D", "", v or "")


def valid_cpf(cpf: str) -> bool:
    c = only_digits(cpf)
    if len(c) != 11 or c == c[0] * 11:
        return False
    for n in (9, 10):
        s = sum(int(c[i]) * (n + 1 - i) for i in range(n))
        d = (s * 10) % 11 % 10
        if d != int(c[n]):
            return False
    return True


def check_password_strength(pw: str) -> None:
    if len(pw) < 8 or not re.search(r"[A-Za-z]", pw) or not re.search(r"\d", pw):
        raise HTTPException(400, "A senha deve ter no mínimo 8 caracteres, contendo letras e números")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


async def create_code(key: str, purpose: str, extra: dict | None = None) -> str:
    """Store a fresh 6-digit code for (key, purpose); rate-limited to one per 60s."""
    existing = await db.verification_codes.find_one({"key": key, "purpose": purpose})
    if existing and utcnow() - aware(existing["created_at"]) < timedelta(seconds=60):
        raise HTTPException(429, "Aguarde 1 minuto antes de solicitar um novo código")
    code = f"{secrets.randbelow(1_000_000):06d}"
    await db.verification_codes.update_one(
        {"key": key, "purpose": purpose},
        {"$set": {"key": key, "purpose": purpose, "code_hash": hash_secret(code), "attempts": 0,
                  "created_at": utcnow(), "extra": extra or {}}},
        upsert=True,
    )
    return code


async def consume_code(key: str, purpose: str, code: str) -> dict:
    doc = await db.verification_codes.find_one({"key": key, "purpose": purpose})
    if not doc or utcnow() - aware(doc["created_at"]) > CODE_TTL:
        raise HTTPException(400, "Código expirado ou não solicitado. Solicite um novo código.")
    if doc.get("attempts", 0) >= 5:
        raise HTTPException(400, "Muitas tentativas. Solicite um novo código.")
    if not verify_secret(code.strip(), doc["code_hash"]):
        await db.verification_codes.update_one({"_id": doc["_id"]}, {"$inc": {"attempts": 1}})
        raise HTTPException(400, "Código de verificação inválido")
    await db.verification_codes.delete_one({"_id": doc["_id"]})
    return doc.get("extra") or {}


async def current_tech(request: Request) -> dict:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise HTTPException(401, "Não autenticado")
    sess = await db.tech_sessions.find_one({"token_hash": hashlib.sha256(token.encode()).hexdigest()})
    if not sess or aware(sess["expires_at"]) < utcnow():
        raise HTTPException(401, "Sessão expirada")
    tech = await db.technicians.find_one({"id": sess["tech_id"]}, {"_id": 0})
    if not tech:
        raise HTTPException(401, "Não autenticado")
    return tech
