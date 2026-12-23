"""Inviting people, joining by Google sign-in, and revoking invites (#6)."""

import pytest

from conftest import sign_in


@pytest.fixture
def joel(api, google):
    browser = api()
    sign_in(browser, google, "joel@example.com", "Joel Maruthodi")
    return browser


def invite(browser, email, role="partner", **extra):
    return browser.post("/api/v1/invites", json={"email": email, "role": role, **extra})


def test_invited_partner_joins_the_workspace_on_sign_in(api, google, joel):
    created = invite(joel, "Tara@Example.com")

    assert created.status_code == 201
    body = created.json()
    assert body["email"] == "tara@example.com"
    assert body["role"] == "partner"
    assert body["invitedBy"] == joel.get("/api/v1/me").json()["member"]["id"]
    assert body["createdAt"].endswith("+05:30")
    assert [i["id"] for i in joel.get("/api/v1/invites").json()] == [body["id"]]

    tara = api()
    sign_in(tara, google, "tara@example.com", "Tara")

    me = tara.get("/api/v1/me").json()
    assert me["member"]["role"] == "partner"
    assert me["workspace"]["id"] == joel.get("/api/v1/me").json()["workspace"]["id"]
    assert len(me["workspace"]["partnerIds"]) == 2
    assert {m["email"] for m in joel.get("/api/v1/members").json()} == {
        "joel@example.com", "tara@example.com"
    }
    assert joel.get("/api/v1/invites").json() == []  # accepted, no longer pending


def test_coordinator_joins_with_their_scope_and_cannot_manage_members(api, google, joel):
    invite(joel, "susan@example.com", "coordinator",
           scope={"sides": ["bride"], "note": "Bride's side guests and contribution"})
    susan = api()
    sign_in(susan, google, "susan@example.com", "Mary Karott")

    me = susan.get("/api/v1/me").json()
    assert me["member"]["role"] == "coordinator"
    assert me["member"]["scope"]["sides"] == ["bride"]
    assert me["member"]["scope"]["note"] == "Bride's side guests and contribution"
    assert me["can"]["budget"] == "none"
    assert me["can"]["guests"] == "scoped"
    assert me["workspace"]["partnerIds"] == [joel.get("/api/v1/me").json()["member"]["id"]]

    assert invite(susan, "someone@example.com", "helper").status_code == 403
    assert susan.get("/api/v1/invites").status_code == 403


def test_helper_cannot_revoke_invites(api, google, joel):
    pending = invite(joel, "aunt@example.com", "coordinator").json()
    invite(joel, "nevin@example.com", "helper")
    nevin = api()
    sign_in(nevin, google, "nevin@example.com", "Nevin")

    assert nevin.delete(f"/api/v1/invites/{pending['id']}").status_code == 403
    assert [i["email"] for i in joel.get("/api/v1/invites").json()] == ["aunt@example.com"]


def test_a_workspace_has_at_most_two_partners(api, google, joel):
    assert invite(joel, "tara@example.com").status_code == 201

    third = invite(joel, "third@example.com")

    assert third.status_code == 409
    assert third.json()["type"] == "/problems/partner-limit"
    assert invite(joel, "susan@example.com", "coordinator").status_code == 201


def test_one_pending_invite_per_email(joel):
    invite(joel, "susan@example.com", "coordinator")

    again = invite(joel, "SUSAN@example.com", "helper")

    assert again.status_code == 409
    assert again.json()["type"] == "/problems/duplicate-invite"


def test_someone_already_in_a_workspace_cannot_be_invited(api, google, joel):
    tara = api()
    sign_in(tara, google, "tara@example.com", "Tara")  # got her own workspace first

    response = invite(joel, "tara@example.com")

    assert response.status_code == 409
    assert response.json()["type"] == "/problems/already-a-member"


def test_invites_are_validated(joel):
    for body in [{"email": "not-an-email", "role": "partner"},
                 {"email": "x@example.com", "role": "owner"},
                 {"role": "partner"}]:
        response = joel.post("/api/v1/invites", json=body)
        assert response.status_code == 400, body
        assert response.json()["type"] == "/problems/validation"


def test_a_revoked_invite_can_no_longer_be_used_to_join(api, google, joel):
    pending = invite(joel, "tara@example.com").json()

    response = joel.delete(f"/api/v1/invites/{pending['id']}")

    assert response.status_code == 204
    assert joel.get("/api/v1/invites").json() == []
    tara = api()
    sign_in(tara, google, "tara@example.com", "Tara")
    assert tara.get("/api/v1/me").json()["workspace"]["id"] != joel.get("/api/v1/me").json()["workspace"]["id"]
    assert len(joel.get("/api/v1/members").json()) == 1
    # Revoking freed the partner slot.
    assert invite(joel, "someone-else@example.com").status_code == 201


def test_revoking_is_404_for_unknown_used_or_other_workspaces_invites(api, google, joel):
    other = api()
    sign_in(other, google, "other@example.com", "Other Couple")
    theirs = invite(other, "friend@example.com", "helper").json()
    ours = invite(joel, "nevin@example.com", "helper").json()
    sign_in(api(), google, "nevin@example.com", "Nevin")  # accepted

    assert joel.delete(f"/api/v1/invites/{theirs['id']}").status_code == 404
    assert joel.delete(f"/api/v1/invites/{ours['id']}").status_code == 404
    assert joel.delete("/api/v1/invites/no-such-id").status_code == 404
    assert [i["id"] for i in other.get("/api/v1/invites").json()] == [theirs["id"]]
