"""Inviting people, joining by Google sign-in, and revoking invites (#6)."""

import pytest

from conftest import sign_in


@pytest.fixture
def thomas(api, google):
    browser = api()
    sign_in(browser, google, "thomas@example.com", "Thomas Varghese")
    return browser


def invite(browser, email, role="partner", **extra):
    return browser.post("/api/v1/invites", json={"email": email, "role": role, **extra})


def test_invited_partner_joins_the_workspace_on_sign_in(api, google, thomas):
    created = invite(thomas, "Helena@Example.com")

    assert created.status_code == 201
    body = created.json()
    assert body["email"] == "helena@example.com"
    assert body["role"] == "partner"
    assert body["invitedBy"] == thomas.get("/api/v1/me").json()["member"]["id"]
    assert body["createdAt"].endswith("+05:30")
    assert [i["id"] for i in thomas.get("/api/v1/invites").json()] == [body["id"]]

    helena = api()
    sign_in(helena, google, "helena@example.com", "Helena")

    me = helena.get("/api/v1/me").json()
    assert me["member"]["role"] == "partner"
    assert me["workspace"]["id"] == thomas.get("/api/v1/me").json()["workspace"]["id"]
    assert len(me["workspace"]["partnerIds"]) == 2
    assert {m["email"] for m in thomas.get("/api/v1/members").json()} == {
        "thomas@example.com", "helena@example.com"
    }
    assert thomas.get("/api/v1/invites").json() == []  # accepted, no longer pending


def test_coordinator_joins_with_their_scope_and_cannot_manage_members(api, google, thomas):
    invite(thomas, "amma@example.com", "coordinator",
           scope={"sides": ["bride"], "note": "Bride's side guests and contribution"})
    amma = api()
    sign_in(amma, google, "amma@example.com", "Mary Joseph")

    me = amma.get("/api/v1/me").json()
    assert me["member"]["role"] == "coordinator"
    assert me["member"]["scope"]["sides"] == ["bride"]
    assert me["member"]["scope"]["note"] == "Bride's side guests and contribution"
    assert me["can"]["budget"] == "none"
    assert me["can"]["guests"] == "scoped"
    assert me["workspace"]["partnerIds"] == [thomas.get("/api/v1/me").json()["member"]["id"]]

    assert invite(amma, "someone@example.com", "helper").status_code == 403
    assert amma.get("/api/v1/invites").status_code == 403


def test_helper_cannot_revoke_invites(api, google, thomas):
    pending = invite(thomas, "aunt@example.com", "coordinator").json()
    invite(thomas, "jerin@example.com", "helper")
    jerin = api()
    sign_in(jerin, google, "jerin@example.com", "Jerin")

    assert jerin.delete(f"/api/v1/invites/{pending['id']}").status_code == 403
    assert [i["email"] for i in thomas.get("/api/v1/invites").json()] == ["aunt@example.com"]


def test_a_workspace_has_at_most_two_partners(api, google, thomas):
    assert invite(thomas, "helena@example.com").status_code == 201

    third = invite(thomas, "third@example.com")

    assert third.status_code == 409
    assert third.json()["type"] == "/problems/partner-limit"
    assert invite(thomas, "amma@example.com", "coordinator").status_code == 201


def test_one_pending_invite_per_email(thomas):
    invite(thomas, "amma@example.com", "coordinator")

    again = invite(thomas, "AMMA@example.com", "helper")

    assert again.status_code == 409
    assert again.json()["type"] == "/problems/duplicate-invite"


def test_someone_already_in_a_workspace_cannot_be_invited(api, google, thomas):
    helena = api()
    sign_in(helena, google, "helena@example.com", "Helena")  # got her own workspace first

    response = invite(thomas, "helena@example.com")

    assert response.status_code == 409
    assert response.json()["type"] == "/problems/already-a-member"


def test_invites_are_validated(thomas):
    for body in [{"email": "not-an-email", "role": "partner"},
                 {"email": "x@example.com", "role": "owner"},
                 {"role": "partner"}]:
        response = thomas.post("/api/v1/invites", json=body)
        assert response.status_code == 400, body
        assert response.json()["type"] == "/problems/validation"


def test_a_revoked_invite_can_no_longer_be_used_to_join(api, google, thomas):
    pending = invite(thomas, "helena@example.com").json()

    response = thomas.delete(f"/api/v1/invites/{pending['id']}")

    assert response.status_code == 204
    assert thomas.get("/api/v1/invites").json() == []
    helena = api()
    sign_in(helena, google, "helena@example.com", "Helena")
    assert helena.get("/api/v1/me").json()["workspace"]["id"] != thomas.get("/api/v1/me").json()["workspace"]["id"]
    assert len(thomas.get("/api/v1/members").json()) == 1
    # Revoking freed the partner slot.
    assert invite(thomas, "someone-else@example.com").status_code == 201


def test_revoking_is_404_for_unknown_used_or_other_workspaces_invites(api, google, thomas):
    other = api()
    sign_in(other, google, "other@example.com", "Other Couple")
    theirs = invite(other, "friend@example.com", "helper").json()
    ours = invite(thomas, "jerin@example.com", "helper").json()
    sign_in(api(), google, "jerin@example.com", "Jerin")  # accepted

    assert thomas.delete(f"/api/v1/invites/{theirs['id']}").status_code == 404
    assert thomas.delete(f"/api/v1/invites/{ours['id']}").status_code == 404
    assert thomas.delete("/api/v1/invites/no-such-id").status_code == 404
    assert [i["id"] for i in other.get("/api/v1/invites").json()] == [theirs["id"]]
