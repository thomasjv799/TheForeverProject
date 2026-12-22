"""The Forever Challenge (#15): one per partner, theirs alone.

A challenge has rules (three mandatory and locked, the rest the owner's own),
a log per day and a private photo per week. Day statuses, streaks, grace and
restarts are computed on every read from those logs and today's date in India
(`days`, below; docs/data-model.md, "Forever Challenge days"), so a read never
writes and a past day logged late counts at once.
"""

import json
import math
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any, Literal

import asyncpg

from forever_api import files
from forever_api.access import OWN
from forever_api.db import ist_today as _today
from forever_api.ids import new_id
from forever_api.membership import Caller
from forever_api.problems import Problem, not_found
from forever_api.rows import update_row
from forever_api.storage import FileStore

Mode = Literal["Flexible", "Steady", "Hard"]
Status = Literal["done", "partial", "grace", "missed", "today", "future"]

WATER_TARGET_ML = 2500
GRACE_DAYS = 3
MAX_WATER_ML, MAX_NOTE = 20000, 2000  # in a day (DayLogInput)
MANDATORY = (("Walk 30 minutes", "check"), ("Sleep by 11 pm", "check"), ("Drink 2.5 L of water", "water"))
CHALLENGE_FIELDS = {"name": "name", "startDate": "start_date", "length": "length", "mode": "mode"}
RULE_FIELDS = {"label": "label", "detail": "detail", "kind": "kind"}
KEPT: frozenset[Status] = frozenset({"done", "grace"})


# ── Days: pure ───────────────────────────────────────────────────────────────

@dataclass(frozen=True)
class Rule:
    id: str
    kind: str
    since: date | None = None  # a custom rule counts from the day it was added; mandatory ones always


def _in_force(rules: list[Rule], d: date) -> list[Rule]:
    return [r for r in rules if r.since is None or r.since <= d]


@dataclass(frozen=True)
class Log:
    done: dict[str, bool]
    water_ml: int


@dataclass(frozen=True)
class Days:
    statuses: dict[date, Status]
    start: date       # where the current run began (later than the start after a Hard restart)
    end: date
    day: int          # today's day of the current run, 1-based
    streak: int
    best: int
    restarts: int
    grace_left: int


def rules_done(rules: list[Rule], log: Log | None) -> int:
    """How many rules a day's log keeps; water counts by the amount drunk."""
    if log is None:
        return 0
    return sum(1 for r in rules if (log.water_ml >= WATER_TARGET_ML if r.kind == "water" else log.done.get(r.id, False)))


def days(start: date, length: int, mode: Mode, rules: list[Rule], logs: dict[date, Log], today: date) -> Days:
    """Every day of the challenge, with its status.

    A past day is `done` when every rule in force that day was kept (a
    custom rule counts from the day it was added), `partial` when some were,
    `missed` when none were or nothing was logged. Then the mode decides:
    Flexible carries on; Steady turns its first three misses or partials into
    `grace` days, which keep the streak; Hard restarts the challenge the day
    after each miss or partial. Today is `done` once every rule is kept, and
    `today` until then; later days are `future`. The streak is the run of
    kept (done or grace) days up to yesterday, plus today once it's done.
    """
    statuses: dict[date, Status] = {}
    grace_used = restarts = 0
    run_start = start
    d = start
    while d < run_start + timedelta(days=length):
        that_day = _in_force(rules, d)
        kept = rules_done(that_day, logs.get(d))
        if d > today:
            status: Status = "future"
        elif kept == len(that_day):
            status = "done"
        elif d == today:
            status = "today"
        else:
            status = "partial" if kept else "missed"
            if mode == "Steady" and grace_used < GRACE_DAYS:
                status, grace_used = "grace", grace_used + 1
            elif mode == "Hard":
                restarts, run_start = restarts + 1, d + timedelta(days=1)
        statuses[d] = status
        d += timedelta(days=1)

    streak = best = run = 0
    for d in sorted(statuses):
        if statuses[d] in KEPT:
            run += 1
            best = max(best, run)
        elif statuses[d] != "today":
            run = 0
    end = run_start + timedelta(days=length - 1)
    # Once the challenge is over its streak stands as it ended.
    d = today if statuses.get(today) == "done" else min(today - timedelta(days=1), end)
    while statuses.get(d) in KEPT:
        streak += 1
        d -= timedelta(days=1)
    day = min(max((today - run_start).days + 1, 0), length)  # 0 before it starts, `length` after it ends
    return Days(statuses, run_start, end, day, streak, best, restarts, GRACE_DAYS - grace_used if mode == "Steady" else 0)


def joint_streak(mine: dict[date, Status], theirs: dict[date, Status], today: date) -> int:
    """Consecutive days both partners kept, up to yesterday, plus today once both are done."""
    both = lambda d: mine.get(d) in KEPT and theirs.get(d) in KEPT  # noqa: E731
    d = today if both(today) else today - timedelta(days=1)
    streak = 0
    while both(d):
        streak += 1
        d -= timedelta(days=1)
    return streak


# ── Reading ──────────────────────────────────────────────────────────────────

async def _row(conn: asyncpg.Connection, workspace_id: str, member_id: str, lock: bool = False) -> asyncpg.Record | None:
    return await conn.fetchrow(f"SELECT * FROM challenges WHERE {OWN}" + (" FOR UPDATE" if lock else ""), workspace_id, member_id)


async def _ensure(conn: asyncpg.Connection, caller: Caller) -> asyncpg.Record:
    """The caller's challenge, started today with the mandatory rules on first use."""
    async with conn.transaction():
        made = await conn.fetchrow(
            "INSERT INTO challenges (id, workspace_id, owner_id, start_date) VALUES ($1, $2, $3, $4) ON CONFLICT (owner_id) DO NOTHING RETURNING *",
            new_id(), caller.workspace_id, caller.member_id, await _today(conn),
        )
        if made is not None:  # only the insert that created it seeds its rules
            for position, (label, kind) in enumerate(MANDATORY):
                await conn.execute(
                    "INSERT INTO challenge_rules (id, challenge_id, label, kind, mandatory, position) VALUES ($1, $2, $3, $4, true, $5)",
                    new_id(), made["id"], label, kind, position,
                )
            return made
    row = await _row(conn, caller.workspace_id, caller.member_id)
    assert row is not None
    return row


@dataclass(frozen=True)
class _Loaded:
    row: asyncpg.Record
    rules: list[asyncpg.Record]
    logs: dict[date, asyncpg.Record]
    days: Days
    today: date


def _rule(r: asyncpg.Record) -> Rule:
    return Rule(r["id"], r["kind"], None if r["mandatory"] else r["since"])


async def _load(conn: asyncpg.Connection, row: asyncpg.Record) -> _Loaded:
    rules = list(await conn.fetch(
        "SELECT *, (created_at AT TIME ZONE 'Asia/Kolkata')::date AS since FROM challenge_rules WHERE challenge_id = $1 ORDER BY position, id", row["id"]))
    logs = {r["date"]: r for r in await conn.fetch("SELECT * FROM day_logs WHERE challenge_id = $1", row["id"])}
    today = await _today(conn)
    computed = days(row["start_date"], row["length"], row["mode"], [_rule(r) for r in rules],
                    {d: Log(json.loads(r["done"]), r["water_ml"]) for d, r in logs.items()}, today)
    return _Loaded(row, rules, logs, computed, today)


def _rule_json(r: asyncpg.Record) -> dict[str, Any]:
    out = {"id": r["id"], "label": r["label"], "kind": r["kind"], "mandatory": r["mandatory"]}
    if r["detail"] is not None:
        out["detail"] = r["detail"]
    return out


def _day_json(loaded: _Loaded, d: date) -> dict[str, Any]:
    log = loaded.logs.get(d)
    done = json.loads(log["done"]) if log else {}
    water = log["water_ml"] if log else 0
    out: dict[str, Any] = {
        "date": d.isoformat(), "status": loaded.days.statuses[d], "waterMl": water,
        "done": {r["id"]: (water >= WATER_TARGET_ML if r["kind"] == "water" else bool(done.get(r["id"], False))) for r in loaded.rules},
    }
    if log is not None:
        out["weightKg"] = float(log["weight_kg"]) if log["weight_kg"] is not None else None
        if log["note"] is not None:
            out["note"] = log["note"]
    return out


async def _photos(conn: asyncpg.Connection, caller: Caller, row: asyncpg.Record) -> list[dict[str, Any]]:
    stored = {r["week"]: r["file_id"] for r in await conn.fetch("SELECT * FROM weekly_photos WHERE challenge_id = $1", row["id"])}
    refs = await files.refs(conn, caller, list(stored.values()))
    out = []
    for week in range(1, _weeks(row) + 1):
        ref = refs.get(stored.get(week) or "")
        out.append({"week": week, "date": (row["start_date"] + timedelta(days=7 * (week - 1))).isoformat(), "uploaded": ref is not None, "file": ref})
    return out


def _weeks(row: asyncpg.Record) -> int:
    return math.ceil(row["length"] / 7)


async def get_challenge(conn: asyncpg.Connection, caller: Caller) -> dict[str, Any]:
    loaded = await _load(conn, await _ensure(conn, caller))
    row, computed = loaded.row, loaded.days
    return {
        "id": row["id"], "owner": row["owner_id"], "name": row["name"], "startDate": row["start_date"].isoformat(),
        "length": row["length"], "endDate": computed.end.isoformat(), "day": computed.day, "mode": row["mode"],
        "rules": [_rule_json(r) for r in loaded.rules], "waterTargetMl": WATER_TARGET_ML,
        "log": [_day_json(loaded, d) for d in sorted(computed.statuses)],
        "weeklyPhotos": await _photos(conn, caller, row),
        "streak": computed.streak, "best": computed.best, "restarts": computed.restarts, "graceLeft": computed.grace_left,
    }


async def _locked(conn: asyncpg.Connection, caller: Caller) -> asyncpg.Record:
    """The caller's challenge, locked: call inside the write's transaction."""
    row = await _row(conn, caller.workspace_id, caller.member_id, lock=True)
    assert row is not None
    return row


async def update_challenge(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    await _ensure(conn, caller)
    async with conn.transaction():
        row = await _locked(conn, caller)
        if fields:
            await update_row(conn, "challenges", CHALLENGE_FIELDS, row["id"], fields)
    return await get_challenge(conn, caller)


# ── Rules ────────────────────────────────────────────────────────────────────

async def create_rule(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    await _ensure(conn, caller)
    async with conn.transaction():
        row = await _locked(conn, caller)
        made = await conn.fetchrow(
            """INSERT INTO challenge_rules (id, challenge_id, label, detail, kind, position)
               VALUES ($1, $2, $3, $4, $5, (SELECT coalesce(max(position), 0) + 1 FROM challenge_rules WHERE challenge_id = $2)) RETURNING *""",
            new_id(), row["id"], fields["label"], fields.get("detail"), fields.get("kind") or "check",
        )
    assert made is not None
    return _rule_json(made)


async def _own_rule(conn: asyncpg.Connection, caller: Caller, rule_id: str) -> asyncpg.Record:
    """One of the caller's own rules, for changing: 404 if it isn't theirs, 409 if it's mandatory."""
    rule = await conn.fetchrow(
        "SELECT r.* FROM challenge_rules r JOIN challenges c ON c.id = r.challenge_id"
        " WHERE c.workspace_id = $1 AND c.owner_id = $2 AND r.id = $3 FOR UPDATE OF r",
        caller.workspace_id, caller.member_id, rule_id,
    )
    if rule is None:
        raise not_found()
    if rule["mandatory"]:
        raise Problem(409, "/problems/mandatory-rule", "The walk, sleep and water rules are part of every challenge")
    return rule


async def update_rule(conn: asyncpg.Connection, caller: Caller, rule_id: str, fields: dict[str, Any]) -> dict[str, Any]:
    async with conn.transaction():
        rule = await _own_rule(conn, caller, rule_id)
        if fields:
            sets = ", ".join(f"{RULE_FIELDS[k]} = ${i}" for i, k in enumerate(fields, start=2))
            rule = await conn.fetchrow(f"UPDATE challenge_rules SET {sets} WHERE id = $1 RETURNING *", rule_id, *fields.values())
            assert rule is not None
    return _rule_json(rule)


async def delete_rule(conn: asyncpg.Connection, caller: Caller, rule_id: str) -> None:
    async with conn.transaction():
        await _own_rule(conn, caller, rule_id)
        await conn.execute("DELETE FROM challenge_rules WHERE id = $1", rule_id)


# ── Days ─────────────────────────────────────────────────────────────────────

async def get_day(conn: asyncpg.Connection, caller: Caller, d: date) -> dict[str, Any]:
    loaded = await _load(conn, await _ensure(conn, caller))
    if d not in loaded.days.statuses:
        raise not_found()
    return _day_json(loaded, d)


async def log_day(conn: asyncpg.Connection, caller: Caller, d: date, fields: dict[str, Any]) -> dict[str, Any]:
    """Fields left out keep their values. `addWaterMl` and `addNote` (the check-in
    and MCP, #64) add to what's there, inside the lock, so two at once both count.
    `waterAtLeastMl` (the check-in's "met the target") never lowers it."""
    await _ensure(conn, caller)
    async with conn.transaction():
        loaded = await _load(conn, await _locked(conn, caller))
        row = loaded.row
        if d > loaded.today or d not in loaded.days.statuses:
            raise Problem(409, "/problems/not-a-challenge-day", "Log only days of the challenge, up to today")
        checks = {r["id"] for r in loaded.rules if r["kind"] == "check"}
        water = {r["id"] for r in loaded.rules if r["kind"] == "water"}
        done = fields.get("done") or {}
        if not set(done) <= checks | water:
            raise Problem(400, "/problems/validation", "done takes only your challenge's rule ids")
        old = loaded.logs.get(d)
        before = json.loads(old["done"]) if old else {}
        kept = {k: v for k, v in {**before, **done}.items() if k in checks}  # water counts by the amount
        water_ml = fields.get("waterMl", old["water_ml"] if old else 0) + fields.get("addWaterMl", 0)
        water_ml = max(water_ml, fields.get("waterAtLeastMl", 0))
        note = fields["note"] if "note" in fields else (old["note"] if old else None)
        if fields.get("addNote"):
            note = f"{note}\n{fields['addNote']}" if note else fields["addNote"]
        if water_ml > MAX_WATER_ML or len(note or "") > MAX_NOTE:
            raise Problem(400, "/problems/validation", f"A day takes up to {MAX_WATER_ML // 1000} L of water and a note of {MAX_NOTE} characters")
        await conn.execute(
            """INSERT INTO day_logs (challenge_id, date, done, water_ml, weight_kg, note) VALUES ($1, $2, $3, $4, $5, $6)
               ON CONFLICT (challenge_id, date) DO UPDATE SET done = $3, water_ml = $4, weight_kg = $5, note = $6""",
            row["id"], d, json.dumps(kept),
            water_ml,
            fields["weightKg"] if "weightKg" in fields else (old["weight_kg"] if old else None),
            note,
        )
    return await get_day(conn, caller, d)


async def started(conn: asyncpg.Connection, caller: Caller) -> bool:
    return await _row(conn, caller.workspace_id, caller.member_id) is not None


@dataclass(frozen=True)
class Standing:
    """How one day of a challenge stands, for the check-in (#64)."""
    number: int                  # its day of the run it belongs to, 1-based
    length: int
    rules: list[dict[str, Any]]  # those in force that day
    log: dict[str, Any]          # as GET /me/challenge/days/{date}

    @property
    def left(self) -> list[dict[str, Any]]:
        return [r for r in self.rules if not self.log["done"][r["id"]]]


async def standings(conn: asyncpg.Connection, caller: Caller, *dates: date) -> dict[date, Standing]:
    """The caller's challenge on these days, less any that aren't its days or
    haven't come yet. Never starts a challenge: without one there are none."""
    loaded = await _loaded_of(conn, caller.workspace_id, caller.member_id)
    if loaded is None:
        return {}
    statuses = loaded.days.statuses
    # A Hard challenge starts again the day after each of these.
    broken = [d for d, s in statuses.items() if s in ("partial", "missed")] if loaded.row["mode"] == "Hard" else []
    out = {}
    for d in dates:
        if d <= loaded.today and d in statuses:
            in_force = {r.id for r in _in_force([_rule(r) for r in loaded.rules], d)}
            run_start = max((b + timedelta(days=1) for b in broken if b < d), default=loaded.row["start_date"])
            number = (d - run_start).days + 1
            out[d] = Standing(number, loaded.row["length"], [_rule_json(r) for r in loaded.rules if r["id"] in in_force], _day_json(loaded, d))
    return out


# ── Weekly photos ────────────────────────────────────────────────────────────

async def set_photo(conn: asyncpg.Connection, store: FileStore | None, caller: Caller, week: int, file_id: str) -> dict[str, Any]:
    await _ensure(conn, caller)
    async with conn.transaction():
        row = await _locked(conn, caller)
        if week > _weeks(row):
            raise not_found()
        old = await conn.fetchval("SELECT file_id FROM weekly_photos WHERE challenge_id = $1 AND week = $2 FOR UPDATE", row["id"], week)
        if old == file_id:
            gone: list[str] = []
        else:
            await files.attach(conn, caller, file_id, "weekly_photo", row["id"])
            await conn.execute(
                "INSERT INTO weekly_photos (challenge_id, week, file_id) VALUES ($1, $2, $3) ON CONFLICT (challenge_id, week) DO UPDATE SET file_id = $3",
                row["id"], week, file_id,
            )
            gone = await files.delete_rows(conn, caller, [old])
    await files.delete_objects(store, gone)
    return next(p for p in await _photos(conn, caller, row) if p["week"] == week)


async def delete_photo(conn: asyncpg.Connection, store: FileStore, caller: Caller, week: int) -> None:
    await _ensure(conn, caller)
    async with conn.transaction():
        row = await _locked(conn, caller)
        old = await conn.fetchval("DELETE FROM weekly_photos WHERE challenge_id = $1 AND week = $2 RETURNING file_id", row["id"], week)
        if old is None:
            raise not_found()
        gone = await files.delete_rows(conn, caller, [old])
    await files.delete_objects(store, gone)


# ── What the other partner sees ──────────────────────────────────────────────

async def _loaded_of(conn: asyncpg.Connection, workspace_id: str, member_id: str) -> _Loaded | None:
    """A member's challenge as computed, or None if they haven't started one (never starts it)."""
    row = await _row(conn, workspace_id, member_id)
    return await _load(conn, row) if row is not None else None


async def status(conn: asyncpg.Connection, workspace_id: str, partner_id: str, viewer_id: str) -> dict[str, Any] | None:
    """The partner's challenge as numbers only; never starts one."""
    loaded = await _loaded_of(conn, workspace_id, partner_id)
    if loaded is None:
        return None
    mine = await _loaded_of(conn, workspace_id, viewer_id)
    today = loaded.today
    today_log = loaded.logs.get(today)
    rules = _in_force([_rule(r) for r in loaded.rules], today)
    return {
        "day": loaded.days.day, "length": loaded.row["length"],
        "doneToday": rules_done(rules, Log(json.loads(today_log["done"]), today_log["water_ml"]) if today_log else None),
        "totalToday": len(rules), "streak": loaded.days.streak,
        "jointStreak": joint_streak(loaded.days.statuses, mine.days.statuses, today) if mine else 0,
    }
