"""Ids and wire timestamps."""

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
