"""Idempotent seed: the two IT technicians (real CPFs and emails)."""

import asyncio
import uuid

from lib.db import db, ensure_indexes

TECHS = [
    {"name": "Heberte", "cpf": "09463211675", "email": "heberte.danilo@gmail.com"},
    {"name": "Guilherme", "cpf": "12763811663", "email": "guilhermejmf01@gmail.com"},
]


async def main():
    await ensure_indexes()
    for t in TECHS:
        await db.technicians.update_one(
            {"name": t["name"]},
            {"$set": {"cpf": t["cpf"], "email": t["email"]},
             "$setOnInsert": {"id": str(uuid.uuid4()), "name": t["name"], "password_hash": None}},
            upsert=True,
        )
    print("technicians seeded")


asyncio.run(main())
