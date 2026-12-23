"""The crons (#64): each does its own job, and one failing job doesn't stop the next."""

import asyncio
import datetime

import pytest

from conftest import UNREACHABLE_DATABASE_URL
from forever_api import jobs
from forever_api.config import Settings, alerts_from, checkins_from
from test_static_assets import wrangler_config

SETTINGS = Settings(database_url=UNREACHABLE_DATABASE_URL, version="t")


def test_a_failing_job_is_reported_and_the_next_still_runs():
    ran = []

    async def broken(_settings, _now):
        raise RuntimeError("no")

    async def fine(_settings, now):
        ran.append(now)
        return 1

    now = datetime.datetime(2026, 12, 22, 2, 30, tzinfo=datetime.UTC)
    failed = asyncio.run(jobs.hourly(SETTINGS, now, (("broken", broken), ("fine", fine))))

    assert failed == ["broken"]
    assert [(t.hour, t.minute) for t in ran] == [(8, 0)]  # India's time


def test_a_cron_goes_by_the_time_it_was_due():
    due = datetime.datetime(2026, 12, 22, 2, 30, tzinfo=datetime.UTC)

    assert jobs.scheduled_at(due.timestamp() * 1000) == due
    assert jobs.scheduled_at(None) is None  # then the clock decides


def test_nothing_runs_or_touches_the_database_until_it_is_set_up():
    assert asyncio.run(jobs.hourly(SETTINGS)) == []


@pytest.mark.parametrize("environment", ["dev", "prod"])
def test_the_crons_the_worker_answers_are_the_ones_scheduled(environment):
    crons = wrangler_config()["env"][environment]["triggers"]["crons"]

    assert sorted(crons) == sorted([jobs.BACKUP_CRON, jobs.HOURLY_CRON])


def test_a_blank_secret_reads_as_not_set_up():
    # CI sends a space for an unset secret, so an old value never lingers (ADR 0002).
    assert alerts_from(" ", "Us <a@example.com>") is None
    assert alerts_from("key", " ") is None
    assert checkins_from("token", "secret", " ", None) is None
    assert checkins_from("token", "secret", "key", None) is not None
