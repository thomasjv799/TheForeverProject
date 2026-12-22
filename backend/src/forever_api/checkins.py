"""The Forever Challenge check-in over Slack (#64)."""

import datetime

from forever_api.config import Settings


async def run(settings: Settings, now: datetime.datetime) -> int:
    """The hourly job (forever_api.jobs). Returns how many people it asked."""
    return 0
