"""Ids and wire timestamps."""

import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone

# India has no daylight saving, so a fixed offset is exact (and needs no tzdata,
# which Pyodide may lack).
IST = timezone(timedelta(hours=5, minutes=30), "IST")


def new_id() -> str:
    """Opaque, time-ordered."""
    return str(uuid.uuid7())


def ist(instant: datetime | None) -> str | None:
    """An instant as ISO 8601 with the Asia/Kolkata offset, as the contract wants."""
    return instant.astimezone(IST).isoformat() if instant is not None else None


# Session cookies and MCP access tokens are secrets.token_urlsafe(32): 43
# characters of base64url. Anything else can't be one, so it's refused before a
# query is spent on it (each costs Hyperdrive quota, #19).
TOKEN_BYTES = 32
_TOKEN_SHAPE = re.compile(r"[A-Za-z0-9_-]{43}")


def new_token() -> str:
    return secrets.token_urlsafe(TOKEN_BYTES)


def could_be_token(value: str) -> bool:
    """True if value has the shape of a token new_token() makes."""
    return _TOKEN_SHAPE.fullmatch(value) is not None
