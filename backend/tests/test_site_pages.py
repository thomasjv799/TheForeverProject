"""The home page and privacy policy Google's consent screen links to (#19).

Both are public, so like health they must answer without a database.
"""

from fastapi.testclient import TestClient

from conftest import UNREACHABLE_DATABASE_URL
from forever_api.app import create_app
from forever_api.config import Settings


def client() -> TestClient:
    settings = Settings(database_url=UNREACHABLE_DATABASE_URL, version="abc123")
    return TestClient(create_app(lambda _request: settings), raise_server_exceptions=False)


def test_the_home_page_names_the_app_and_links_the_privacy_policy():
    response = client().get("/")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert "The Forever Project" in response.text
    assert 'href="/privacy"' in response.text


def test_the_privacy_policy_says_what_google_sign_in_shares_and_who_to_contact():
    response = client().get("/privacy")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    text = response.text
    assert "Privacy policy" in text
    assert "Google" in text and "email" in text
    assert "mailto:" in text
    assert 'href="/"' in text
