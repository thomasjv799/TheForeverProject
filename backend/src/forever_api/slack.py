"""Slack (#64): its signature, its one API call, and which Partner a Slack
account belongs to. What is said in those messages is checkins.py's.

Setting the Slack app up: docs/slack-check-in.md.
"""

import asyncio
import hashlib
import hmac
import json
import re
import secrets
import time
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

import asyncpg

from forever_api import access
from forever_api.config import CheckinsConfig, FetchJson
from forever_api.ids import ist
from forever_api.membership import Caller
from forever_api.oauth import hash_secret
from forever_api.problems import Problem, not_found

POST_MESSAGE_URL = "https://slack.com/api/chat.postMessage"
# So one request that hangs doesn't cost the next person their question, and a reply
# still fits in the time after a model call (docs/slack-check-in.md).
POST_WITHIN_SECONDS = 8
MAX_AGE_SECONDS = 5 * 60  # an older request may be a replay
CODE_LIFETIME = timedelta(minutes=15)
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # nothing that reads as something else
CODE_LENGTH = 8


def hour_said(hour: int) -> str:
    return f"{hour % 12 or 12} {'am' if hour < 12 else 'pm'}"


# ── Requests from Slack ──────────────────────────────────────────────────────

def signed_by_slack(secret: str, headers: Mapping[str, str], body: bytes, now: float | None = None) -> bool:
    """Whether Slack signed this body in the last five minutes (its v0 scheme:
    HMAC-SHA256 of "v0:{timestamp}:{raw body}")."""
    sent = headers.get("x-slack-request-timestamp", "")
    if re.fullmatch(r"[0-9]{1,12}", sent) is None or abs((time.time() if now is None else now) - int(sent)) > MAX_AGE_SECONDS:
        return False
    ours = "v0=" + hmac.new(secret.encode(), b"v0:" + sent.encode() + b":" + body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(ours.encode(), headers.get("x-slack-signature", "").encode())


@dataclass(frozen=True)
class DirectMessage:
    """Something a person typed to the bot, alone with it."""
    event_id: str
    team_id: str
    user_id: str
    channel_id: str
    text: str


def direct_message(payload: dict[str, Any]) -> DirectMessage | None:
    """The message in an event, or None for everything we ignore: channels and
    group messages, bots (ours included), edits, deletions and joins."""
    event = payload.get("event")
    if payload.get("type") != "event_callback" or not isinstance(event, dict):
        return None
    if event.get("type") != "message" or event.get("channel_type") != "im":
        return None
    if event.get("subtype") or event.get("bot_id"):
        return None
    parts = [payload.get("event_id"), payload.get("team_id"), event.get("user"), event.get("channel"), event.get("text")]
    if not all(isinstance(p, str) and p for p in parts):
        return None
    # Slack sends these three characters as entities, in a person's text too.
    text = parts[4].replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&")
    return DirectMessage(parts[0], parts[1], parts[2], parts[3], text)


# ── Messages to Slack ────────────────────────────────────────────────────────

class SlackError(Exception):
    """Slack didn't take a message. `reason` is its error code, safe to log."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


async def post_message(config: CheckinsConfig, fetch_json: FetchJson, channel_id: str, text: str) -> None:
    """Plain text: a rule's label can't become a mention, a link or formatting."""
    body = {
        "channel": channel_id, "text": text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"),
        "mrkdwn": False, "unfurl_links": False, "unfurl_media": False,
    }
    headers = {"Authorization": f"Bearer {config.slack_bot_token}", "Content-Type": "application/json; charset=utf-8"}
    status, answer = await asyncio.wait_for(fetch_json("POST", POST_MESSAGE_URL, headers, json.dumps(body)), POST_WITHIN_SECONDS)
    # Slack answers 200 to a refusal too, with ok: false.
    if status != 200 or not isinstance(answer, dict) or answer.get("ok") is not True:
        reason = answer.get("error") if isinstance(answer, dict) else None
        raise SlackError(str(reason or f"http_{status}"))


# ── The caller's link (/me/slack) ────────────────────────────────────────────

async def status(conn: asyncpg.Connection, caller: Caller, available: bool) -> dict[str, Any]:
    row = await conn.fetchrow("SELECT ask_hour, linked_at FROM slack_links WHERE member_id = $1", caller.member_id)
    return {"available": available, "link": {"askHour": row["ask_hour"], "linkedAt": ist(row["linked_at"])} if row else None}


async def make_code(conn: asyncpg.Connection, caller: Caller) -> dict[str, Any]:
    """A new one-time code, replacing any the caller had. Only its hash is kept."""
    code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
    expires_at = await conn.fetchval(
        """INSERT INTO slack_link_codes (member_id, code_hash, expires_at) VALUES ($1, $2, now() + $3)
           ON CONFLICT (member_id) DO UPDATE SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at
           RETURNING expires_at""",
        caller.member_id, hash_secret(code), CODE_LIFETIME,
    )
    return {"code": code, "message": f"link {code}", "expiresAt": ist(expires_at)}


async def set_ask_hour(conn: asyncpg.Connection, caller: Caller, hour: int) -> None:
    if await conn.fetchval("UPDATE slack_links SET ask_hour = $2 WHERE member_id = $1 RETURNING true", caller.member_id, hour) is None:
        raise not_found()


async def unlink(conn: asyncpg.Connection, member_id: str) -> bool:
    """Forget the member's Slack account, and any code still waiting."""
    async with conn.transaction():
        await conn.execute("DELETE FROM slack_link_codes WHERE member_id = $1", member_id)
        return await conn.fetchval("DELETE FROM slack_links WHERE member_id = $1 RETURNING true", member_id) is not None


async def last_asked_on(conn: asyncpg.Connection, caller: Caller) -> date | None:
    """The day the bot last asked them about, if it has."""
    return await conn.fetchval("SELECT last_asked_on FROM slack_links WHERE member_id = $1", caller.member_id)


# ── Slack's side ─────────────────────────────────────────────────────────────

async def claim_event(conn: asyncpg.Connection, event_id: str) -> bool:
    """True the first time an event is seen. Committed before anything is done
    about it, so a retry can never log the same water twice."""
    return await conn.fetchval(
        """WITH old AS (DELETE FROM slack_events WHERE received_at < now() - interval '2 days' AND event_id <> $1),
                stale AS (DELETE FROM slack_link_codes WHERE expires_at < now() - interval '2 days')
           INSERT INTO slack_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING true""",
        event_id,
    ) is not None


def _caller(row: asyncpg.Record | None) -> Caller | None:
    """The member, if their role still has a My space to log to."""
    if row is None or not access.may_use_my_space(row["role"]):
        return None
    return Caller(row["user_id"], row["id"], row["workspace_id"], row["role"])


async def member_for(conn: asyncpg.Connection, team_id: str, slack_user_id: str) -> Caller | None:
    """The Partner a Slack account is linked to, looked up again for every message."""
    return _caller(await conn.fetchrow(
        "SELECT m.* FROM slack_links l JOIN members m ON m.id = l.member_id WHERE l.team_id = $1 AND l.slack_user_id = $2",
        team_id, slack_user_id,
    ))


async def unlink_account(conn: asyncpg.Connection, team_id: str, slack_user_id: str) -> bool:
    """Forget a Slack account from its own side, whoever it's linked to and whatever their role."""
    member_id = await conn.fetchval("SELECT member_id FROM slack_links WHERE team_id = $1 AND slack_user_id = $2", team_id, slack_user_id)
    return member_id is not None and await unlink(conn, member_id)


async def redeem_code(conn: asyncpg.Connection, code: str, message: DirectMessage) -> int:
    """Link the account that sent a code to the member who made it; the hour they'll be asked at."""
    wrong = Problem(400, "/problems/validation", "That code is wrong or has expired")
    try:
        async with conn.transaction():
            member_id = await conn.fetchval(
                "DELETE FROM slack_link_codes WHERE code_hash = $1 AND expires_at > now() RETURNING member_id", hash_secret(code.upper()))
            member = _caller(await conn.fetchrow("SELECT * FROM members WHERE id = $1", member_id)) if member_id else None
            if member is None:
                raise wrong
            hour = await conn.fetchval(
                """INSERT INTO slack_links (member_id, team_id, slack_user_id, channel_id) VALUES ($1, $2, $3, $4)
                   ON CONFLICT (member_id) DO UPDATE SET team_id = $2, slack_user_id = $3, channel_id = $4, linked_at = now()
                   RETURNING ask_hour""",
                member.member_id, message.team_id, message.user_id, message.channel_id,
            )
            assert isinstance(hour, int)
            return hour
    except asyncpg.UniqueViolationError:  # the code goes back: nothing was linked
        raise Problem(409, "/problems/slack-account-taken", "This Slack account is linked to someone else") from None


@dataclass(frozen=True)
class Due:
    caller: Caller
    channel_id: str


async def claim_due(conn: asyncpg.Connection, hour: int, day: date) -> list[Due]:
    """Everyone to ask at this hour about this day, marked as asked: one
    statement, so the hourly run costs one query when there's nobody."""
    rows = await conn.fetch(
        """UPDATE slack_links l SET last_asked_on = $2 FROM members m
            WHERE m.id = l.member_id AND l.ask_hour = $1 AND l.last_asked_on IS DISTINCT FROM $2
        RETURNING m.id, m.user_id, m.workspace_id, m.role, l.channel_id""",
        hour, day,
    )
    return [Due(caller, r["channel_id"]) for r in rows if (caller := _caller(r)) is not None]
