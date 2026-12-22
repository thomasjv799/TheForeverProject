"""Email alerts for important dates (#64), sent through Resend.

Once a day, at 08:00 in India, each member who turned alerts on gets one email
with the dated items that have come within a number of days they chose. What it
holds is gathered as that member, with the API's own visibility rules
(access.py). Off until asked for, and nothing is sent on a day with nothing due.
"""

import asyncio
import datetime
import html
import json
from dataclasses import dataclass, replace
from typing import Any
from urllib.parse import urlsplit

import asyncpg

from forever_api import db, logs
from forever_api.access import (
    AlertKind,
    Role,
    alert_kinds,
    functions_visible,
    shopping_visible,
    tasks_alerted,
    tasks_visible,
    vendor_payments_visible,
)
from forever_api.config import AlertsConfig, FetchJson, Settings
from forever_api.ids import new_id
from forever_api.membership import Caller

SEND_HOUR = 8  # in India
RESEND_URL = "https://api.resend.com/emails"

MAX_DAYS_AHEAD = 90
MAX_CHOICES = 5
# What a member who never chose has, once they turn alerts on.
DEFAULT_DAYS: dict[AlertKind, list[int]] = {
    "task": [7, 1], "vendor_payment": [14, 7, 1], "function": [7, 1], "shopping": [7, 1],
}
_DAYS_COLUMN: dict[AlertKind, str] = {
    "task": "task_days", "vendor_payment": "vendor_payment_days", "function": "function_days", "shopping": "shopping_days",
}

TEST_EVERY_SECONDS = 60
# One email's tries: how long each may take, and the waits between them.
ANSWER_WITHIN_SECONDS = 10.0
RETRY_AFTER_SECONDS = (1.0, 5.0)


# ── What a member chose ──────────────────────────────────────────────────────

def tidy(days: list[int]) -> list[int]:
    """Without repeats, furthest first."""
    return sorted(set(days), reverse=True)


async def get_alerts(conn: asyncpg.Connection, settings: Settings, caller: Caller) -> dict[str, Any]:
    row = await conn.fetchrow(
        "SELECT u.email, p.* FROM members m JOIN users u ON u.id = m.user_id"
        " LEFT JOIN alert_preferences p ON p.member_id = m.id WHERE m.id = $1", caller.member_id)
    assert row is not None  # the caller is a member
    items = await conn.fetch("SELECT kind, item_id, days FROM alert_items WHERE member_id = $1 ORDER BY kind, item_id", caller.member_id)
    chosen = row["member_id"] is not None
    return {
        "available": settings.alerts is not None,
        "email": row["email"],
        "kinds": alert_kinds(caller.role),
        "enabled": bool(row["enabled"]),
        "days": {kind: list(row[column]) if chosen else DEFAULT_DAYS[kind] for kind, column in _DAYS_COLUMN.items()},
        "items": [_item_json(r) for r in items],
    }


async def save_alerts(conn: asyncpg.Connection, caller: Caller, enabled: bool, days: dict[AlertKind, list[int]]) -> None:
    columns = list(_DAYS_COLUMN.values())
    await conn.execute(
        f"INSERT INTO alert_preferences (member_id, enabled, {', '.join(columns)}) VALUES ($1, $2, $3, $4, $5, $6)"
        " ON CONFLICT (member_id) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now(), "
        + ", ".join(f"{c} = EXCLUDED.{c}" for c in columns),
        caller.member_id, enabled, *(tidy(days[kind]) for kind in _DAYS_COLUMN),
    )


def _item_json(row: asyncpg.Record) -> dict[str, Any]:
    return {"kind": row["kind"], "itemId": row["item_id"], "days": list(row["days"])}


def _find(role: Role, kind: AlertKind) -> str:
    """SQL: the item with id $3, if the member may see it."""
    return {
        "task": f"SELECT 1 FROM tasks t WHERE {tasks_visible(role)} AND t.id = $3",
        "vendor_payment": ("SELECT 1 FROM vendor_payments p JOIN vendors v ON v.id = p.vendor_id"
                           f" WHERE {vendor_payments_visible(role)} AND p.id = $3"),
        "function": f"SELECT 1 FROM functions f WHERE {functions_visible(role)} AND f.id = $3",
        "shopping": f"SELECT 1 FROM shopping_items s WHERE {shopping_visible(role)} AND s.id = $3",
    }[kind]


async def set_item(conn: asyncpg.Connection, caller: Caller, kind: AlertKind, item_id: str, days: list[int]) -> dict[str, Any] | None:
    """Other days for one item; None if the caller can't see it."""
    if await conn.fetchval(_find(caller.role, kind), caller.workspace_id, caller.member_id, item_id) is None:
        return None
    row = await conn.fetchrow(
        "INSERT INTO alert_items (member_id, kind, item_id, days) VALUES ($1, $2, $3, $4)"
        " ON CONFLICT (member_id, kind, item_id) DO UPDATE SET days = EXCLUDED.days, updated_at = now() RETURNING *",
        caller.member_id, kind, item_id, tidy(days),
    )
    assert row is not None
    return _item_json(row)


async def clear_item(conn: asyncpg.Connection, caller: Caller, kind: AlertKind, item_id: str) -> None:
    await conn.execute("DELETE FROM alert_items WHERE member_id = $1 AND kind = $2 AND item_id = $3", caller.member_id, kind, item_id)


# ── What is due ──────────────────────────────────────────────────────────────

@dataclass(frozen=True)
class Due:
    """One dated item the member is to hear about."""
    kind: AlertKind
    id: str
    title: str
    due: datetime.date
    lead: int  # the chosen number of days it has reached
    detail: str | None = None
    date: str = ""  # which of a shopping item's dates: "trial", "pickup"
    amount: int | None = None
    vendor_id: str | None = None


def reached(days: list[int], due: datetime.date, today: datetime.date, last_sent: datetime.date | None) -> int | None:
    """The chosen number of days this date has come within since the last alert
    about it, or None if there's nothing new. After a missed morning that may be
    fewer days than chosen; of several passed at once, only the nearest counts."""
    left = (due - today).days
    lead = min((d for d in days if d >= left), default=None)
    if left < 0 or lead is None:
        return None
    if last_sent is not None and lead >= (due - last_sent).days:
        return None
    return lead


def _due_sql(role: Role) -> str:
    """Everything dated the member may be alerted about, from $3 (today) on, in
    one query: the daily run is one of these for each member. `theirs` is false
    for a task they'd only hear about by asking (alert_items)."""
    until = f"BETWEEN $3::date AND $3::date + {MAX_DAYS_AHEAD}"
    return f"""
WITH dated AS (
  SELECT 'task' AS kind, 3 AS rank, t.id, t.title, t.due, NULL::text AS detail, NULL::bigint AS amount,
         NULL::text AS vendor_id, '' AS date, 0 AS n, {tasks_alerted(role)} AS theirs
    FROM tasks t WHERE {tasks_visible(role)} AND t.status <> 'done' AND t.due {until}
  UNION ALL
  SELECT 'vendor_payment', 2, p.id, v.name, p.due, p.instalment, p.amount, v.id, '', 0, true
    FROM vendor_payments p JOIN vendors v ON v.id = p.vendor_id
   WHERE {vendor_payments_visible(role)} AND p.paid_on IS NULL AND v.status <> 'rejected' AND p.due {until}
  UNION ALL
  SELECT 'function', 1, f.id, f.name, f.date, f.venue, NULL, NULL, '', 0, true
    FROM functions f WHERE {functions_visible(role)} AND f.date {until}
  UNION ALL
  -- Each of an item's dates counts by itself. A bought one still has a rental to return.
  SELECT 'shopping', 4, s.id, s.title, x.due, x.label, NULL, NULL, x.label, x.n, true
    FROM shopping_items s
   CROSS JOIN LATERAL (VALUES (1, 'trial', s.trial_date, s.stage <> 'ready'), (2, 'pickup', s.pickup_date, s.stage <> 'ready'),
                              (3, 'rental pickup', s.rental_pickup, s.stage <> 'ready'), (4, 'rental return', s.rental_return, true)
                      ) AS x (n, label, due, open)
   WHERE {shopping_visible(role)} AND x.open AND x.due {until}
)
SELECT d.*, own.days AS own_days,
       (SELECT max(a.sent_on) FROM alerts_sent a
         WHERE a.member_id = $2 AND a.kind = d.kind AND a.item_id = d.id AND a.date = d.date AND a.due = d.due) AS last_sent
  FROM dated d
  LEFT JOIN alert_items own ON own.member_id = $2 AND own.kind = d.kind AND own.item_id = d.id
 WHERE d.theirs OR own.days IS NOT NULL
 ORDER BY d.due, d.rank, d.title, d.id, d.n"""


async def due_for(conn: asyncpg.Connection, caller: Caller, days: dict[AlertKind, list[int]], today: datetime.date) -> list[Due]:
    """What the member's email on `today` holds, soonest first."""
    found = []
    for r in await conn.fetch(_due_sql(caller.role), caller.workspace_id, caller.member_id, today):
        chosen = r["own_days"] if r["own_days"] is not None else days[r["kind"]]
        lead = reached(chosen, r["due"], today, r["last_sent"])
        if lead is not None:
            found.append(Due(r["kind"], r["id"], r["title"], r["due"], lead, r["detail"], r["date"], r["amount"], r["vendor_id"]))
    return found


# ── The email ────────────────────────────────────────────────────────────────

def app_origin(settings: Settings) -> str | None:
    """Where the app is: Google sends people back to the origin that serves it (ADR 0005)."""
    if settings.google is None:
        return None
    parts = urlsplit(settings.google.redirect_uri)
    return f"{parts.scheme}://{parts.netloc}"


def rupees(amount: int) -> str:
    """₹9,95,000: the last three digits, then pairs."""
    digits = str(amount)
    head, tail = digits[:-3], digits[-3:]
    pairs = []
    while head:
        pairs.insert(0, head[-2:])
        head = head[:-2]
    return "₹" + ",".join([*pairs, tail])


def _when(due: datetime.date, today: datetime.date) -> str:
    left = (due - today).days
    return "today" if left == 0 else "tomorrow" if left == 1 else f"in {left} days"


def _one_line(text: str) -> str:
    return " ".join(text.split())


def _about(item: Due) -> str:
    """The line under the title: what it is, with what the member typed as they typed it."""
    parts = {
        "task": ["Task"],
        "vendor_payment": ["Payment", item.detail, rupees(item.amount or 0)],
        "function": ["Function", item.detail],
        "shopping": ["Shopping", item.detail],
    }[item.kind]
    return " · ".join(_one_line(p) for p in parts if p)


def _path(item: Due) -> str:
    return {"task": "/tasks", "vendor_payment": f"/vendors/{item.vendor_id}", "function": f"/events/{item.id}", "shopping": "/shopping"}[item.kind]


@dataclass(frozen=True)
class Email:
    subject: str
    html: str
    text: str


_FOOT = "You turned these emails on in The Forever Project."


def _page(heading: str, body: str, origin: str | None) -> str:
    """`body` is HTML already. Styles are inline: many mail apps drop the rest."""
    change = f' <a href="{html.escape(origin)}/members" style="color:#6E675F">Change or stop them</a>.' if origin else ""
    return (
        '<!doctype html><html lang="en"><body style="margin:0;background:#FBF8F3;color:#1F1D1A;'
        'font-family:Inter,-apple-system,\'Segoe UI\',Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5">'
        '<div style="max-width:560px;margin:0 auto;padding:32px 20px">'
        f"<h1 style=\"font-family:'Playfair Display',Georgia,serif;font-weight:500;font-size:28px;line-height:1.2;margin:0 0 16px\">{html.escape(heading)}</h1>"
        f'{body}<p style="margin:24px 0 0;font-size:13px;color:#6E675F">{_FOOT}{change}</p></div></body></html>'
    )


def _together(items: list[Due]) -> list[Due]:
    """One shopping item's dates that fall on the same day, as one: "trial and pickup"."""
    joined: list[Due] = []
    for item in items:
        last = joined[-1] if joined else None
        if last and item.date and (last.kind, last.id, last.due) == (item.kind, item.id, item.due):
            joined[-1] = replace(last, detail=f"{last.detail} and {item.detail}")
        else:
            joined.append(item)
    return joined


def digest(items: list[Due], today: datetime.date, origin: str | None) -> Email:
    """One email for everything due. The subject names nothing, since it shows on a
    locked phone. The same items give the same email, which a retry relies on."""
    items = _together(items)
    count = "1 date" if len(items) == 1 else f"{len(items)} dates"
    first = _when(items[0].due, today)
    subject = f"{count} coming up, {first}" if len(items) == 1 else f"{count} coming up, the first {first}"
    heading = f"{count} coming up"
    rows, lines = [], []
    for item in items:
        title, about = _one_line(item.title), _about(item)
        when = f"{_when(item.due, today)}, {item.due:%a} {item.due.day} {item.due:%b %Y}"
        name = html.escape(title)
        if origin:
            name = f'<a href="{html.escape(origin + _path(item))}" style="color:#1F1D1A">{name}</a>'
        rows.append(
            '<div style="padding:14px 0;border-top:1px solid #E7E0D5">'
            f'<div style="font-weight:600;overflow-wrap:anywhere">{name}</div>'
            f'<div style="font-size:14px;color:#6E675F;overflow-wrap:anywhere">{html.escape(about)}</div>'
            f'<div style="font-size:14px;color:#1F1D1A">{when[0].upper()}{when[1:]}</div></div>'
        )
        lines.append(f"- {title}\n  {about}\n  {when[0].upper()}{when[1:]}")
    text = f"{heading}\n\n" + "\n\n".join(lines) + f"\n\n{_FOOT}"
    if origin:
        text += f"\nOpen the app: {origin}\nChange or stop these emails: {origin}/members"
    return Email(subject, _page(heading, "".join(rows), origin), text + "\n")


def sample(origin: str | None) -> Email:
    """The email "Send me a test" sends."""
    said = "This is a test. Alerts from The Forever Project reach you at this address, once a day at around 8 AM when something is due."
    link = f"\n{origin}\n" if origin else "\n"
    return Email("Test: your email alerts work", _page("Your email alerts work", f'<p style="margin:0">{said}</p>', origin), f"{said}\n{link}")


# ── Sending ──────────────────────────────────────────────────────────────────

class EmailFailed(Exception):
    """Resend refused the email, or didn't answer (status 0). `reason` is Resend's
    name for the error, never its message, which may quote an address."""

    def __init__(self, status: int, reason: str) -> None:
        super().__init__(f"{status} {reason}")
        self.status = status
        self.reason = reason


# Resend's 409 while an earlier request with the same key is still being handled.
IN_PROGRESS = "concurrent_idempotent_requests"


async def send(fetch_json: FetchJson, config: AlertsConfig, to: str, email: Email, key: str) -> None:
    """Hand one email to Resend. The same `key` within 24 hours sends nothing
    more, whatever happened to the answer the first time, so a passing fault or a
    lost answer is tried again. Never waits long: others are next in line."""
    headers = {
        "Authorization": f"Bearer {config.resend_api_key}",
        "Content-Type": "application/json",
        "Idempotency-Key": key,
        "User-Agent": "forever-api",  # Resend refuses requests without one, and Workers send none
    }
    payload = json.dumps({"from": config.sender, "to": [to], "subject": email.subject, "html": email.html, "text": email.text})
    failed = EmailFailed(0, "unreachable")
    for wait in (0.0, *RETRY_AFTER_SECONDS):
        if wait:
            await asyncio.sleep(wait)
        try:
            status, body = await asyncio.wait_for(fetch_json("POST", RESEND_URL, headers, payload), ANSWER_WITHIN_SECONDS)
        except Exception as exc:  # no answer at all; its type is all that is safe to log
            failed = EmailFailed(0, type(exc).__name__)
            continue
        if 200 <= status < 300:
            return
        name = body.get("name") if isinstance(body, dict) else None
        failed = EmailFailed(status, name if isinstance(name, str) else "unknown")
        if status != 429 and status < 500 and failed.reason != IN_PROGRESS:
            break
    if failed.reason == IN_PROGRESS:
        return  # Resend has this very email from a try whose answer was lost
    raise failed


async def claim_test(conn: asyncpg.Connection, caller: Caller) -> bool:
    """Whether the caller may have a test email now: one a minute, and this one counts."""
    columns = list(_DAYS_COLUMN.values())
    return await conn.fetchval(
        f"INSERT INTO alert_preferences AS p (member_id, test_sent_at, {', '.join(columns)}) VALUES ($1, now(), $2, $3, $4, $5)"
        " ON CONFLICT (member_id) DO UPDATE SET test_sent_at = now()"
        f" WHERE p.test_sent_at IS NULL OR p.test_sent_at <= now() - interval '{TEST_EVERY_SECONDS} seconds' RETURNING true",
        caller.member_id, *DEFAULT_DAYS.values(),
    ) is not None


async def send_test(conn: asyncpg.Connection, settings: Settings, caller: Caller) -> None:
    """To the address the caller signs in with, and no other. Raises EmailFailed."""
    assert settings.alerts is not None and settings.fetch_json is not None
    to = await conn.fetchval("SELECT u.email FROM members m JOIN users u ON u.id = m.user_id WHERE m.id = $1", caller.member_id)
    try:
        await send(settings.fetch_json, settings.alerts, str(to), sample(app_origin(settings)), f"alerts-test/{new_id()}")
    except EmailFailed as exc:
        logs.failure("alert_test_failed", exc, status=exc.status, reason=exc.reason)
        raise


# ── The daily run ────────────────────────────────────────────────────────────

async def _record(settings: Settings, member_id: str, items: list[Due], today: datetime.date) -> None:
    async with db.connect(settings.database_url) as conn:
        await conn.execute(
            "INSERT INTO alerts_sent (member_id, kind, item_id, date, due, lead, sent_on)"
            " SELECT $1, x.kind, x.item_id, x.date, x.due, x.lead, $7"
            "   FROM unnest($2::text[], $3::text[], $4::text[], $5::date[], $6::integer[]) AS x (kind, item_id, date, due, lead)"
            " ON CONFLICT DO NOTHING",
            member_id, [i.kind for i in items], [i.id for i in items], [i.date for i in items],
            [i.due for i in items], [i.lead for i in items], today,
        )


async def _alert(settings: Settings, row: asyncpg.Record, today: datetime.date) -> bool:
    """One member's email, if anything is due. True if it was sent."""
    assert settings.alerts is not None and settings.fetch_json is not None
    caller = Caller(row["user_id"], row["id"], row["workspace_id"], row["role"])
    async with db.connect(settings.database_url) as conn:
        items = await due_for(conn, caller, {kind: list(row[column]) for kind, column in _DAYS_COLUMN.items()}, today)
    if not items:
        return False
    try:
        await send(settings.fetch_json, settings.alerts, row["email"], digest(items, today, app_origin(settings)),
                   f"alerts/{caller.member_id}/{today.isoformat()}")
    except EmailFailed as exc:
        # Today's email went out, but recording it failed, and something has changed since.
        if (exc.status, exc.reason) != (409, "invalid_idempotent_request"):
            raise
    try:
        await _record(settings, caller.member_id, items, today)
    except Exception:  # sent but not recorded is sent again tomorrow, so it's worth a second try
        await _record(settings, caller.member_id, items, today)
    return True


async def run(settings: Settings, now: datetime.datetime) -> int:
    """The hourly job (forever_api.jobs). Returns how many emails it sent.

    Every other hour, and while alerts aren't set up, it leaves without a
    query: each one counts against Hyperdrive's daily quota (#19). One member's
    failure is logged, and their items wait for tomorrow's email.
    """
    if now.hour != SEND_HOUR or settings.alerts is None or settings.fetch_json is None:
        return 0
    today = now.date()
    async with db.connect(settings.database_url) as conn:
        members = await conn.fetch(
            "SELECT m.id, m.user_id, m.workspace_id, m.role, u.email, p.*"
            "  FROM alert_preferences p JOIN members m ON m.id = p.member_id JOIN users u ON u.id = m.user_id"
            " WHERE p.enabled AND NOT EXISTS (SELECT 1 FROM alerts_sent a WHERE a.member_id = m.id AND a.sent_on = $1)"
            " ORDER BY m.id", today)
    sent = 0
    for row in members:
        try:
            sent += await _alert(settings, row, today)
        except EmailFailed as exc:
            logs.failure("alert_email_failed", exc, status=exc.status, reason=exc.reason)
        except Exception as exc:
            logs.failure("alert_email_failed", exc)
    return sent
