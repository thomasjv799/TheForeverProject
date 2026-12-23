"""Who else a Partner's email alerts go to (#64): up to five people, each
asked by email to confirm from their own inbox before any alert is sent.

The confirmation email is the one thing here that reaches someone who never
asked for it, so it says nothing of the plan, and how many go out is limited:
a few in all to an address that doesn't confirm, and so many a day from a
workspace, whatever is added and removed in between.
"""

import datetime
import html
import re
from typing import Any

import asyncpg

from forever_api import alerts, logs
from forever_api.access import may_add_alert_recipients
from forever_api.config import Settings
from forever_api.ids import IST, ist, new_id, new_token
from forever_api.membership import Caller
from forever_api.oauth import hash_secret
from forever_api.problems import Problem, not_found

MAX_RECIPIENTS = 5
CONFIRM_WITHIN = datetime.timedelta(days=7)

# Limits on confirmation emails.
ASK_AGAIN_AFTER = datetime.timedelta(minutes=10)  # by one Partner, to one address
A_DAY = datetime.timedelta(days=1)
MOST_UNANSWERED = 3  # in all, from one workspace to an address that doesn't confirm
MOST_FROM_A_WORKSPACE = 15  # a day

# Where dots in the name make no difference.
_DOTLESS = ("gmail.com", "googlemail.com")

# One bare address: Resend reads "Name <address>" and commas in what it's given.
_ADDRESS = re.compile(
    r"[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*"
    r"@([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])"
)


class TooSoon(Exception):
    """Over a limit on confirmation emails, for this many seconds more."""

    def __init__(self, title: str, wait: datetime.timedelta) -> None:
        super().__init__(title)
        self.title = title
        self.seconds = max(1, int(wait.total_seconds()) + 1)


def tidy_name(name: str) -> str:
    """Raises ValueError, in words that follow "Name"."""
    tidied = " ".join(name.split())
    if not tidied:
        raise ValueError("can't be empty")
    if len(tidied) > alerts.MAX_NAME:
        raise ValueError(f"can be at most {alerts.MAX_NAME} characters")
    if any(alerts.is_control(c) or c in alerts.LINK_CHARACTERS for c in tidied):
        raise ValueError("can't have a link or any of < > @ / \\ : in it")
    return tidied


def tidy_email(email: str) -> str:
    tidied = email.strip().lower()
    if len(tidied) > 254 or len(tidied.split("@")[0]) > 64 or not _ADDRESS.fullmatch(tidied):
        raise ValueError("must be an email address")
    return tidied


def _inbox(email: str) -> str:
    """What the limits count by: a hash of the inbox an address reaches, so
    "mum+1@" and "mum+2@" are one."""
    name, domain = email.split("@")
    name = name.split("+")[0] or name
    if domain in _DOTLESS:
        name, domain = name.replace(".", ""), _DOTLESS[0]
    return hash_secret(f"{name}@{domain}")


# ── The list ─────────────────────────────────────────────────────────────────

def _state(row: asyncpg.Record) -> str:
    if row["unsubscribed_at"] is not None:
        return "unsubscribed"
    if row["confirmed_at"] is None:
        return "waiting"
    return "paused" if row["paused"] else "receiving"


def _json(row: asyncpg.Record) -> dict[str, Any]:
    asked = row["confirm_hash"] is not None and row["confirm_sent_at"] is not None
    return {
        "id": row["id"], "name": row["name"], "email": row["email"], "state": _state(row), "paused": row["paused"],
        # Until when the link in the latest confirmation email works; null if none is out.
        "confirmBy": ist(row["confirm_expires_at"]) if asked else None,
    }


async def listed(conn: asyncpg.Connection, caller: Caller) -> list[dict[str, Any]]:
    if not may_add_alert_recipients(caller.role):
        return []
    rows = await conn.fetch("SELECT * FROM alert_recipients WHERE member_id = $1 ORDER BY created_at, id", caller.member_id)
    return [_json(r) for r in rows]


async def _lock(conn: asyncpg.Connection, caller: Caller) -> None:
    """One change at a time in a workspace, so no limit is passed by two at once."""
    await conn.execute("SELECT 1 FROM workspaces WHERE id = $1 FOR NO KEY UPDATE", caller.workspace_id)


async def _mine(conn: asyncpg.Connection, caller: Caller, recipient_id: str) -> asyncpg.Record:
    row = await conn.fetchrow("SELECT * FROM alert_recipients WHERE member_id = $1 AND id = $2 FOR UPDATE", caller.member_id, recipient_id)
    if row is None:
        raise not_found()
    return row


async def _refuse_taken(conn: asyncpg.Connection, caller: Caller, email: str) -> None:
    taken = await conn.fetchrow(
        "SELECT EXISTS (SELECT 1 FROM members m JOIN users u ON u.id = m.user_id WHERE m.id = $1 AND lower(u.email) = $2) AS own,"
        "       EXISTS (SELECT 1 FROM alert_recipients WHERE member_id = $1 AND email = $2) AS listed", caller.member_id, email)
    assert taken is not None
    if taken["own"]:
        raise Problem(409, "/problems/own-address", "That's your own address, which is on the list already")
    if taken["listed"]:
        raise Problem(409, "/problems/duplicate-recipient", "That address is on the list already")


async def add(conn: asyncpg.Connection, settings: Settings, caller: Caller, name: str, email: str) -> dict[str, Any]:
    """Add someone, and ask them. Kept even if the email couldn't be sent, to be sent again."""
    async with conn.transaction():
        await _lock(conn, caller)
        await _refuse_taken(conn, caller, email)
        if (await conn.fetchval("SELECT count(*) FROM alert_recipients WHERE member_id = $1", caller.member_id) or 0) >= MAX_RECIPIENTS:
            raise Problem(409, "/problems/recipient-limit", f"You can add at most {MAX_RECIPIENTS} people")
        recipient_id = new_id()
        await conn.execute(
            "INSERT INTO alert_recipients (id, member_id, name, email, unsubscribe_token) VALUES ($1, $2, $3, $4, $5)",
            recipient_id, caller.member_id, name, email, new_token())
        asking = await _prepare(conn, settings, caller, recipient_id, email)
    if asking is not None:
        await _ask(conn, settings, caller, name, asking)
    return _json(await _mine(conn, caller, recipient_id))


async def change(conn: asyncpg.Connection, settings: Settings, caller: Caller, recipient_id: str, changes: dict[str, Any]) -> dict[str, Any]:
    """Change the name, the address or whether it's paused. A new address starts
    afresh: nothing is sent to it until it confirms, and the old one's links stop working."""
    asking = None
    async with conn.transaction():
        await _lock(conn, caller)
        row = await _mine(conn, caller, recipient_id)
        name, email = changes.get("name", row["name"]), changes.get("email", row["email"])
        # A pause was for the old address: whoever confirms the new one is told the alerts come.
        paused = changes.get("paused", row["paused"] and email == row["email"])
        await conn.execute("UPDATE alert_recipients SET name = $2, paused = $3, updated_at = now() WHERE id = $1", recipient_id, name, paused)
        if email != row["email"]:
            await _refuse_taken(conn, caller, email)
            await conn.execute(
                "UPDATE alert_recipients SET email = $2, unsubscribe_token = $3, confirmed_at = NULL, unsubscribed_at = NULL,"
                " confirm_hash = NULL, confirm_expires_at = NULL, confirm_sent_at = NULL WHERE id = $1", recipient_id, email, new_token())
            asking = await _prepare(conn, settings, caller, recipient_id, email)
        elif row["paused"] and not paused:
            await _start_from_now(conn, caller, recipient_id)
    if asking is not None:
        await _ask(conn, settings, caller, name, asking)
    return _json(await _mine(conn, caller, recipient_id))


async def ask_again(conn: asyncpg.Connection, settings: Settings, caller: Caller, recipient_id: str) -> dict[str, Any]:
    """Another confirmation email, which replaces the one before it. Raises EmailFailed."""
    if not _can_send(settings):
        raise Problem(503, "/problems/unavailable", "Email alerts aren't set up")
    async with conn.transaction():
        await _lock(conn, caller)
        row = await _mine(conn, caller, recipient_id)
        if row["confirmed_at"] is not None and row["unsubscribed_at"] is None:
            raise Problem(409, "/problems/already-confirmed", "This address has confirmed already")
        await conn.execute("UPDATE alert_recipients SET paused = false, updated_at = now() WHERE id = $1", recipient_id)  # asking means wanting it to start
        asking = await _prepare(conn, settings, caller, recipient_id, row["email"])
    assert asking is not None
    failed = await _ask(conn, settings, caller, row["name"], asking)
    if failed is not None:
        raise failed
    return _json(await _mine(conn, caller, recipient_id))


async def remove(conn: asyncpg.Connection, caller: Caller, recipient_id: str) -> bool:
    return await conn.fetchval(
        "DELETE FROM alert_recipients WHERE member_id = $1 AND id = $2 RETURNING true", caller.member_id, recipient_id) is not None


async def forget_member(conn: asyncpg.Connection, member_id: str) -> None:
    """They're no longer a Partner: nobody they added stays, to start again
    unasked if they become one again, and their own address isn't left out."""
    await conn.execute("DELETE FROM alert_recipients WHERE member_id = $1", member_id)
    await conn.execute("UPDATE alert_preferences SET to_self = true WHERE member_id = $1 AND NOT to_self", member_id)


# ── The confirmation email ───────────────────────────────────────────────────

def _can_send(settings: Settings) -> bool:
    return settings.alerts is not None and settings.fetch_json is not None and alerts.app_origin(settings) is not None


async def _within_limits(conn: asyncpg.Connection, caller: Caller, address_hash: str) -> None:
    """Raises TooSoon or a Problem if another email now would be one too many. The caller holds the lock."""
    await conn.execute(
        "DELETE FROM alert_confirmations WHERE workspace_id = $1 AND asked_at <= now() - $2::interval AND (confirmed OR failed)",
        caller.workspace_id, A_DAY)
    rows = await conn.fetch(
        "SELECT member_id, address_hash, failed, confirmed, now() - asked_at AS ago FROM alert_confirmations WHERE workspace_id = $1 ORDER BY asked_at DESC",
        caller.workspace_id)
    same = [r for r in rows if r["address_hash"] == address_hash]
    if len([r for r in same if not r["failed"] and not r["confirmed"]]) >= MOST_UNANSWERED:
        raise Problem(409, "/problems/asked-enough",
                      f"That address has been asked {MOST_UNANSWERED} times and hasn't confirmed, so we won't email it again")
    latest = next((r for r in same if r["member_id"] == caller.member_id and not r["failed"]), None)
    if latest is not None and latest["ago"] < ASK_AGAIN_AFTER:
        left = ASK_AGAIN_AFTER - latest["ago"]
        minutes = int(left.total_seconds() // 60) + 1
        raise TooSoon(f"That address was emailed a moment ago; try again in {minutes} minute{'' if minutes == 1 else 's'}", left)
    today = [r for r in rows if r["ago"] < A_DAY]
    if len(today) >= MOST_FROM_A_WORKSPACE:
        raise TooSoon("That's all the confirmation emails for today; try again tomorrow", A_DAY - today[MOST_FROM_A_WORKSPACE - 1]["ago"])


async def _prepare(conn: asyncpg.Connection, settings: Settings, caller: Caller, recipient_id: str, email: str) -> tuple[str, str, str, str] | None:
    """Make a new link and count the email that will carry it, before it's sent:
    the count's id, the recipient's, the address and the token. None if email isn't set up."""
    if not _can_send(settings):
        return None
    address_hash, ask_id, token = _inbox(email), new_id(), new_token()
    await _within_limits(conn, caller, address_hash)
    await conn.execute(
        "INSERT INTO alert_confirmations (id, workspace_id, member_id, address_hash) VALUES ($1, $2, $3, $4)",
        ask_id, caller.workspace_id, caller.member_id, address_hash)
    await conn.execute(
        "UPDATE alert_recipients SET confirm_hash = $2, confirm_expires_at = now() + $3::interval, confirm_sent_at = NULL WHERE id = $1",
        recipient_id, hash_secret(token), CONFIRM_WITHIN)
    return ask_id, recipient_id, email, token


async def _ask(conn: asyncpg.Connection, settings: Settings, caller: Caller, name: str, asking: tuple[str, str, str, str]) -> alerts.EmailFailed | None:
    """Send it. What went wrong, if it did: then it may be asked for again at once."""
    assert settings.alerts is not None and settings.fetch_json is not None
    ask_id, recipient_id, email, token = asking
    whose = await conn.fetchval("SELECT name FROM members WHERE id = $1", caller.member_id)
    origin = alerts.app_origin(settings)
    try:
        await alerts.send(settings.fetch_json, settings.alerts, email, confirmation(name, str(whose), f"{origin}/api/v1/alerts/confirm/{token}"),
                          f"alerts-confirm/{ask_id}")
    except alerts.EmailFailed as exc:
        logs.failure("alert_confirmation_failed", exc, status=exc.status, reason=exc.reason)
        await conn.execute("UPDATE alert_confirmations SET failed = true WHERE id = $1", ask_id)
        return exc
    await conn.execute("UPDATE alert_recipients SET confirm_sent_at = now() WHERE id = $1 AND confirm_hash = $2", recipient_id, hash_secret(token))
    return None


def confirmation(name: str, whose: str, link: str) -> alerts.Email:
    """Asks, and says nothing of the plan. No name in the subject: whoever is
    adding someone chose both names, and a stranger may be reading."""
    who = alerts.plain_name(whose) or alerts.NAMELESS
    hello = f"Hi {alerts.plain_name(name)},"
    said = (f"{who} would like you to get their email alerts from The Forever Project, a wedding planner: "
            "at most one email a day, when a date is coming up.")
    ignore = ("If you don't want them, or don't know who this is, ignore this email: no alerts are sent unless you say yes. "
              f"You can be asked at most {MOST_UNANSWERED} times. The link works for 7 days.")
    paragraph = '<p style="margin:0 0 16px">{}</p>'
    body = (paragraph.format(html.escape(hello)) + paragraph.format(html.escape(said))
            + f'<p style="margin:24px 0 0"><a href="{html.escape(link)}" style="display:inline-block;padding:12px 20px;border-radius:8px;'
              'background:#1F1D1A;color:#FBF8F3;text-decoration:none">Choose whether to get them</a></p>')
    heading = "Would you like these emails?"
    return alerts.Email("Please confirm your address for email alerts", alerts.page(heading, body, html.escape(ignore)),
                        f"{heading}\n\n{hello}\n\n{said}\n\nChoose whether to get them: {link}\n\n{ignore}\n")


# ── What the links do (alert_pages.py) ───────────────────────────────────────

_ASKED = ("FROM alert_recipients r JOIN members m ON m.id = r.member_id"
          " WHERE r.confirm_hash = $1 AND r.confirm_expires_at > now()")


async def asked(conn: asyncpg.Connection, token: str) -> tuple[str, str] | None:
    """Whose alerts a confirmation link is for, and the address; None if the link doesn't work (any more)."""
    row = await conn.fetchrow(f"SELECT m.name AS whose, m.role, r.email {_ASKED}", hash_secret(token))
    return (row["whose"], row["email"]) if row is not None and may_add_alert_recipients(row["role"]) else None


async def confirm(conn: asyncpg.Connection, token: str) -> tuple[str, str] | None:
    """Start the alerts. Once: the link is used up."""
    async with conn.transaction():
        row = await conn.fetchrow(
            f"SELECT r.id, r.email, m.id AS member_id, m.user_id, m.workspace_id, m.role, m.name AS whose {_ASKED} FOR UPDATE OF r", hash_secret(token))
        if row is None or not may_add_alert_recipients(row["role"]):
            return None
        await conn.execute(
            "UPDATE alert_recipients SET confirmed_at = now(), unsubscribed_at = NULL, paused = false, confirm_hash = NULL, confirm_expires_at = NULL,"
            " updated_at = now() WHERE id = $1", row["id"])  # not paused: the page says the alerts come
        await conn.execute("UPDATE alert_confirmations SET confirmed = true WHERE workspace_id = $1 AND address_hash = $2",
                           row["workspace_id"], _inbox(row["email"]))
        await _start_from_now(conn, Caller(row["user_id"], row["member_id"], row["workspace_id"], row["role"]), row["id"])
    return row["whose"], row["email"]


def _now() -> datetime.datetime:
    return datetime.datetime.now(IST)


async def _start_from_now(conn: asyncpg.Connection, caller: Caller, recipient_id: str) -> None:
    """Count what has come up already as told, so the first email isn't a
    backlog. What's added or moved from here on is told as the Partner's is."""
    now = _now()
    # Before this morning's email, today's dates are still to come.
    day = now.date() if now.hour >= alerts.SEND_HOUR else now.date() - datetime.timedelta(days=1)
    chosen = await conn.fetchrow("SELECT * FROM alert_preferences WHERE member_id = $1", caller.member_id)
    days = alerts.days_of(chosen) if chosen is not None else alerts.DEFAULT_DAYS
    due = alerts.due_for(await alerts.dated(conn, caller, days, day), recipient_id, day)
    if due:
        await alerts.mark_sent(conn, caller.member_id, recipient_id, due, day)


async def subscribed(conn: asyncpg.Connection, token: str) -> tuple[str, str] | None:
    """Whose alerts an unsubscribe link stops, and for which address; None if there's nothing to stop."""
    row = await conn.fetchrow(
        "SELECT m.name AS whose, r.email FROM alert_recipients r JOIN members m ON m.id = r.member_id"
        " WHERE r.unsubscribe_token = $1 AND r.unsubscribed_at IS NULL", token)
    return (row["whose"], row["email"]) if row is not None else None


async def unsubscribe(conn: asyncpg.Connection, token: str) -> None:
    """Stop the alerts at once, and any confirmation link still out."""
    await conn.execute(
        "UPDATE alert_recipients SET unsubscribed_at = now(), confirm_hash = NULL, confirm_expires_at = NULL, updated_at = now()"
        " WHERE unsubscribe_token = $1 AND unsubscribed_at IS NULL", token)
