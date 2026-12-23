"""Editing the workspace, changing members and removing them (#6 follow-up)."""

import pytest

from conftest import sign_in


@pytest.fixture
def joel(api, google):
    browser = api()
    sign_in(browser, google, "joel@example.com", "Joel Maruthodi")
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
def tara(api, google, joel):
    return join(api, google, joel, "tara@example.com", "Tara Illickal", "partner")


@pytest.fixture
def susan(api, google, joel):
    return join(api, google, joel, "susan@example.com", "Mary Karott", "coordinator",
                scope={"sides": ["bride"], "note": "Bride's side"})


@pytest.fixture
def nevin(api, google, joel):
    return join(api, google, joel, "nevin@example.com", "Nevin", "helper")


# ── PATCH /workspace ─────────────────────────────────────────────────────────

def test_a_partner_edits_the_workspace(joel):
    response = joel.patch("/api/v1/workspace", json={
        "place": "Kochi",
        "tradition": "Syro-Malabar",
        "tagline": "Forever starts here",
    })

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["place"] == "Kochi"
    assert body["tradition"] == "Syro-Malabar"
    assert body["tagline"] == "Forever starts here"
    assert joel.get("/api/v1/workspace").json() == body


def test_editing_the_workspace_changes_only_the_fields_sent(joel):
    joel.patch("/api/v1/workspace", json={"tradition": "Kerala Christian", "place": "Kochi"})

    body = joel.patch("/api/v1/workspace", json={"place": "Palakkad"}).json()

    assert body["tradition"] == "Kerala Christian"
    assert body["place"] == "Palakkad"


# The wedding, its date and its venue: test_the_wedding.py (#33).


def test_workspace_edits_are_validated(joel):
    for body in [{"place": None},
                 {"place": 7},
                 {"weddingFunctionId": 7}]:
        response = joel.patch("/api/v1/workspace", json=body)
        assert response.status_code == 400, body
        assert response.json()["type"] == "/problems/validation"


def test_both_partners_may_edit_the_workspace(tara):
    assert tara.patch("/api/v1/workspace", json={"place": "Kochi"}).status_code == 200


def test_coordinators_and_helpers_cannot_edit_the_workspace(joel, susan, nevin):
    for browser in (susan, nevin):
        response = browser.patch("/api/v1/workspace", json={"place": "Elsewhere"})
        assert response.status_code == 403
        assert response.json()["type"] == "/problems/forbidden"
    assert "place" not in joel.get("/api/v1/workspace").json()


# ── PATCH /members/{memberId}: your own display details ─────────────────────

def test_anyone_changes_their_own_display_details(susan):
    response = susan.patch(f"/api/v1/members/{member_id(susan)}", json={
        "name": "Mary Karott K", "short": "Susan", "initials": "MJ", "color": "#123ABC",
    })

    assert response.status_code == 200, response.text
    body = response.json()
    assert (body["name"], body["short"], body["initials"], body["color"]) == (
        "Mary Karott K", "Susan", "MJ", "#123ABC"
    )
    assert body["role"] == "coordinator"
    assert body["scope"]["sides"] == ["bride"]
    assert me(susan) == body


def test_nobody_changes_someone_elses_display_details(joel, susan, nevin):
    for browser, target in ((nevin, susan), (joel, susan), (susan, joel)):
        response = browser.patch(f"/api/v1/members/{member_id(target)}", json={"name": "Renamed"})
        assert response.status_code == 403
    assert me(susan)["name"] == "Mary Karott"


def test_member_edits_are_validated(joel):
    mine = f"/api/v1/members/{member_id(joel)}"
    for body in [{"initials": ""}, {"initials": "ABC"}, {"color": "red"}, {"color": "#12345"},
                 {"name": ""}, {"role": "owner"}, {"scope": {"sides": ["nobody"]}}]:
        response = joel.patch(mine, json=body)
        assert response.status_code == 400, body
        assert response.json()["type"] == "/problems/validation"


# ── PATCH /members/{memberId}: role and scope ───────────────────────────────

def test_a_partner_changes_a_members_role_and_scope(joel, susan, nevin):
    fn = joel.post("/api/v1/functions", json={"name": "Reception", "date": "2027-02-13"}).json()["id"]
    response = joel.patch(f"/api/v1/members/{member_id(nevin)}", json={
        "role": "coordinator", "scope": {"sides": ["groom"], "functionIds": [fn], "note": "Groom's side"},
    })

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["role"] == "coordinator"
    assert body["scope"] == {"sides": ["groom"], "functionIds": [fn], "note": "Groom's side"}
    assert nevin.get("/api/v1/me").json()["can"]["guests"] == "scoped"

    narrowed = joel.patch(f"/api/v1/members/{member_id(susan)}", json={"scope": {"sides": []}}).json()
    assert narrowed["scope"]["sides"] == []
    assert narrowed["role"] == "coordinator"
    assert "note" not in narrowed["scope"]  # a scope sent replaces the old one whole


def test_coordinators_and_helpers_cannot_change_roles_or_scope(joel, susan, nevin):
    for browser, target, body in [
        (susan, nevin, {"role": "coordinator"}),
        (nevin, nevin, {"role": "partner"}),  # not even their own
        (susan, susan, {"scope": {"sides": ["bride", "groom"]}}),
        (susan, susan, {"name": "Susan", "role": "partner"}),  # all or nothing
    ]:
        response = browser.patch(f"/api/v1/members/{member_id(target)}", json=body)
        assert response.status_code == 403, body
    assert me(nevin)["role"] == "helper"
    assert me(susan)["name"] == "Mary Karott"
    assert me(susan)["scope"]["sides"] == ["bride"]


def test_promoting_to_partner_clears_the_scope(joel, susan):
    body = joel.patch(f"/api/v1/members/{member_id(susan)}", json={"role": "partner"}).json()

    assert body["role"] == "partner"
    assert body["scope"] == {"sides": [], "functionIds": []}
    assert member_id(susan) in joel.get("/api/v1/workspace").json()["partnerIds"]


def test_promoting_a_third_partner_is_refused(joel, tara, susan):
    response = joel.patch(f"/api/v1/members/{member_id(susan)}", json={"role": "partner"})

    assert response.status_code == 409
    assert response.json()["type"] == "/problems/partner-limit"
    assert me(susan)["role"] == "coordinator"


def test_a_pending_partner_invite_holds_its_slot_against_promotion(joel, susan):
    joel.post("/api/v1/invites", json={"email": "tara@example.com", "role": "partner"})

    response = joel.patch(f"/api/v1/members/{member_id(susan)}", json={"role": "partner"})

    assert response.status_code == 409
    assert response.json()["type"] == "/problems/partner-limit"


def test_the_last_partner_cannot_step_down(joel, susan):
    response = joel.patch(f"/api/v1/members/{member_id(joel)}", json={"role": "coordinator"})

    assert response.status_code == 409
    assert response.json()["type"] == "/problems/last-partner"
    assert me(joel)["role"] == "partner"


def test_a_partner_may_step_down_while_another_remains(joel, tara):
    response = joel.patch(f"/api/v1/members/{member_id(joel)}", json={"role": "coordinator"})

    assert response.status_code == 200
    assert joel.get("/api/v1/workspace").json()["partnerIds"] == [member_id(tara)]
    assert joel.patch("/api/v1/workspace", json={"place": "Kochi"}).status_code == 403


def test_resending_the_same_role_is_not_a_partner_limit_change(joel, tara):
    response = joel.patch(f"/api/v1/members/{member_id(tara)}", json={"role": "partner"})

    assert response.status_code == 200


# ── DELETE /members/{memberId} ──────────────────────────────────────────────

def test_a_partner_removes_a_member(joel, susan, nevin):
    nevin_id = member_id(nevin)

    response = joel.delete(f"/api/v1/members/{nevin_id}")

    assert response.status_code == 204
    assert nevin_id not in [m["id"] for m in joel.get("/api/v1/members").json()]
    assert nevin.get("/api/v1/me").status_code == 401


def test_removing_a_member_ends_their_sessions(api, google, joel, nevin):
    """The old browser stays signed out even once they belong to a workspace again."""
    joel.delete(f"/api/v1/members/{member_id(nevin)}")

    rejoined = join(api, google, joel, "nevin@example.com", "Nevin", "helper")

    assert rejoined.get("/api/v1/me").status_code == 200
    assert nevin.get("/api/v1/me").status_code == 401


def test_partners_cannot_be_removed(joel, tara):
    for browser, target in ((joel, tara), (joel, joel), (tara, joel)):
        response = browser.delete(f"/api/v1/members/{member_id(target)}")
        assert response.status_code == 409
        assert response.json()["type"] == "/problems/partner-not-removable"
    assert len(joel.get("/api/v1/members").json()) == 2


def test_coordinators_and_helpers_cannot_remove_members(joel, susan, nevin):
    for browser, target in ((susan, nevin), (nevin, susan), (nevin, nevin)):
        assert browser.delete(f"/api/v1/members/{member_id(target)}").status_code == 403
    assert len(joel.get("/api/v1/members").json()) == 3


def test_a_former_partner_who_invited_people_can_be_removed(api, google, joel, tara):
    """Their pending invites are revoked with them; accepted ones keep working."""
    join(api, google, tara, "nevin@example.com", "Nevin", "helper")
    tara.post("/api/v1/invites", json={"email": "aunt@example.com", "role": "coordinator"})
    joel.patch(f"/api/v1/members/{member_id(tara)}", json={"role": "coordinator"})

    response = joel.delete(f"/api/v1/members/{member_id(tara)}")

    assert response.status_code == 204, response.text
    assert joel.get("/api/v1/invites").json() == []
    assert {m["email"] for m in joel.get("/api/v1/members").json()} == {
        "joel@example.com", "nevin@example.com"
    }


# ── Other workspaces ─────────────────────────────────────────────────────────

def test_members_of_other_workspaces_are_not_found(api, google, joel):
    other = api()
    sign_in(other, google, "other@example.com", "Other Couple")
    friend = join(api, google, other, "friend@example.com", "Friend", "helper")

    for target in (other, friend):
        path = f"/api/v1/members/{member_id(target)}"
        assert joel.patch(path, json={"role": "coordinator"}).status_code == 404
        assert joel.patch(path, json={"name": "Renamed"}).status_code == 404
        assert joel.delete(path).status_code == 404
    assert joel.patch("/api/v1/members/no-such-id", json={"name": "x"}).status_code == 404
    assert joel.delete("/api/v1/members/no-such-id").status_code == 404
    assert len(other.get("/api/v1/members").json()) == 2
    assert me(friend)["name"] == "Friend"
