"""Shared Mongo handle — import `client`/`db` from here (server.py, routers, seed.py)."""

import asyncio
import logging
import os
from pathlib import Path

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, IndexModel

load_dotenv(Path(__file__).parent.parent / ".env")

mongo_url = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]

# Serverless-safe Motor handle. A Motor client is bound to the event loop that first uses it;
# serverless runtimes (Vercel) may run requests on a fresh loop, which would raise
# "Event loop is closed". The client is therefore created once per running loop and reused
# for every request on that loop (in a normal uvicorn process that means exactly once).
_state: dict = {"client": None, "loop": None}


def get_client() -> AsyncIOMotorClient:
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        loop = None
    if _state["client"] is None or (loop is not None and _state["loop"] is not loop):
        _state["client"] = AsyncIOMotorClient(mongo_url, serverSelectionTimeoutMS=10000)
        _state["loop"] = loop
    return _state["client"]


class _LazyDatabase:
    """`db.bookings` / `db["bookings"]` resolve against the client of the current loop."""

    def __getattr__(self, name: str):
        return get_client()[DB_NAME][name]

    def __getitem__(self, name: str):
        return get_client()[DB_NAME][name]


db = _LazyDatabase()


def close_client() -> None:
    if _state["client"] is not None:
        _state["client"].close()
        _state["client"] = None
        _state["loop"] = None


logger = logging.getLogger(__name__)

# One entry per collection: every field a route filters, sorts, or dedupes on. Applied by ensure_indexes() at startup.
INDEXES: dict[str, list[IndexModel]] = {
    "status_checks": [IndexModel([("timestamp", DESCENDING)], name="timestamp_desc")],
    "users": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("email", ASCENDING)], name="email", unique=True),
    ],
    "bookings": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        # Exclusive resources (lab, projector) allow one booking per slot; tablets are shared (exclusive=False).
        IndexModel([("resource", ASCENDING), ("date", ASCENDING), ("shift", ASCENDING), ("slot", ASCENDING)],
                   name="resource_slot_exclusive", unique=True,
                   partialFilterExpression={"exclusive": {"$eq": True}}),
        IndexModel([("resource", ASCENDING), ("date", ASCENDING)], name="resource_date"),
        IndexModel([("user_id", ASCENDING), ("date", ASCENDING), ("shift", ASCENDING), ("slot", ASCENDING)],
                   name="user_slot", unique=True),
        IndexModel([("user_email", ASCENDING), ("date", ASCENDING)], name="email_date"),
        IndexModel([("date", ASCENDING)], name="date"),
    ],
    "technicians": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("cpf", ASCENDING)], name="cpf", unique=True),
    ],
    "tech_sessions": [
        IndexModel([("token_hash", ASCENDING)], name="token_hash", unique=True),
        IndexModel([("expires_at", ASCENDING)], name="expires_ttl", expireAfterSeconds=0),
    ],
    "verification_codes": [
        IndexModel([("key", ASCENDING), ("purpose", ASCENDING)], name="key_purpose", unique=True),
    ],
}


async def _migrate() -> None:
    """Idempotent: tablets became shared. Backfill `exclusive` and drop the old all-resources unique index."""
    try:
        await db.bookings.update_many({"exclusive": {"$exists": False}, "resource": "tablets"},
                                      {"$set": {"exclusive": False}})
        await db.bookings.update_many({"exclusive": {"$exists": False}, "resource": {"$ne": "tablets"}},
                                      {"$set": {"exclusive": True}})
        if "resource_slot" in await db.bookings.index_information():
            await db.bookings.drop_index("resource_slot")
    except Exception as exc:
        logger.error("migrate bookings: %s", exc)


async def ensure_indexes() -> None:
    await _migrate()
    for collection, models in INDEXES.items():
        for model in models:  # one at a time so a bad spec skips only itself
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:  # never block boot on an index; the log line names what to fix
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)


_indexes_ready = False


async def ensure_indexes_once() -> None:
    """Called from the first request (not a lifespan background task) — safe in serverless."""
    global _indexes_ready
    if _indexes_ready:
        return
    _indexes_ready = True
    await ensure_indexes()
