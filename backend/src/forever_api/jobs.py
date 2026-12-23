"""What the Worker's crons run (#64). wrangler.jsonc lists the crons; worker.py
says which one fired, and nothing here knows about Workers.

`hourly` runs on the hour in India. Each job decides for itself whether this is
its hour and whether it is set up (its secrets are present); one that fails is
logged and never stops the others.
"""

import datetime
from collections.abc import Awaitable, Callable

from forever_api import alerts, checkins, logs
from forever_api.config import Settings
from forever_api.ids import IST

BACKUP_CRON = "30 20 * * *"  # 02:00 in India
HOURLY_CRON = "30 * * * *"   # on the hour in India (UTC+5:30)

# A job takes the settings and the moment it runs for (in India), and returns how many messages it sent.
Job = Callable[[Settings, datetime.datetime], Awaitable[int]]
HOURLY: tuple[tuple[str, Job], ...] = (("alerts", alerts.run), ("checkins", checkins.run))


def scheduled_at(milliseconds: object) -> datetime.datetime | None:
    """The moment a cron was due, from its event's scheduledTime. A job that goes by the
    hour uses this, since a clock a moment slow would still say the hour before."""
    if not isinstance(milliseconds, int | float):
        return None
    return datetime.datetime.fromtimestamp(milliseconds / 1000, datetime.UTC)


async def hourly(settings: Settings, now: datetime.datetime | None = None, jobs: tuple[tuple[str, Job], ...] = HOURLY) -> list[str]:
    """Run every hourly job. Returns the names of those that failed."""
    at = (now or datetime.datetime.now(IST)).astimezone(IST)
    failed = []
    for name, job in jobs:
        try:
            sent = await job(settings, at)
        except Exception as exc:
            logs.failure(f"{name}_failed", exc)
            failed.append(name)
        else:
            if sent:
                logs.event(f"{name}_sent", count=sent)
    return failed
