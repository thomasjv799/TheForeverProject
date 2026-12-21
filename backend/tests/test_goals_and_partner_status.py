"""Goals, the first private My space area, and partner status (#7).

Rules: docs/superpowers/specs/2026-12-09-partner-status-design.md, amended by
ADR 0006. The owner sees and edits their goals in full; the other partner gets
numbers over all of them through /partner/status (and reads the Visible ones
through /partner/goals, see test_my_space_visibility.py); coordinators and
helpers get nothing.
"""

import pytest

from conftest import sign_in

GOALS = "/api/v1/me/goals"
STATUS = "/api/v1/partner/status"


def join(api, google, partner, email, name, role, **extra):
    created = partner.post("/api/v1/invites", json={"email": email, "role": role, **extra})
    assert created.status_code == 201, created.text
    browser = api()
    sign_in(browser, google, email, name)
    return browser


@pytest.fixture
def thomas(api, google):
    browser = api()
    sign_in(browser, google, "thomas@example.com", "Thomas Varghese")
    return browser


@pytest.fixture
def helena(api, google, thomas):
    return join(api, google, thomas, "helena@example.com", "Helena Mathew", "partner")


@pytest.fixture
def amma(api, google, thomas):
    return join(api, google, thomas, "amma@example.com", "Mary Joseph", "coordinator", scope={"sides": ["bride"]})


@pytest.fixture
def jerin(api, google, thomas):
    return join(api, google, thomas, "jerin@example.com", "Jerin", "helper")


def add_goal(browser, **fields):
    body = {"title": "A goal", "period": "month", **fields}
    response = browser.post(GOALS, json=body)
    assert response.status_code == 201, response.text
    return response.json()


def member_id(browser):
    return browser.get("/api/v1/me").json()["member"]["id"]


# ── The owner ────────────────────────────────────────────────────────────────

def test_the_owner_creates_lists_edits_and_deletes_goals(thomas):
    created = add_goal(
        thomas, title="Run 5 km", period="week", startDate="2026-12-07", targetDate="2026-12-13",
        current=2, target=5, unit="km",
        milestones=[{"label": "First run", "date": "2026-12-08", "done": True}],
    )

    assert created["owner"] == member_id(thomas)
    assert created["shared"] is False
    assert created["visibility"] == "visible"
    assert created["period"] == "week"
    assert created["targetDate"] == "2026-12-13"
    assert created["milestones"] == [{"label": "First run", "date": "2026-12-08", "done": True}]
    assert [g["id"] for g in thomas.get(GOALS).json()] == [created["id"]]

    edited = thomas.patch(f"{GOALS}/{created['id']}", json={"current": 5, "visibility": "private"})
    assert edited.status_code == 200
    assert edited.json()["current"] == 5
    assert edited.json()["visibility"] == "private"
    assert edited.json()["title"] == "Run 5 km"

    assert thomas.delete(f"{GOALS}/{created['id']}").status_code == 204
    assert thomas.get(GOALS).json() == []
    assert thomas.delete(f"{GOALS}/{created['id']}").status_code == 404


def test_goals_take_a_date_week_or_month(thomas):
    for period in ["date", "week", "month"]:
        assert add_goal(thomas, period=period)["period"] == period


def test_goals_are_validated(thomas):
    for body in [{"period": "month"},
                 {"title": "x", "period": "year"},
                 {"title": "x", "period": "month", "visibility": "public"},
                 {"title": "x", "period": "month", "targetDate": "soon"},
                 {"title": "x", "period": "month", "milestones": [{"label": "no done flag"}]}]:
        response = thomas.post(GOALS, json=body)
        assert response.status_code == 400, body
        assert response.json()["type"] == "/problems/validation"


# ── The other partner ────────────────────────────────────────────────────────

def test_your_goals_never_land_in_the_partners_own_list(thomas, helena):
    add_goal(thomas, title="Lose 5 kg", visibility="visible")
    add_goal(thomas, title="Write vows", visibility="private")

    assert helena.get(GOALS).json() == []


def test_the_partner_cannot_edit_or_delete_your_goals(thomas, helena):
    goal = add_goal(thomas, title="Lose 5 kg", current=1, target=5)

    assert helena.patch(f"{GOALS}/{goal['id']}", json={"current": 5}).status_code == 404
    assert helena.patch(f"{GOALS}/{goal['id']}", json={"shared": True}).status_code == 404
    assert helena.delete(f"{GOALS}/{goal['id']}").status_code == 404
    assert thomas.get(GOALS).json() == [goal]


def test_shared_couple_goals_are_full_for_both_partners(thomas, helena):
    goal = add_goal(thomas, title="Save for the honeymoon", shared=True, current=1, target=3, unit="lakh")

    assert goal["owner"] is None
    assert helena.get(GOALS).json() == [goal]
    edited = helena.patch(f"{GOALS}/{goal['id']}", json={"current": 2})
    assert edited.status_code == 200
    assert thomas.get(GOALS).json()[0]["current"] == 2


def test_goals_stay_inside_their_workspace(api, google, thomas):
    other = api()
    sign_in(other, google, "other@example.com", "Other Couple")
    theirs = add_goal(other, title="Theirs", shared=True)

    assert thomas.get(GOALS).json() == []
    assert thomas.patch(f"{GOALS}/{theirs['id']}", json={"current": 1}).status_code == 404
    assert thomas.delete(f"{GOALS}/{theirs['id']}").status_code == 404


# ── Partner status ───────────────────────────────────────────────────────────

def test_partner_status_counts_visible_and_private_goals_as_numbers(thomas, helena):
    add_goal(helena, title="Walk 30 days", current=30, target=30, unit="days")          # done, 1.0
    add_goal(helena, title="Read 4 books", current=1, target=4, unit="books")           # 0.25
    add_goal(helena, title="Plan the menu", milestones=[{"label": "Taste test", "done": True},
                                                        {"label": "Final call", "done": False}])  # 0.5
    add_goal(helena, title="Secret gift", current=0, target=1, visibility="private")    # counted, 0
    add_goal(helena, title="Couple budget", current=1, target=1, shared=True)           # not counted

    response = thomas.get(STATUS)

    assert response.status_code == 200
    assert response.json() == {
        "memberId": member_id(helena),
        "goals": {"done": 1, "total": 4, "progress": 0.44},
        "challenge": None,
        "habits": None,
        "grooming": None,
    }


def test_partner_status_never_carries_goal_text(thomas, helena):
    add_goal(helena, title="Lose five kilos", unit="kilograms",
             milestones=[{"label": "Join the gym", "done": True}])
    add_goal(helena, title="Hidden wish", visibility="private")

    body = thomas.get(STATUS).text

    for secret in ["Lose five kilos", "kilograms", "Join the gym", "Hidden wish"]:
        assert secret not in body


def test_goal_done_and_progress_rules(thomas, helena):
    add_goal(helena, title="m", milestones=[{"label": "a", "done": True}])  # done by milestones, 1.0
    add_goal(helena, title="n")                                              # nothing to measure, 0
    add_goal(helena, title="o", current=7, target=5)                         # past target caps at 1.0

    assert thomas.get(STATUS).json()["goals"] == {"done": 2, "total": 3, "progress": 0.67}


def test_partner_status_goals_are_null_without_goals_of_their_own(thomas, helena):
    assert thomas.get(STATUS).json()["goals"] is None

    add_goal(helena, title="Ours", shared=True)

    assert thomas.get(STATUS).json()["goals"] is None


def test_partner_status_is_404_without_a_second_partner(thomas):
    response = thomas.get(STATUS)

    assert response.status_code == 404
    assert response.json()["type"] == "/problems/no-partner"


def test_partner_status_works_both_ways(thomas, helena):
    add_goal(thomas, title="t", current=1, target=1)

    status = helena.get(STATUS).json()

    assert status["memberId"] == member_id(thomas)
    assert status["goals"] == {"done": 1, "total": 1, "progress": 1.0}


# ── Coordinators and helpers ─────────────────────────────────────────────────

def test_coordinators_and_helpers_get_nothing_of_my_space(thomas, helena, amma, jerin):
    goal = add_goal(thomas, title="Lose 5 kg")
    for browser in (amma, jerin):
        assert browser.get(GOALS).status_code == 403
        assert browser.post(GOALS, json={"title": "x", "period": "month"}).status_code == 403
        assert browser.patch(f"{GOALS}/{goal['id']}", json={"current": 1}).status_code == 403
        assert browser.delete(f"{GOALS}/{goal['id']}").status_code == 403
        assert browser.get(STATUS).status_code == 403
        assert "Lose 5 kg" not in browser.get(STATUS).text


def test_removing_a_former_partner_takes_their_goals_but_keeps_shared_ones(thomas, helena):
    add_goal(helena, title="Hers")
    shared = add_goal(helena, title="Ours", shared=True)
    helena_id = member_id(helena)

    assert thomas.patch(f"/api/v1/members/{helena_id}", json={"role": "coordinator"}).status_code == 200
    assert thomas.delete(f"/api/v1/members/{helena_id}").status_code == 204

    assert thomas.get(GOALS).json() == [shared]
    assert thomas.get(STATUS).status_code == 404


def test_unsharing_a_couple_goal_makes_it_the_callers_own(thomas, helena):
    goal = add_goal(thomas, title="Ours", shared=True)

    unshared = helena.patch(f"{GOALS}/{goal['id']}", json={"shared": False})

    assert unshared.status_code == 200
    assert unshared.json()["owner"] == member_id(helena)
    assert thomas.get(GOALS).json() == []
    assert [g["id"] for g in helena.get(GOALS).json()] == [goal["id"]]


def test_unsharing_works_after_the_creator_is_removed(thomas, helena):
    goal = add_goal(helena, title="Ours", shared=True)
    helena_id = member_id(helena)
    thomas.patch(f"/api/v1/members/{helena_id}", json={"role": "coordinator"})
    thomas.delete(f"/api/v1/members/{helena_id}")

    response = thomas.patch(f"{GOALS}/{goal['id']}", json={"shared": False})

    assert response.status_code == 200
    assert response.json()["owner"] == member_id(thomas)


def test_a_set_target_decides_done_even_at_zero(thomas, helena):
    add_goal(helena, title="z", current=0, target=0)                     # done, 1.0
    add_goal(helena, title="t", current=1, target=4,
             milestones=[{"label": "a", "done": True}])                  # target decides: 0.25

    assert thomas.get(STATUS).json()["goals"] == {"done": 1, "total": 2, "progress": 0.62}
