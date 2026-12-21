"""Tasks in Our space (#8): CRUD, subtasks, comments, done/reopen, filters,
and who may see and change what (docs/access.md, the Tasks row)."""

import pytest

from conftest import sign_in

TASKS = "/api/v1/tasks"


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
def fn(thomas):
    """Two functions' ids, by short name."""
    made = {}
    for name in ("wedding", "reception"):
        response = thomas.post("/api/v1/functions", json={"name": name.title(), "date": "2027-01-30"})
        assert response.status_code == 201, response.text
        made[name] = response.json()["id"]
    return made


@pytest.fixture
def amma(api, google, thomas, fn):
    return join(api, google, thomas, "amma@example.com", "Mary Joseph", "coordinator",
                scope={"sides": ["bride"], "functionIds": [fn["wedding"]]})


@pytest.fixture
def jerin(api, google, thomas):
    return join(api, google, thomas, "jerin@example.com", "Jerin", "helper")


def member_id(browser):
    return browser.get("/api/v1/me").json()["member"]["id"]


def mark_the_wedding(browser, date, time):
    """A function on this date, marked as The wedding (#33)."""
    made = browser.post("/api/v1/functions", json={"name": "Wedding", "date": date, "time": time})
    assert made.status_code == 201, made.text
    assert browser.patch("/api/v1/workspace", json={"weddingFunctionId": made.json()["id"]}).status_code == 200
    return made.json()


def add_task(browser, **fields):
    response = browser.post(TASKS, json={"title": "A task", **fields})
    assert response.status_code == 201, response.text
    return response.json()


def ids(response):
    assert response.status_code == 200, response.text
    return [t["id"] for t in response.json()]


# ── A partner ────────────────────────────────────────────────────────────────

def test_a_partner_creates_reads_lists_edits_and_deletes_a_task(thomas, fn):
    me = member_id(thomas)
    created = add_task(
        thomas, title="Book the parish choir", description="Ask Fr. Jose", owners=[me],
        functionId=fn["wedding"], due="2026-12-10", priority="high", module="Vendors",
    )

    assert created["title"] == "Book the parish choir"
    assert created["description"] == "Ask Fr. Jose"
    assert created["owners"] == [me]
    assert created["functionId"] == fn["wedding"]
    assert created["due"] == "2026-12-10"
    assert created["status"] == "todo"
    assert created["priority"] == "high"
    assert created["module"] == "Vendors"
    assert created["visibility"] == "shared"
    assert created["createdBy"] == me
    assert created["completedAt"] is None
    assert created["subtasks"] == [] and created["comments"] == []

    assert thomas.get(f"{TASKS}/{created['id']}").json() == created
    assert ids(thomas.get(TASKS)) == [created["id"]]

    edited = thomas.patch(f"{TASKS}/{created['id']}", json={"title": "Book the choir and organist", "due": None})
    assert edited.status_code == 200, edited.text
    assert edited.json()["title"] == "Book the choir and organist"
    assert edited.json()["due"] is None
    assert edited.json()["priority"] == "high"

    assert thomas.delete(f"{TASKS}/{created['id']}").status_code == 204
    assert thomas.get(f"{TASKS}/{created['id']}").status_code == 404
    assert thomas.get(TASKS).json() == []


def test_ticking_done_records_when_and_reopening_clears_it(thomas):
    task = add_task(thomas)

    done = thomas.patch(f"{TASKS}/{task['id']}", json={"status": "done"}).json()
    assert done["status"] == "done"
    assert done["completedAt"] is not None and done["completedAt"].endswith("+05:30")

    again = thomas.patch(f"{TASKS}/{task['id']}", json={"status": "done", "title": "Renamed"}).json()
    assert again["completedAt"] == done["completedAt"]

    reopened = thomas.patch(f"{TASKS}/{task['id']}", json={"status": "doing"}).json()
    assert reopened["status"] == "doing"
    assert reopened["completedAt"] is None


@pytest.mark.parametrize("due, expected", [
    ("2027-01-30", "Wedding week"),   # the day itself
    ("2027-02-02", "Wedding week"),   # after the wedding
    ("2027-01-23", "Wedding week"),   # 7 days before
    ("2027-01-22", "Final month"),    # 8
    ("2026-12-31", "Final month"),    # 30
    ("2026-12-30", "1-3 months"),     # 31
    ("2026-10-31", "1-3 months"),     # 91
    ("2026-10-30", "3-6 months"),     # 92
    ("2026-08-01", "3-6 months"),     # 182
    ("2026-07-31", "6+ months"),      # 183
    (None, "6+ months"),
])
def test_the_bucket_counts_days_from_due_to_the_wedding(thomas, due, expected):
    # 00:30 in Kerala is still the 29th in UTC: the wedding date is Kerala's.
    mark_the_wedding(thomas, "2027-01-30", "00:30")
    assert add_task(thomas, due=due)["bucket"] == expected


def test_without_a_wedding_date_every_task_is_six_months_out(thomas):
    assert add_task(thomas, due="2027-01-29")["bucket"] == "6+ months"


def test_a_set_bucket_wins_over_the_computed_one(thomas):
    mark_the_wedding(thomas, "2027-01-30", "11:00")
    task = add_task(thomas, due="2027-01-29", bucket="Final month")
    assert task["bucket"] == "Final month"


def test_tasks_are_validated(thomas):
    assert thomas.post(TASKS, json={}).status_code == 400
    assert thomas.post(TASKS, json={"title": ""}).status_code == 400
    assert thomas.post(TASKS, json={"title": "x", "status": "blocked"}).status_code == 400
    assert thomas.post(TASKS, json={"title": "x", "owners": ["not-a-member"]}).status_code == 400
    task = add_task(thomas)
    assert thomas.patch(f"{TASKS}/{task['id']}", json={"title": None}).status_code == 400
    assert thomas.patch(f"{TASKS}/{task['id']}", json={"owners": ["not-a-member"]}).status_code == 400
    assert thomas.get(f"{TASKS}/{task['id']}").json() == task


# ── Subtasks and comments ────────────────────────────────────────────────────

def test_subtasks_are_added_ticked_renamed_and_deleted_in_order(thomas):
    task = add_task(thomas)
    url = f"{TASKS}/{task['id']}/subtasks"

    first = thomas.post(url, json={"title": "Shortlist starters"})
    assert first.status_code == 201, first.text
    assert first.json()["title"] == "Shortlist starters" and first.json()["done"] is False
    second = thomas.post(url, json={"title": "Choose dessert", "done": True}).json()

    ticked = thomas.patch(f"{url}/{first.json()['id']}", json={"done": True, "title": "Shortlist 3 starters"})
    assert ticked.status_code == 200
    assert ticked.json() == {"id": first.json()["id"], "title": "Shortlist 3 starters", "done": True}

    assert thomas.get(f"{TASKS}/{task['id']}").json()["subtasks"] == [ticked.json(), second]
    assert thomas.delete(f"{url}/{second['id']}").status_code == 204
    assert thomas.get(f"{TASKS}/{task['id']}").json()["subtasks"] == [ticked.json()]
    assert thomas.delete(f"{url}/{second['id']}").status_code == 404
    assert thomas.post(url, json={}).status_code == 400


def test_a_subtask_is_reached_only_through_its_own_task(thomas):
    one, other = add_task(thomas), add_task(thomas)
    sub = thomas.post(f"{TASKS}/{one['id']}/subtasks", json={"title": "x"}).json()
    assert thomas.patch(f"{TASKS}/{other['id']}/subtasks/{sub['id']}", json={"done": True}).status_code == 404
    assert thomas.delete(f"{TASKS}/{other['id']}/subtasks/{sub['id']}").status_code == 404


def test_comments_carry_their_author_time_and_mentions(thomas, helena):
    task = add_task(thomas)
    url = f"{TASKS}/{task['id']}/comments"

    said = thomas.post(url, json={"text": "@Helena can we keep the palada payasam?"})
    assert said.status_code == 201, said.text
    comment = said.json()
    assert comment["by"] == member_id(thomas)
    assert comment["text"] == "@Helena can we keep the palada payasam?"
    assert comment["mentions"] == [member_id(helena)]
    assert comment["at"].endswith("+05:30")

    reply = helena.post(url, json={"text": "Yes"}).json()
    assert reply["mentions"] == []
    assert thomas.get(f"{TASKS}/{task['id']}").json()["comments"] == [comment, reply]
    assert thomas.post(url, json={"text": ""}).status_code == 400


def test_only_the_author_deletes_a_comment(thomas, helena):
    task = add_task(thomas)
    url = f"{TASKS}/{task['id']}/comments"
    hers = helena.post(url, json={"text": "Mine"}).json()

    assert thomas.delete(f"{url}/{hers['id']}").status_code == 403
    assert helena.delete(f"{url}/{hers['id']}").status_code == 204
    assert thomas.get(f"{TASKS}/{task['id']}").json()["comments"] == []
    assert helena.delete(f"{url}/{hers['id']}").status_code == 404


def test_a_comment_is_reached_only_through_its_own_task(thomas):
    one, other = add_task(thomas), add_task(thomas)
    said = thomas.post(f"{TASKS}/{one['id']}/comments", json={"text": "x"}).json()
    assert thomas.delete(f"{TASKS}/{other['id']}/comments/{said['id']}").status_code == 404


# ── Helpers: only tasks assigned to them ─────────────────────────────────────

def test_helpers_see_only_tasks_assigned_to_them(thomas, jerin):
    theirs = add_task(thomas, title="Brief the ushers", owners=[member_id(jerin)])
    other = add_task(thomas, title="Pay the choir", owners=[member_id(thomas)])

    assert ids(jerin.get(TASKS)) == [theirs["id"]]
    assert jerin.get(f"{TASKS}/{theirs['id']}").status_code == 200
    assert jerin.get(f"{TASKS}/{other['id']}").status_code == 404


def test_helpers_get_404_on_every_route_for_a_task_not_theirs(thomas, jerin):
    other = add_task(thomas, owners=[member_id(thomas)])
    url = f"{TASKS}/{other['id']}"
    sub = thomas.post(f"{url}/subtasks", json={"title": "x"}).json()
    said = thomas.post(f"{url}/comments", json={"text": "x"}).json()

    assert jerin.patch(url, json={"status": "done"}).status_code == 404
    assert jerin.delete(url).status_code == 404
    assert jerin.patch(f"{url}/subtasks/{sub['id']}", json={"done": True}).status_code == 404
    assert jerin.post(f"{url}/comments", json={"text": "hi"}).status_code == 404
    assert jerin.delete(f"{url}/comments/{said['id']}").status_code == 404
    assert thomas.get(url).json()["status"] == "todo"


def test_helpers_tick_their_tasks_and_subtasks_and_comment(thomas, jerin):
    task = add_task(thomas, owners=[member_id(jerin)])
    url = f"{TASKS}/{task['id']}"
    sub = thomas.post(f"{url}/subtasks", json={"title": "Print the seating chart"}).json()

    assert jerin.patch(url, json={"status": "done"}).json()["status"] == "done"
    assert jerin.patch(f"{url}/subtasks/{sub['id']}", json={"done": True}).json()["done"] is True
    assert jerin.post(f"{url}/comments", json={"text": "Done"}).status_code == 201


def test_helpers_change_nothing_else(thomas, jerin):
    task = add_task(thomas, owners=[member_id(jerin)])
    url = f"{TASKS}/{task['id']}"
    sub = thomas.post(f"{url}/subtasks", json={"title": "x"}).json()

    assert jerin.post(TASKS, json={"title": "Mine", "owners": [member_id(jerin)]}).status_code == 403
    assert jerin.patch(url, json={"title": "Renamed"}).status_code == 403
    assert jerin.patch(url, json={"status": "done", "due": "2027-01-01"}).status_code == 403
    assert jerin.patch(url, json={"owners": []}).status_code == 403
    assert jerin.delete(url).status_code == 403
    assert jerin.post(f"{url}/subtasks", json={"title": "y"}).status_code == 403
    assert jerin.patch(f"{url}/subtasks/{sub['id']}", json={"title": "z"}).status_code == 403
    assert jerin.delete(f"{url}/subtasks/{sub['id']}").status_code == 403
    after = thomas.get(url).json()
    assert after["title"] == "A task" and after["status"] == "todo" and after["owners"] == [member_id(jerin)]
    assert after["subtasks"] == [sub]


# ── Coordinators: functions in scope, or owned by them ───────────────────────

def test_coordinators_see_tasks_in_their_functions_or_owned_by_them(thomas, amma, fn):
    in_scope = add_task(thomas, title="Wedding flowers", functionId=fn["wedding"])
    theirs = add_task(thomas, title="Call the caterer", functionId=fn["reception"], owners=[member_id(amma)])
    neither = add_task(thomas, title="Reception DJ", functionId=fn["reception"])
    unlinked = add_task(thomas, title="Honeymoon")

    assert sorted(ids(amma.get(TASKS))) == sorted([in_scope["id"], theirs["id"]])
    assert amma.get(f"{TASKS}/{neither['id']}").status_code == 404
    assert amma.get(f"{TASKS}/{unlinked['id']}").status_code == 404
    assert amma.patch(f"{TASKS}/{neither['id']}", json={"title": "x"}).status_code == 404


def test_coordinators_create_and_edit_inside_their_scope(thomas, amma, fn):
    made = amma.post(TASKS, json={"title": "Bride's side list", "functionId": fn["wedding"]})
    assert made.status_code == 201, made.text
    owned = add_task(amma, title="Saree", owners=[member_id(amma)])
    url = f"{TASKS}/{made.json()['id']}"

    assert amma.patch(url, json={"priority": "high", "owners": [member_id(thomas)]}).status_code == 200
    assert amma.post(f"{url}/subtasks", json={"title": "Phone aunts"}).status_code == 201
    assert amma.delete(f"{TASKS}/{owned['id']}").status_code == 204


def test_coordinators_cannot_put_a_task_outside_their_scope(thomas, amma, fn):
    assert amma.post(TASKS, json={"title": "Reception DJ", "functionId": fn["reception"]}).status_code == 403
    assert amma.post(TASKS, json={"title": "Nothing linked"}).status_code == 403
    assert thomas.get(TASKS).json() == []

    task = add_task(amma, functionId=fn["wedding"])
    url = f"{TASKS}/{task['id']}"
    assert amma.patch(url, json={"functionId": fn["reception"]}).status_code == 403
    assert amma.patch(url, json={"functionId": None}).status_code == 403
    assert amma.get(url).json()["functionId"] == fn["wedding"]


# ── Private tasks: their creator's alone ─────────────────────────────────────

def test_the_other_partner_never_sees_a_private_task(thomas, helena):
    secret = add_task(thomas, title="Surprise for Helena", visibility="private", owners=[member_id(thomas)])
    url = f"{TASKS}/{secret['id']}"

    assert ids(thomas.get(TASKS)) == [secret["id"]]
    assert helena.get(TASKS).json() == []
    assert helena.get(url).status_code == 404
    assert helena.patch(url, json={"status": "done"}).status_code == 404
    assert helena.delete(url).status_code == 404
    assert helena.post(f"{url}/comments", json={"text": "?"}).status_code == 404
    assert helena.post(f"{url}/subtasks", json={"title": "?"}).status_code == 404
    assert thomas.get(url).json()["status"] == "todo"


def test_a_private_task_has_no_owner_but_its_creator(thomas, helena):
    her = member_id(helena)
    assert thomas.post(TASKS, json={"title": "x", "visibility": "private", "owners": [her]}).status_code == 400

    shared = add_task(thomas, owners=[her])
    assert thomas.patch(f"{TASKS}/{shared['id']}", json={"visibility": "private"}).status_code == 400
    mine = add_task(thomas, visibility="private")
    assert thomas.patch(f"{TASKS}/{mine['id']}", json={"owners": [her]}).status_code == 400
    assert helena.get(TASKS).json() == [thomas.get(f"{TASKS}/{shared['id']}").json()]


def test_making_a_task_shared_shows_it_to_everyone(thomas, helena):
    task = add_task(thomas, visibility="private")
    assert thomas.patch(f"{TASKS}/{task['id']}", json={"visibility": "shared"}).status_code == 200
    assert ids(helena.get(TASKS)) == [task["id"]]


# ── Removing a member ────────────────────────────────────────────────────────

def test_removing_a_member_keeps_their_shared_work_and_drops_their_private_tasks(thomas, amma, fn):
    them = member_id(amma)
    created = add_task(amma, title="Bride's side list", functionId=fn["wedding"], owners=[them, member_id(thomas)])
    amma.post(f"{TASKS}/{created['id']}/comments", json={"text": "Started"})
    add_task(amma, title="Private", visibility="private", owners=[them])

    assert thomas.delete(f"/api/v1/members/{them}").status_code == 204

    [kept] = thomas.get(TASKS).json()
    assert kept["id"] == created["id"]
    assert kept["createdBy"] == them
    assert kept["owners"] == [member_id(thomas)]
    assert [(c["by"], c["text"]) for c in kept["comments"]] == [(them, "Started")]


# ── Filters ──────────────────────────────────────────────────────────────────

def days_from_today(n):
    from datetime import timedelta

    from forever_api.tasks import today

    return (today() + timedelta(days=n)).isoformat()


def test_smart_lists(thomas, helena):
    me, her = member_id(thomas), member_id(helena)
    mark_the_wedding(thomas, days_from_today(5), "11:00")
    due_today = add_task(thomas, title="Today", due=days_from_today(0), owners=[me])
    late = add_task(thomas, title="Late", due=days_from_today(-1), owners=[her])
    late_done = add_task(thomas, title="Late but done", due=days_from_today(-2), status="done", owners=[her])
    far = add_task(thomas, title="Far", due=days_from_today(-60), owners=[me, her])

    def smart(name):
        return sorted(ids(thomas.get(TASKS, params={"list": name})))

    assert smart("today") == [due_today["id"]]
    assert smart("overdue") == sorted([late["id"], far["id"]])
    assert smart("mine") == sorted([due_today["id"], far["id"]])
    assert smart("partner") == sorted([late["id"], late_done["id"], far["id"]])
    assert smart("week") == sorted([due_today["id"], late["id"], late_done["id"]])
    assert thomas.get(TASKS, params={"list": "someday"}).status_code == 400


def test_lists_come_by_due_date_with_undated_last(thomas):
    undated = add_task(thomas, title="Undated")
    later = add_task(thomas, title="Later", due="2027-01-20")
    sooner = add_task(thomas, title="Sooner", due="2026-12-20")
    assert ids(thomas.get(TASKS)) == [sooner["id"], later["id"], undated["id"]]


def test_filters_by_function_status_and_owner(thomas, helena, fn):
    her = member_id(helena)
    wedding = add_task(thomas, functionId=fn["wedding"], status="doing")
    reception = add_task(thomas, functionId=fn["reception"], owners=[her])

    assert ids(thomas.get(TASKS, params={"functionId": fn["wedding"]})) == [wedding["id"]]
    assert ids(thomas.get(TASKS, params={"status": "doing"})) == [wedding["id"]]
    assert ids(thomas.get(TASKS, params={"ownerId": her})) == [reception["id"]]
    assert ids(thomas.get(TASKS, params={"status": "doing", "functionId": fn["reception"]})) == []
    assert thomas.get(TASKS, params={"status": "blocked"}).status_code == 400


def test_filters_never_widen_what_a_member_sees(thomas, helena, amma, jerin, fn):
    me = member_id(thomas)
    add_task(thomas, title="Secret", visibility="private", owners=[me])
    dj = add_task(thomas, title="Reception DJ", functionId=fn["reception"], owners=[me])

    for params in [{}, {"list": "partner"}, {"ownerId": me}, {"status": "todo"}, {"functionId": fn["reception"]}]:
        assert ids(helena.get(TASKS, params=params)) == [dj["id"]], params
        assert jerin.get(TASKS, params=params).json() == [], params
        assert amma.get(TASKS, params=params).json() == [], params


def test_tasks_stay_inside_their_workspace(api, google, thomas):
    stranger = api()
    sign_in(stranger, google, "someone@example.com", "Someone Else")  # a workspace of their own
    task = add_task(thomas)
    url = f"{TASKS}/{task['id']}"

    assert stranger.get(TASKS).json() == []
    assert stranger.get(url).status_code == 404
    assert stranger.patch(url, json={"title": "x"}).status_code == 404
    assert stranger.delete(url).status_code == 404
    assert stranger.post(f"{url}/comments", json={"text": "x"}).status_code == 404
    assert thomas.patch(url, json={"owners": [member_id(stranger)]}).status_code == 400
