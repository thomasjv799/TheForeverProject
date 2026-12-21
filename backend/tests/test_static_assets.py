"""Variant A is served as Workers static assets beside the API (#29, ADR 0005).

Asset routing happens in Cloudflare before the Worker runs, so pytest can't
send requests through it; CI's post-deploy check does that. What pytest can
check is the config that decides it: every path the app answers is routed to
the Worker first, so a browser navigating to it (OAuth, upload links, sign-in,
/privacy) isn't handed the app's index.html by the single-page fallback, and
nothing else is, so asset requests and app routes never run the Worker.
"""

import json
import re
from fnmatch import fnmatchcase
from pathlib import Path

import pytest
from fastapi.routing import APIRoute

from conftest import UNREACHABLE_DATABASE_URL
from forever_api.app import create_app
from forever_api.config import Settings

BACKEND = Path(__file__).resolve().parents[1]


def wrangler_config() -> dict:
    text = (BACKEND / "wrangler.jsonc").read_text()
    # Drop // comments that aren't inside a string, then trailing commas.
    text = re.sub(r'("(?:\\.|[^"\\])*")|//[^\n]*', lambda m: m.group(1) or "", text)
    text = re.sub(r",(\s*[}\]])", r"\1", text)
    return json.loads(text)


def app_paths() -> list[str]:
    app = create_app(lambda _request: Settings(database_url=UNREACHABLE_DATABASE_URL, version="t"))
    # A sample concrete path for each route: path parameters become a value.
    return [re.sub(r"\{[^}]+\}", "x", route.path) for route in app.routes if isinstance(route, APIRoute)]


def runs_worker_first(patterns: list[str], path: str) -> bool:
    return any(fnmatchcase(path, pattern) for pattern in patterns)


@pytest.mark.parametrize("environment", ["dev", "prod"])
def test_the_app_is_served_from_variant_as_build_with_a_single_page_fallback(environment):
    assets = wrangler_config()["env"][environment]["assets"]

    assert (BACKEND / assets["directory"]).resolve() == (BACKEND.parent / "apps/variant-a-editorial/dist").resolve()
    assert assets["not_found_handling"] == "single-page-application"


@pytest.mark.parametrize("environment", ["dev", "prod"])
def test_every_path_the_worker_answers_reaches_the_worker(environment):
    patterns = wrangler_config()["env"][environment]["assets"]["run_worker_first"]

    missed = [path for path in app_paths() if not runs_worker_first(patterns, path)]

    assert patterns is not True
    assert missed == []


@pytest.mark.parametrize("environment", ["dev", "prod"])
@pytest.mark.parametrize("path", ["/", "/guests", "/my-space/goals", "/assets/index-abc123.js", "/favicon.ico"])
def test_app_routes_and_asset_files_do_not_run_the_worker(environment, path):
    patterns = wrangler_config()["env"][environment]["assets"]["run_worker_first"]

    assert not runs_worker_first(patterns, path)


def test_the_calendar_feed_and_well_known_paths_reach_the_worker():
    patterns = wrangler_config()["env"]["prod"]["assets"]["run_worker_first"]

    for path in ["/api/v1/calendar/feed/abc.ics", "/.well-known/oauth-authorization-server", "/privacy", "/mcp"]:
        assert runs_worker_first(patterns, path), path
