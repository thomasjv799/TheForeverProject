"""Unexpected errors (#19): the client gets a problem, the logs get the details."""

import json
import logging

from fastapi.testclient import TestClient

from forever_api.app import API_PREFIX, create_app
from forever_api.config import Settings


def client_with_a_broken_route(database_url: str) -> TestClient:
    settings = Settings(database_url=database_url, version="test")
    app = create_app(lambda _request: settings)

    @app.post(f"{API_PREFIX}/broken")
    async def broken():
        raise RuntimeError("the flux capacitor is unplugged")

    return TestClient(app, raise_server_exceptions=False)


def test_an_unexpected_error_is_a_500_problem_without_internals(database_url):
    response = client_with_a_broken_route(database_url).post(f"{API_PREFIX}/broken")

    assert response.status_code == 500
    assert response.headers["content-type"] == "application/problem+json"
    assert response.json()["type"] == "/problems/internal"
    assert "flux capacitor" not in response.text


def test_an_unexpected_error_is_logged_with_where_it_happened_but_no_cookies(database_url, caplog):
    client = client_with_a_broken_route(database_url)

    with caplog.at_level(logging.ERROR, logger="forever_api"):
        client.post(f"{API_PREFIX}/broken", cookies={"forever_session": "secret-token"},
                    headers={"cf-ray": "8f00abc-SIN"})

    [record] = [r for r in caplog.records if r.name == "forever_api"]
    logged = json.loads(record.getMessage())
    assert logged["event"] == "unhandled_error"
    assert logged["method"] == "POST"
    assert logged["path"] == f"{API_PREFIX}/broken"
    assert logged["ray"] == "8f00abc-SIN"
    assert logged["error"] == "RuntimeError: the flux capacitor is unplugged"
    assert "broken" in logged["traceback"]
    assert "secret-token" not in record.getMessage()
