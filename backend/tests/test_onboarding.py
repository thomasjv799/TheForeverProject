"""Onboarding (#37): the Partner who created the Workspace goes through it
once, the first time they sign in; it ends when they finish or skip it, and
nobody else in the Workspace is sent to it."""

import pytest

from conftest import sign_in

ME = "/api/v1/me"
WORKSPACE = "/api/v1/workspace"
ONBOARDING = "/api/v1/workspace/onboarding"


def ok(response):
    assert response.status_code == 200, response.text
    return response.json()


@pytest.fixture
def thomas(api, google):
    browser = api()
    sign_in(browser, google, "thomas@example.com", "Thomas Varghese")
    return browser


def join(api, google, partner, email, name, role, **extra):
    assert partner.post("/api/v1/invites", json={"email": email, "role": role, **extra}).status_code == 201
    browser = api()
    sign_in(browser, google, email, name)
    return browser


def test_the_partner_who_created_the_workspace_is_due_onboarding(thomas):
    me = ok(thomas.get(ME))
    assert me["onboarding"] == "workspace"
    assert me["workspace"]["onboardedAt"] is None


def test_nobody_else_in_the_workspace_is_sent_to_the_workspace_onboarding(api, google, thomas):
    helena = join(api, google, thomas, "helena@example.com", "Helena Mathew", "partner")
    amma = join(api, google, thomas, "amma@example.com", "Amma", "coordinator", scope={"sides": ["bride"]})
    jerin = join(api, google, thomas, "jerin@example.com", "Jerin", "helper")

    # The invited Partner gets her own two steps instead (#39).
    assert ok(helena.get(ME))["onboarding"] == "personal"
    for browser in (amma, jerin):
        assert ok(browser.get(ME))["onboarding"] is None
    assert ok(thomas.get(ME))["onboarding"] == "workspace"


def test_finishing_ends_onboarding_for_the_workspace(thomas):
    body = ok(thomas.post(ONBOARDING, json={"skipped": False}))

    assert body["onboardedAt"] is not None
    assert body["onboardingSkipped"] is False
    me = ok(thomas.get(ME))
    assert me["onboarding"] is None
    assert me["workspace"]["onboardedAt"] == body["onboardedAt"]


def test_skipping_ends_it_too_and_says_it_was_skipped(thomas):
    body = ok(thomas.post(ONBOARDING, json={"skipped": True}))

    assert body["onboardedAt"] is not None
    assert body["onboardingSkipped"] is True
    assert ok(thomas.get(ME))["onboarding"] is None


def test_once_over_onboarding_stays_over(thomas):
    first = ok(thomas.post(ONBOARDING, json={"skipped": True}))

    again = ok(thomas.post(ONBOARDING, json={"skipped": False}))

    assert again["onboardedAt"] == first["onboardedAt"]
    assert again["onboardingSkipped"] is True


def test_the_invited_partner_may_end_it_but_coordinators_and_helpers_may_not(api, google, thomas):
    amma = join(api, google, thomas, "amma@example.com", "Amma", "coordinator", scope={"sides": ["bride"]})
    jerin = join(api, google, thomas, "jerin@example.com", "Jerin", "helper")
    for browser in (amma, jerin):
        assert browser.post(ONBOARDING, json={"skipped": True}).status_code == 403
    assert ok(thomas.get(ME))["onboarding"] == "workspace"

    helena = join(api, google, thomas, "helena@example.com", "Helena Mathew", "partner")
    ok(helena.post(ONBOARDING, json={"skipped": False}))
    assert ok(thomas.get(ME))["onboarding"] is None


def test_the_answer_must_say_whether_it_was_skipped(thomas):
    assert thomas.post(ONBOARDING, json={}).status_code == 400
    assert thomas.post(ONBOARDING, json={"skipped": False, "onboardedAt": "2027-01-01T00:00:00+05:30"}).status_code == 400
    assert ok(thomas.get(ME))["onboarding"] == "workspace"
