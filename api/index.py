"""Vercel serverless entrypoint: serves the FastAPI app for every /api/* request."""

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from server import app  # noqa: E402,F401
