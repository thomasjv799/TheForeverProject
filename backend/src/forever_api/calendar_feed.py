"""The private calendar feed (#22): one secret .ics link per member, for
Google Calendar and Apple Calendar to subscribe to. One-way: the app is the
source of truth.

The token in the URL is the credential, because calendar apps can't send
cookies. Only its hash is stored, so the URL is given out once, when it's
made. Each fetch runs as the member the link belongs to, looked up again every
time, and holds exactly what GET /calendar gives them (calendar_entries).
"""

from datetime import date, datetime, timedelta, timezone
from typing import Any

import asyncpg

from forever_api.calendar import calendar_entries
from forever_api.ids import IST, ist, new_token
from forever_api.membership import Caller
from forever_api.oauth import hash_secret
from forever_api.tasks import today

FEED_PATH = "/api/v1/calendar/feed/{token}.ics"

# From this many days ago to this many days after the wedding; a year ahead
# while there's no wedding date.
DAYS_BACK = 60
DAYS_AFTER_WEDDING = 60
DAYS_WITHOUT_A_WEDDING = 365

# A fetch records itself at most this often, so polling isn't a write each time.
FETCH_RECORDED_EVERY = timedelta(hours=1)

# Functions and appointments have a start time but no end.
TIMED_DURATION = "PT1H"

# Every UID ends with this, not the API's host, so moving to a custom domain
# doesn't make every subscriber's calendar drop and re-add each entry.
UID_SUFFIX = "theforeverproject"


# ── The link ─────────────────────────────────────────────────────────────────

def _link_json(row: asyncpg.Record) -> dict[str, Any]:
    return {"createdAt": ist(row["created_at"]), "lastFetchedAt": ist(row["last_fetched_at"])}


async def link(conn: asyncpg.Connection, caller: Caller) -> dict[str, Any] | None:
    row = await conn.fetchrow("SELECT * FROM calendar_feeds WHERE member_id = $1", caller.member_id)
    return _link_json(row) if row is not None else None


async def make_link(conn: asyncpg.Connection, caller: Caller, origin: str) -> dict[str, Any]:
    """A new link for the caller, replacing (and so revoking) any they had."""
    token = new_token()
    row = await conn.fetchrow(
        """
        INSERT INTO calendar_feeds (member_id, token_hash) VALUES ($1, $2)
        ON CONFLICT (member_id) DO UPDATE
            SET token_hash = EXCLUDED.token_hash, created_at = now(), last_fetched_at = NULL
        RETURNING *
        """,
        caller.member_id, hash_secret(token),
    )
    assert row is not None  # INSERT … RETURNING always returns the row
    return {"url": origin + FEED_PATH.format(token=token), **_link_json(row)}


async def revoke_link(conn: asyncpg.Connection, caller: Caller) -> bool:
    return await conn.fetchval(
        "DELETE FROM calendar_feeds WHERE member_id = $1 RETURNING true", caller.member_id
    ) is not None


# ── The feed ─────────────────────────────────────────────────────────────────

def window(wedding: date | None, on: date) -> tuple[date, date]:
    end = (max(wedding, on) + timedelta(days=DAYS_AFTER_WEDDING) if wedding is not None
           else on + timedelta(days=DAYS_WITHOUT_A_WEDDING))
    return on - timedelta(days=DAYS_BACK), end


async def feed(conn: asyncpg.Connection, token: str) -> str | None:
    """The .ics for the member whose link this is; None if there's no such
    link. (The route refuses a token that can't be one before connecting.)"""
    row = await conn.fetchrow(
        """
        SELECT m.id, m.user_id, m.workspace_id, m.role, w.wedding_date_time, f.last_fetched_at
        FROM calendar_feeds f
        JOIN members m ON m.id = f.member_id
        JOIN workspaces w ON w.id = m.workspace_id
        WHERE f.token_hash = $1
        """,
        hash_secret(token),
    )
    if row is None:
        return None
    caller = Caller(row["user_id"], row["id"], row["workspace_id"], row["role"])
    wedding = row["wedding_date_time"].astimezone(IST).date() if row["wedding_date_time"] else None
    start, end = window(wedding, today())
    entries = await calendar_entries(conn, caller, start, end)
    now = datetime.now(timezone.utc)
    if row["last_fetched_at"] is None or now - row["last_fetched_at"] >= FETCH_RECORDED_EVERY:
        await conn.execute("UPDATE calendar_feeds SET last_fetched_at = $2 WHERE member_id = $1", row["id"], now)
    return render(entries, now)


# ── iCalendar (RFC 5545) ─────────────────────────────────────────────────────

VTIMEZONE = [
    # India has had no daylight saving since 1945, so one fixed rule is exact.
    "BEGIN:VTIMEZONE", "TZID:Asia/Kolkata",
    "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:+0530", "TZOFFSETTO:+0530", "TZNAME:IST",
    "END:STANDARD", "END:VTIMEZONE",
]


def _text(value: str) -> str:
    """A TEXT value with its special characters escaped."""
    return (value.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,")
            .replace("\r\n", "\\n").replace("\n", "\\n").replace("\r", "\\n"))


def _fold(line: str) -> str:
    """A content line folded at 75 octets (a continuation's leading space
    counts), never inside a UTF-8 character."""
    parts: list[str] = []
    current, size, limit = "", 0, 75
    for char in line:
        width = len(char.encode())
        if size + width > limit:
            parts.append(current)
            current, size, limit = "", 0, 74
        current += char
        size += width
    parts.append(current)
    return "\r\n ".join(parts)


def _event(entry: dict[str, Any], stamp: str) -> list[str]:
    day = date.fromisoformat(entry["date"])
    title = entry["title"] if entry["kind"] != "task" else f"Due: {entry['title']}"
    lines = ["BEGIN:VEVENT", f"UID:{entry['kind']}-{entry['id']}@{UID_SUFFIX}", f"DTSTAMP:{stamp}",
             f"SUMMARY:{_text(title)}"]
    if entry["time"]:
        hours, minutes = entry["time"].split(":")
        lines += [f"DTSTART;TZID=Asia/Kolkata:{day:%Y%m%d}T{hours}{minutes}00", f"DURATION:{TIMED_DURATION}"]
    else:
        lines += [f"DTSTART;VALUE=DATE:{day:%Y%m%d}", f"DTEND;VALUE=DATE:{day + timedelta(days=1):%Y%m%d}"]
    if entry["place"]:
        lines.append(f"LOCATION:{_text(entry['place'])}")
    if entry["timeNote"]:
        lines.append(f"DESCRIPTION:{_text(entry['timeNote'])}")
    lines.append("END:VEVENT")
    return lines


def render(entries: list[dict[str, Any]], now: datetime) -> str:
    stamp = now.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    lines = [
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//The Forever Project//Wedding calendar//EN",
        "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:Wedding", "X-WR-TIMEZONE:Asia/Kolkata",
        # A hint; Google refreshes on its own schedule whatever this says.
        "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H",
        *VTIMEZONE,
    ]
    for entry in entries:
        lines += _event(entry, stamp)
    lines.append("END:VCALENDAR")
    return "".join(_fold(line) + "\r\n" for line in lines)
