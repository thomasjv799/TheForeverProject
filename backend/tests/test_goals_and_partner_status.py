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
def joel(api, google):
    browser = api()
    sign_in(browser, google, "joel@example.com", "Joel Maruthodi")
    return browser


@pytest.fixture
def tara(api, google, joel):
    return join(api, google, joel, "tara@example.com", "Tara Illickal", "partner")


@pytest.fixture
def susan(api, google, joel):
    return join(api, google, joel, "susan@example.com", "Mary Karott", "coordinator", scope={"sides": ["bride"]})


@pytest.fixture
def nevin(api, google, joel):
    return join(api, google, joel, "nevin@example.com", "Nevin", "helper")


def add_goal(browser, **fields):
    body = {"title": "A goal", "period": "month", **fields}
    response = browser.post(GOALS, json=body)
    assert response.status_code == 201, response.text
    return response.json()


def member_id(browser):
    return browser.get("/api/v1/me").json()["member"]["id"]


# ── The owner ────────────────────────────────────────────────────────────────

def test_the_owner_creates_lists_edits_and_deletes_goals(joel):
    created = add_goal(
        joel, title="Run 5 km", period="week", startDate="2026-12-07", targetDate="2026-12-13",
        current=2, target=5, unit="km",
        milestones=[{"label": "First run", "date": "2026-12-08", "done": True}],
    )

    assert created["owner"] == member_id(joel)
    assert created["shared"] is False
    assert created["visibility"] == "visible"
    assert created["period"] == "week"
    assert created["targetDate"] == "2026-12-13"
    assert created["milestones"] == [{"label": "First run", "date": "2026-12-08", "done": True}]
    assert [g["id"] for g in joel.get(GOALS).json()] == [created["id"]]

    edited = joel.patch(f"{GOALS}/{created['id']}", json={"current": 5, "visibility": "private"})
    assert edited.status_code == 200
    assert edited.json()["current"] == 5
    assert edited.json()["visibility"] == "private"
    assert edited.json()["title"] == "Run 5 km"

    assert joel.delete(f"{GOALS}/{created['id']}").status_code == 204
    assert joel.get(GOALS).json() == []
    assert joel.delete(f"{GOALS}/{created['id']}").status_code == 404


def test_goals_take_a_date_week_or_month(joel):
    for period in ["date", "week", "month"]:
        assert add_goal(joel, period=period)["period"] == period


def test_goals_are_validated(joel):
    for body in [{"period": "month"},
                 {"title": "x", "period": "year"},
                 {"title": "x", "period": "month", "visibility": "public"},
                 {"title": "x", "period": "month", "targetDate": "soon"},
                 {"title": "x", "period": "month", "milestones": [{"label": "no done flag"}]}]:
        response = joel.post(GOALS, json=body)
        assert response.status_code == 400, body
        assert response.json()["type"] == "/problems/validation"


# ── The other partner ────────────────────────────────────────────────────────

def test_your_goals_never_land_in_the_partners_own_list(joel, tara):
    add_goal(joel, title="Lose 5 kg", visibility="visible")
    add_goal(joel, title="Write vows", visibility="private")

    assert tara.get(GOALS).json() == []


def test_the_partner_cannot_edit_or_delete_your_goals(joel, tara):
    goal = add_goal(joel, title="Lose 5 kg", current=1, target=5)

    assert tara.patch(f"{GOALS}/{goal['id']}", json={"current": 5}).status_code == 404
    assert tara.patch(f"{GOALS}/{goal['id']}", json={"shared": True}).status_code == 404
    assert tara.delete(f"{GOALS}/{goal['id']}").status_code == 404
    assert joel.get(GOALS).json() == [goal]


def test_shared_couple_goals_are_full_for_both_partners(joel, tara):
    goal = add_goal(joel, title="Save for the honeymoon", shared=True, current=1, target=3, unit="lakh")

    assert goal["owner"] is None
    assert tara.get(GOALS).json() == [goal]
    edited = tara.patch(f"{GOALS}/{goal['id']}", json={"current": 2})
    assert edited.status_code == 200
    assert joel.get(GOALS).json()[0]["current"] == 2


def test_goals_stay_inside_their_workspace(api, google, joel):
    other = api()
    sign_in(other, google, "other@example.com", "Other Couple")
    theirs = add_goal(other, title="Theirs", shared=True)

    assert joel.get(GOALS).json() == []
    assert joel.patch(f"{GOALS}/{theirs['id']}", json={"current": 1}).status_code == 404
    assert joel.delete(f"{GOALS}/{theirs['id']}").status_code == 404


# ── Partner status ───────────────────────────────────────────────────────────

def test_partner_status_counts_visible_and_private_goals_as_numbers(joel, tara):
    add_goal(tara, title="Walk 30 days", current=30, target=30, unit="days")          # done, 1.0
    add_goal(tara, title="Read 4 books", current=1, target=4, unit="books")           # 0.25
    add_goal(tara, title="Plan the menu", milestones=[{"label": "Taste test", "done": True},
                                                        {"label": "Final call", "done": False}])  # 0.5
    add_goal(tara, title="Secret gift", current=0, target=1, visibility="private")    # counted, 0
    add_goal(tara, title="Couple budget", current=1, target=1, shared=True)           # not counted

    response = joel.get(STATUS)

    assert response.status_code == 200
    assert response.json() == {
        "memberId": member_id(tara),
        "goals": {"done": 1, "total": 4, "progress": 0.44},
        "challenge": None,
        "habits": None,
        "grooming": None,
    }


def test_partner_status_never_carries_goal_text(joel, tara):
    add_goal(tara, title="Lose five kilos", unit="kilograms",
             milestones=[{"label": "Join the gym", "done": True}])
    add_goal(tara, title="Hidden wish", visibility="private")

    body = joel.get(STATUS).text

    for secret in ["Lose five kilos", "kilograms", "Join the gym", "Hidden wish"]:
        assert secret not in body


def test_goal_done_and_progress_rules(joel, tara):
    add_goal(tara, title="m", milestones=[{"label": "a", "done": True}])  # done by milestones, 1.0
    add_goal(tara, title="n")                                              # nothing to measure, 0
    add_goal(tara, title="o", startValue=0, current=7, target=5)           # past target caps at 1.0

    assert joel.get(STATUS).json()["goals"] == {"done": 2, "total": 3, "progress": 0.67}


def test_partner_status_goals_are_null_without_goals_of_their_own(joel, tara):
    assert joel.get(STATUS).json()["goals"] is None

    add_goal(tara, title="Ours", shared=True)

    assert joel.get(STATUS).json()["goals"] is None


def test_partner_status_is_404_without_a_second_partner(joel):
    response = joel.get(STATUS)

    assert response.status_code == 404
    assert response.json()["type"] == "/problems/no-partner"


def test_partner_status_works_both_ways(joel, tara):
    add_goal(joel, title="t", current=1, target=1)

    status = tara.get(STATUS).json()

    assert status["memberId"] == member_id(joel)
    assert status["goals"] == {"done": 1, "total": 1, "progress": 1.0}


# ── Where a goal started (#52) ───────────────────────────────────────────────

def test_a_goal_with_a_target_starts_at_its_current_value_and_keeps_it(joel):
    goal = add_goal(joel, title="Weight", unit="kg", current=80, target=75)
    assert goal["startValue"] == 80

    url = f"{GOALS}/{goal['id']}"
    assert joel.patch(url, json={"current": 78}).json()["startValue"] == 80
    assert joel.patch(url, json={"current": 77, "target": 74}).json()["startValue"] == 80
    assert joel.patch(url, json={"startValue": 82}).json()["startValue"] == 82
    assert joel.patch(url, json={"startValue": None, "target": 74}).json()["startValue"] is None
    assert add_goal(joel, unit="kg", current=78, target=75, startValue=81)["startValue"] == 81


def test_a_goal_starts_when_it_first_gets_a_target(joel):
    for change in ({"target": 5}, {"target": 5, "startValue": None}, {"target": 5, "current": 3}):
        goal = add_goal(joel, current=2)
        assert goal["startValue"] is None
        edited = joel.patch(f"{GOALS}/{goal['id']}", json=change).json()
        assert edited["startValue"] == edited["current"] == change.get("current", 2)


def test_a_goal_picked_in_onboarding_becomes_a_weight_goal_at_zero(joel, tara):
    goal = add_goal(tara, title="Fitness", current=0, target=None)
    edited = tara.patch(f"{GOALS}/{goal['id']}", json={"current": 80, "target": 75, "unit": "kg", "startValue": None}).json()
    assert edited["startValue"] == 80
    assert joel.get(STATUS).json()["goals"] == {"done": 0, "total": 1, "progress": 0.0}


@pytest.mark.parametrize("start, target, current, done, progress", [
    (80, 75, 80, 0, 0.0), (80, 75, 78, 0, 0.4), (80, 75, 75, 1, 1.0), (80, 75, 74, 1, 1.0), (80, 75, 82, 0, 0.0),
    (75, 75, 76, 0, 0.0), (50, 55, 50, 0, 0.0), (50, 55, 52, 0, 0.4), (50, 55, 56, 1, 1.0),
])
def test_a_weight_goal_moves_from_its_start_in_either_direction(joel, tara, start, target, current, done, progress):
    goal = add_goal(tara, unit="kg", current=start, target=target)
    tara.patch(f"{GOALS}/{goal['id']}", json={"current": current})

    assert joel.get(STATUS).json()["goals"] == {"done": done, "total": 1, "progress": progress}


def test_a_weight_goal_without_a_start_claims_no_progress(joel, tara):
    old = add_goal(tara, unit="kg", current=80, target=75)  # as one made before starts were kept
    tara.patch(f"{GOALS}/{old['id']}", json={"startValue": None})
    assert joel.get(STATUS).json()["goals"] == {"done": 0, "total": 1, "progress": 0.0}

    add_goal(tara, current=1, target=2)

    assert joel.get(STATUS).json()["goals"] == {"done": 0, "total": 2, "progress": 0.5}


def test_a_private_goals_numbers_never_reach_the_partner(joel, tara, susan):
    goal = add_goal(tara, title="Secret", unit="kg", current=91.37, target=83.53, visibility="private")
    tara.patch(f"{GOALS}/{goal['id']}", json={"current": 88.71})

    for path in (STATUS, "/api/v1/partner/goals", GOALS):
        body = joel.get(path)
        assert body.status_code == 200
        for secret in ("91.37", "88.71", "83.53", "startValue"):
            assert secret not in body.text, (path, secret)
        assert susan.get(path).status_code == 403


# ── Coordinators and helpers ─────────────────────────────────────────────────

def test_coordinators_and_helpers_get_nothing_of_my_space(joel, tara, susan, nevin):
    goal = add_goal(joel, title="Lose 5 kg")
    for browser in (susan, nevin):
        assert browser.get(GOALS).status_code == 403
        assert browser.post(GOALS, json={"title": "x", "period": "month"}).status_code == 403
        assert browser.patch(f"{GOALS}/{goal['id']}", json={"current": 1}).status_code == 403
        assert browser.delete(f"{GOALS}/{goal['id']}").status_code == 403
        assert browser.get(STATUS).status_code == 403
        assert "Lose 5 kg" not in browser.get(STATUS).text


def test_removing_a_former_partner_takes_their_goals_but_keeps_shared_ones(joel, tara):
    add_goal(tara, title="Hers")
    shared = add_goal(tara, title="Ours", shared=True)
    tara_id = member_id(tara)

    assert joel.patch(f"/api/v1/members/{tara_id}", json={"role": "coordinator"}).status_code == 200
    assert joel.delete(f"/api/v1/members/{tara_id}").status_code == 204

    assert joel.get(GOALS).json() == [shared]
    assert joel.get(STATUS).status_code == 404


def test_unsharing_a_couple_goal_makes_it_the_callers_own(joel, tara):
    goal = add_goal(joel, title="Ours", shared=True)

    unshared = tara.patch(f"{GOALS}/{goal['id']}", json={"shared": False})

    assert unshared.status_code == 200
    assert unshared.json()["owner"] == member_id(tara)
    assert joel.get(GOALS).json() == []
    assert [g["id"] for g in tara.get(GOALS).json()] == [goal["id"]]


def test_unsharing_works_after_the_creator_is_removed(joel, tara):
    goal = add_goal(tara, title="Ours", shared=True)
    tara_id = member_id(tara)
    joel.patch(f"/api/v1/members/{tara_id}", json={"role": "coordinator"})
    joel.delete(f"/api/v1/members/{tara_id}")

    response = joel.patch(f"{GOALS}/{goal['id']}", json={"shared": False})

    assert response.status_code == 200
    assert response.json()["owner"] == member_id(joel)


def test_a_set_target_decides_done_even_at_zero(joel, tara):
    add_goal(tara, title="z", current=0, target=0)                     # done, 1.0
    add_goal(tara, title="t", current=1, target=4,
             milestones=[{"label": "a", "done": True}])                  # target decides: 0.25

    assert joel.get(STATUS).json()["goals"] == {"done": 1, "total": 2, "progress": 0.62}
