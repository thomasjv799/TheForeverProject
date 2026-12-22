"""Email alerts for important dates (#64), sent through Resend."""

import datetime

from forever_api.config import Settings


async def run(settings: Settings, now: datetime.datetime) -> int:
    """The hourly job (forever_api.jobs). Returns how many emails it sent."""
    return 0
