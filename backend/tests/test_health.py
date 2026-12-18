from fastapi.testclient import TestClient

from conftest import UNREACHABLE_DATABASE_URL
from forever_api.app import create_app
from forever_api.config import Settings


async def storage_is_down() -> None:
    raise OSError("storage unreachable")


def client_for(database_url: str, version: str = "test-sha", check_storage=None) -> TestClient:
    settings = Settings(database_url=database_url, version=version, check_storage=check_storage)
    return TestClient(create_app(lambda _request: settings))


def test_health_is_ok_when_the_database_answers(database_url):
    response = client_for(database_url, version="abc123").get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": "abc123"}


def test_health_does_not_query_the_database():
    # Public and unlimited, so it mustn't spend Hyperdrive quota (#19): it
    # answers the version even when the database is down.
    response = client_for(UNREACHABLE_DATABASE_URL, version="abc123").get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": "abc123"}


def test_health_is_a_503_problem_when_storage_is_down(database_url):
    response = client_for(database_url, check_storage=storage_is_down).get("/api/v1/health")

    assert response.status_code == 503
    assert response.headers["content-type"] == "application/problem+json"
    problem = response.json()
    assert problem["status"] == 503
    assert problem["type"] == "/problems/unavailable"
    assert problem["title"]


def test_unknown_routes_are_404_problems(database_url):
    response = client_for(database_url).get("/api/v1/no-such-route")

    assert response.status_code == 404
    assert response.headers["content-type"] == "application/problem+json"
    assert response.json()["status"] == 404


def test_wrong_method_is_a_405_problem_that_says_what_is_allowed(database_url):
    response = client_for(database_url).post("/api/v1/health")

    assert response.status_code == 405
    assert response.headers["content-type"] == "application/problem+json"
    assert response.headers["allow"] == "GET"
