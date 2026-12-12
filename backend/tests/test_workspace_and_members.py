"""Editing the workspace, changing members and removing them (#6 follow-up)."""

import pytest

from conftest import sign_in


@pytest.fixture
def thomas(api, google):
    browser = api()
    sign_in(browser, google, "thomas@example.com", "Thomas Varghese")
    return browser


def join(api, google, partner, email, name, role, **extra):
    """Invite someone into the partner's workspace and sign them in."""
    created = partner.post("/api/v1/invites", json={"email": email, "role": role, **extra})
    assert created.status_code == 201, created.text
    browser = api()
    sign_in(browser, google, email, name)
    return browser


def me(browser):
    return browser.get("/api/v1/me").json()["member"]


def member_id(browser):
    return me(browser)["id"]


@pytest.fixture
def helena(api, google, thomas):
    return join(api, google, thomas, "helena@example.com", "Helena Mathew", "partner")


@pytest.fixture
def amma(api, google, thomas):
    return join(api, google, thomas, "amma@example.com", "Mary Joseph", "coordinator",
                scope={"sides": ["bride"], "note": "Bride's side"})


@pytest.fixture
def jerin(api, google, thomas):
    return join(api, google, thomas, "jerin@example.com", "Jerin", "helper")


# ── PATCH /workspace ─────────────────────────────────────────────────────────

def test_a_partner_edits_the_workspace(thomas):
    response = thomas.patch("/api/v1/workspace", json={
        "weddingDateTime": "2027-01-24T10:30:00+05:30",
        "church": "St. Mary's Forane Church",
        "receptionVenue": "Le Meridien",
        "place": "Kochi",
        "tradition": "Syro-Malabar",
        "tagline": "Forever starts here",
    })

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["weddingDateTime"] == "2027-01-24T10:30:00+05:30"
    assert body["church"] == "St. Mary's Forane Church"
    assert body["receptionVenue"] == "Le Meridien"
    assert body["tagline"] == "Forever starts here"
    assert thomas.get("/api/v1/workspace").json() == body


def test_editing_the_workspace_changes_only_the_fields_sent(thomas):
    thomas.patch("/api/v1/workspace", json={"church": "St. Mary's", "place": "Kochi"})

    body = thomas.patch("/api/v1/workspace", json={"place": "Kottayam"}).json()

    assert body["church"] == "St. Mary's"
    assert body["place"] == "Kottayam"


def test_wedding_time_is_stored_as_an_instant_and_served_in_ist(thomas):
    body = thomas.patch("/api/v1/workspace", json={"weddingDateTime": "2027-01-24T05:00:00Z"}).json()

    assert body["weddingDateTime"] == "2027-01-24T10:30:00+05:30"


def test_the_wedding_time_can_be_cleared(thomas):
    thomas.patch("/api/v1/workspace", json={"weddingDateTime": "2027-01-24T10:30:00+05:30"})

    body = thomas.patch("/api/v1/workspace", json={"weddingDateTime": None}).json()

    assert body["weddingDateTime"] is None


def test_workspace_edits_are_validated(thomas):
    for body in [{"weddingDateTime": "2027-01-24T10:30:00"},  # no offset
                 {"weddingDateTime": "someday"},
                 {"church": None},
                 {"church": 7}]:
        response = thomas.patch("/api/v1/workspace", json=body)
        assert response.status_code == 400, body
        assert response.json()["type"] == "/problems/validation"


def test_both_partners_may_edit_the_workspace(helena):
    assert helena.patch("/api/v1/workspace", json={"place": "Kochi"}).status_code == 200


def test_coordinators_and_helpers_cannot_edit_the_workspace(thomas, amma, jerin):
    for browser in (amma, jerin):
        response = browser.patch("/api/v1/workspace", json={"place": "Elsewhere"})
        assert response.status_code == 403
        assert response.json()["type"] == "/problems/forbidden"
    assert "place" not in thomas.get("/api/v1/workspace").json()


# ── PATCH /members/{memberId}: your own display details ─────────────────────

def test_anyone_changes_their_own_display_details(amma):
    response = amma.patch(f"/api/v1/members/{member_id(amma)}", json={
        "name": "Mary Joseph K", "short": "Amma", "initials": "MJ", "color": "#123ABC",
    })

    assert response.status_code == 200, response.text
    body = response.json()
    assert (body["name"], body["short"], body["initials"], body["color"]) == (
        "Mary Joseph K", "Amma", "MJ", "#123ABC"
    )
    assert body["role"] == "coordinator"
    assert body["scope"]["sides"] == ["bride"]
    assert me(amma) == body


def test_nobody_changes_someone_elses_display_details(thomas, amma, jerin):
    for browser, target in ((jerin, amma), (thomas, amma), (amma, thomas)):
        response = browser.patch(f"/api/v1/members/{member_id(target)}", json={"name": "Renamed"})
        assert response.status_code == 403
    assert me(amma)["name"] == "Mary Joseph"


def test_member_edits_are_validated(thomas):
    mine = f"/api/v1/members/{member_id(thomas)}"
    for body in [{"initials": ""}, {"initials": "ABC"}, {"color": "red"}, {"color": "#12345"},
                 {"name": ""}, {"role": "owner"}, {"scope": {"sides": ["nobody"]}}]:
        response = thomas.patch(mine, json=body)
        assert response.status_code == 400, body
        assert response.json()["type"] == "/problems/validation"


# ── PATCH /members/{memberId}: role and scope ───────────────────────────────

def test_a_partner_changes_a_members_role_and_scope(thomas, amma, jerin):
    fn = thomas.post("/api/v1/functions", json={"name": "Reception", "date": "2027-01-30"}).json()["id"]
    response = thomas.patch(f"/api/v1/members/{member_id(jerin)}", json={
        "role": "coordinator", "scope": {"sides": ["groom"], "functionIds": [fn], "note": "Groom's side"},
    })

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["role"] == "coordinator"
    assert body["scope"] == {"sides": ["groom"], "functionIds": [fn], "note": "Groom's side"}
    assert jerin.get("/api/v1/me").json()["can"]["guests"] == "scoped"

    narrowed = thomas.patch(f"/api/v1/members/{member_id(amma)}", json={"scope": {"sides": []}}).json()
    assert narrowed["scope"]["sides"] == []
    assert narrowed["role"] == "coordinator"
    assert "note" not in narrowed["scope"]  # a scope sent replaces the old one whole


def test_coordinators_and_helpers_cannot_change_roles_or_scope(thomas, amma, jerin):
    for browser, target, body in [
        (amma, jerin, {"role": "coordinator"}),
        (jerin, jerin, {"role": "partner"}),  # not even their own
        (amma, amma, {"scope": {"sides": ["bride", "groom"]}}),
        (amma, amma, {"name": "Amma", "role": "partner"}),  # all or nothing
    ]:
        response = browser.patch(f"/api/v1/members/{member_id(target)}", json=body)
        assert response.status_code == 403, body
    assert me(jerin)["role"] == "helper"
    assert me(amma)["name"] == "Mary Joseph"
    assert me(amma)["scope"]["sides"] == ["bride"]


def test_promoting_to_partner_clears_the_scope(thomas, amma):
    body = thomas.patch(f"/api/v1/members/{member_id(amma)}", json={"role": "partner"}).json()

    assert body["role"] == "partner"
    assert body["scope"] == {"sides": [], "functionIds": []}
    assert member_id(amma) in thomas.get("/api/v1/workspace").json()["partnerIds"]


def test_promoting_a_third_partner_is_refused(thomas, helena, amma):
    response = thomas.patch(f"/api/v1/members/{member_id(amma)}", json={"role": "partner"})

    assert response.status_code == 409
    assert response.json()["type"] == "/problems/partner-limit"
    assert me(amma)["role"] == "coordinator"


def test_a_pending_partner_invite_holds_its_slot_against_promotion(thomas, amma):
    thomas.post("/api/v1/invites", json={"email": "helena@example.com", "role": "partner"})

    response = thomas.patch(f"/api/v1/members/{member_id(amma)}", json={"role": "partner"})

    assert response.status_code == 409
    assert response.json()["type"] == "/problems/partner-limit"


def test_the_last_partner_cannot_step_down(thomas, amma):
    response = thomas.patch(f"/api/v1/members/{member_id(thomas)}", json={"role": "coordinator"})

    assert response.status_code == 409
    assert response.json()["type"] == "/problems/last-partner"
    assert me(thomas)["role"] == "partner"


def test_a_partner_may_step_down_while_another_remains(thomas, helena):
    response = thomas.patch(f"/api/v1/members/{member_id(thomas)}", json={"role": "coordinator"})

    assert response.status_code == 200
    assert thomas.get("/api/v1/workspace").json()["partnerIds"] == [member_id(helena)]
    assert thomas.patch("/api/v1/workspace", json={"place": "Kochi"}).status_code == 403


def test_resending_the_same_role_is_not_a_partner_limit_change(thomas, helena):
    response = thomas.patch(f"/api/v1/members/{member_id(helena)}", json={"role": "partner"})

    assert response.status_code == 200


# ── DELETE /members/{memberId} ──────────────────────────────────────────────

def test_a_partner_removes_a_member(thomas, amma, jerin):
    jerin_id = member_id(jerin)

    response = thomas.delete(f"/api/v1/members/{jerin_id}")

    assert response.status_code == 204
    assert jerin_id not in [m["id"] for m in thomas.get("/api/v1/members").json()]
    assert jerin.get("/api/v1/me").status_code == 401


def test_removing_a_member_ends_their_sessions(api, google, thomas, jerin):
    """The old browser stays signed out even once they belong to a workspace again."""
    thomas.delete(f"/api/v1/members/{member_id(jerin)}")

    rejoined = join(api, google, thomas, "jerin@example.com", "Jerin", "helper")

    assert rejoined.get("/api/v1/me").status_code == 200
    assert jerin.get("/api/v1/me").status_code == 401


def test_partners_cannot_be_removed(thomas, helena):
    for browser, target in ((thomas, helena), (thomas, thomas), (helena, thomas)):
        response = browser.delete(f"/api/v1/members/{member_id(target)}")
        assert response.status_code == 409
        assert response.json()["type"] == "/problems/partner-not-removable"
    assert len(thomas.get("/api/v1/members").json()) == 2


def test_coordinators_and_helpers_cannot_remove_members(thomas, amma, jerin):
    for browser, target in ((amma, jerin), (jerin, amma), (jerin, jerin)):
        assert browser.delete(f"/api/v1/members/{member_id(target)}").status_code == 403
    assert len(thomas.get("/api/v1/members").json()) == 3


def test_a_former_partner_who_invited_people_can_be_removed(api, google, thomas, helena):
    """Their pending invites are revoked with them; accepted ones keep working."""
    join(api, google, helena, "jerin@example.com", "Jerin", "helper")
    helena.post("/api/v1/invites", json={"email": "aunt@example.com", "role": "coordinator"})
    thomas.patch(f"/api/v1/members/{member_id(helena)}", json={"role": "coordinator"})

    response = thomas.delete(f"/api/v1/members/{member_id(helena)}")

    assert response.status_code == 204, response.text
    assert thomas.get("/api/v1/invites").json() == []
    assert {m["email"] for m in thomas.get("/api/v1/members").json()} == {
        "thomas@example.com", "jerin@example.com"
    }


# ── Other workspaces ─────────────────────────────────────────────────────────

def test_members_of_other_workspaces_are_not_found(api, google, thomas):
    other = api()
    sign_in(other, google, "other@example.com", "Other Couple")
    friend = join(api, google, other, "friend@example.com", "Friend", "helper")

    for target in (other, friend):
        path = f"/api/v1/members/{member_id(target)}"
        assert thomas.patch(path, json={"role": "coordinator"}).status_code == 404
        assert thomas.patch(path, json={"name": "Renamed"}).status_code == 404
        assert thomas.delete(path).status_code == 404
    assert thomas.patch("/api/v1/members/no-such-id", json={"name": "x"}).status_code == 404
    assert thomas.delete("/api/v1/members/no-such-id").status_code == 404
    assert len(other.get("/api/v1/members").json()) == 2
    assert me(friend)["name"] == "Friend"
