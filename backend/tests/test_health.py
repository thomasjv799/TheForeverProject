from fastapi.testclient import TestClient

from conftest import UNREACHABLE_DATABASE_URL
from forever_api.app import create_app
from forever_api.config import Settings


def client_for(database_url: str, version: str = "test-sha") -> TestClient:
    settings = Settings(database_url=database_url, version=version)
    return TestClient(create_app(lambda _request: settings))


def test_health_is_ok_when_the_database_answers(database_url):
    response = client_for(database_url, version="abc123").get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": "abc123"}


def test_health_is_a_503_problem_when_the_database_is_down():
    response = client_for(UNREACHABLE_DATABASE_URL).get("/api/v1/health")

    assert response.status_code == 503
    assert response.headers["content-type"] == "application/problem+json"
    problem = response.json()
    assert problem["status"] == 503
    assert problem["type"] == "/problems/unavailable"
    assert problem["title"]
