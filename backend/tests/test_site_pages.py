"""The privacy policy Google's consent screen links to (#19), and the home
page it no longer serves: Variant A is the home page now (#29, ADR 0005).

The privacy policy is public, so like health it must answer without a database.
"""

from fastapi.testclient import TestClient

from conftest import UNREACHABLE_DATABASE_URL
from forever_api.app import create_app
from forever_api.config import Settings


def client() -> TestClient:
    settings = Settings(database_url=UNREACHABLE_DATABASE_URL, version="abc123")
    return TestClient(create_app(lambda _request: settings), raise_server_exceptions=False)


def test_the_worker_no_longer_serves_a_home_page_of_its_own():
    # Workers static assets answer / with Variant A's index.html.
    assert client().get("/").status_code == 404


def test_the_privacy_policy_says_what_google_sign_in_shares_and_who_to_contact():
    response = client().get("/privacy")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    text = response.text
    assert "Privacy policy" in text
    assert "Google" in text and "email" in text
    assert "mailto:" in text
    assert "Resend delivers email alerts" in text
    assert "Other people a partner adds to their alerts" in text and "unsubscribe link" in text
    assert 'href="/"' in text


def test_the_privacy_policy_says_who_reads_the_slack_check_in():
    text = client().get("/privacy").text

    assert "Slack" in text and "OpenRouter" in text and "language model" in text
