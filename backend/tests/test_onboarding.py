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
def joel(api, google):
    browser = api()
    sign_in(browser, google, "joel@example.com", "Joel Maruthodi")
    return browser


def join(api, google, partner, email, name, role, **extra):
    assert partner.post("/api/v1/invites", json={"email": email, "role": role, **extra}).status_code == 201
    browser = api()
    sign_in(browser, google, email, name)
    return browser


def test_the_partner_who_created_the_workspace_is_due_onboarding(joel):
    me = ok(joel.get(ME))
    assert me["onboarding"] == "workspace"
    assert me["workspace"]["onboardedAt"] is None


def test_nobody_else_in_the_workspace_is_sent_to_the_workspace_onboarding(api, google, joel):
    tara = join(api, google, joel, "tara@example.com", "Tara Illickal", "partner")
    susan = join(api, google, joel, "susan@example.com", "Susan", "coordinator", scope={"sides": ["bride"]})
    nevin = join(api, google, joel, "nevin@example.com", "Nevin", "helper")

    # The invited Partner gets her own two steps instead (#39).
    assert ok(tara.get(ME))["onboarding"] == "personal"
    for browser in (susan, nevin):
        assert ok(browser.get(ME))["onboarding"] is None
    assert ok(joel.get(ME))["onboarding"] == "workspace"


def test_finishing_ends_onboarding_for_the_workspace(joel):
    body = ok(joel.post(ONBOARDING, json={"skipped": False}))

    assert body["onboardedAt"] is not None
    assert body["onboardingSkipped"] is False
    me = ok(joel.get(ME))
    assert me["onboarding"] is None
    assert me["workspace"]["onboardedAt"] == body["onboardedAt"]


def test_skipping_ends_it_too_and_says_it_was_skipped(joel):
    body = ok(joel.post(ONBOARDING, json={"skipped": True}))

    assert body["onboardedAt"] is not None
    assert body["onboardingSkipped"] is True
    assert ok(joel.get(ME))["onboarding"] is None


def test_once_over_onboarding_stays_over(joel):
    first = ok(joel.post(ONBOARDING, json={"skipped": True}))

    again = ok(joel.post(ONBOARDING, json={"skipped": False}))

    assert again["onboardedAt"] == first["onboardedAt"]
    assert again["onboardingSkipped"] is True


def test_the_invited_partner_may_end_it_but_coordinators_and_helpers_may_not(api, google, joel):
    susan = join(api, google, joel, "susan@example.com", "Susan", "coordinator", scope={"sides": ["bride"]})
    nevin = join(api, google, joel, "nevin@example.com", "Nevin", "helper")
    for browser in (susan, nevin):
        assert browser.post(ONBOARDING, json={"skipped": True}).status_code == 403
    assert ok(joel.get(ME))["onboarding"] == "workspace"

    tara = join(api, google, joel, "tara@example.com", "Tara Illickal", "partner")
    ok(tara.post(ONBOARDING, json={"skipped": False}))
    assert ok(joel.get(ME))["onboarding"] is None


def test_the_answer_must_say_whether_it_was_skipped(joel):
    assert joel.post(ONBOARDING, json={}).status_code == 400
    assert joel.post(ONBOARDING, json={"skipped": False, "onboardedAt": "2027-01-01T00:00:00+05:30"}).status_code == 400
    assert ok(joel.get(ME))["onboarding"] == "workspace"
