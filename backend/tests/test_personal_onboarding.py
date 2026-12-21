"""Personal steps of Onboarding (#39): each Partner records when they finished
their personal steps. The invited Partner is sent to her own two steps
(personal Target, personal prep) until she finishes them, whatever the state
of the Workspace's Onboarding; Coordinators and Helpers never are."""

import pytest

from conftest import sign_in

ME = "/api/v1/me"
PERSONAL = "/api/v1/me/onboarding"
WORKSPACE_ONBOARDING = "/api/v1/workspace/onboarding"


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


@pytest.fixture
def helena(api, google, thomas):
    return join(api, google, thomas, "helena@example.com", "Helena Mathew", "partner")


def test_the_invited_partner_is_due_her_personal_steps_while_the_workspace_is_still_set_up(thomas, helena):
    me = ok(helena.get(ME))

    assert me["onboarding"] == "personal"
    assert me["personalOnboardedAt"] is None
    assert ok(thomas.get(ME))["onboarding"] == "workspace"


def test_the_invited_partner_is_due_them_after_the_workspace_is_set_up_too(thomas, helena):
    ok(thomas.post(WORKSPACE_ONBOARDING, json={"skipped": False}))

    assert ok(helena.get(ME))["onboarding"] == "personal"
    assert ok(thomas.get(ME))["onboarding"] is None


def test_finishing_her_personal_steps_records_when_and_ends_them(thomas, helena):
    body = ok(helena.post(PERSONAL))

    assert body["personalOnboardedAt"] is not None
    assert body["onboarding"] is None
    me = ok(helena.get(ME))
    assert me["onboarding"] is None
    assert me["personalOnboardedAt"] == body["personalOnboardedAt"]
    # Thomas's own state is his: still the Workspace's steps, nothing recorded for him.
    thomas_me = ok(thomas.get(ME))
    assert thomas_me["onboarding"] == "workspace"
    assert thomas_me["personalOnboardedAt"] is None


def test_once_finished_the_first_time_stays(helena):
    first = ok(helena.post(PERSONAL))

    again = ok(helena.post(PERSONAL))

    assert again["personalOnboardedAt"] == first["personalOnboardedAt"]


def test_the_creating_partner_records_his_too_and_is_never_sent_to_the_invited_partners_steps(thomas):
    body = ok(thomas.post(PERSONAL))
    assert body["personalOnboardedAt"] is not None
    assert body["onboarding"] == "workspace"

    ok(thomas.post(WORKSPACE_ONBOARDING, json={"skipped": True}))
    assert ok(thomas.get(ME))["onboarding"] is None


def test_skipping_the_workspace_onboarding_never_sends_its_creator_to_personal_steps(thomas):
    ok(thomas.post(WORKSPACE_ONBOARDING, json={"skipped": True}))

    me = ok(thomas.get(ME))

    assert me["onboarding"] is None
    assert me["personalOnboardedAt"] is None


def test_coordinators_and_helpers_have_no_personal_steps(api, google, thomas):
    amma = join(api, google, thomas, "amma@example.com", "Amma", "coordinator", scope={"sides": ["bride"]})
    jerin = join(api, google, thomas, "jerin@example.com", "Jerin", "helper")

    for browser in (amma, jerin):
        me = ok(browser.get(ME))
        assert me["onboarding"] is None
        assert me["personalOnboardedAt"] is None
        assert browser.post(PERSONAL).status_code == 403
