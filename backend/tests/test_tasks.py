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
def joel(api, google):
    browser = api()
    sign_in(browser, google, "joel@example.com", "Joel Maruthodi")
    return browser


@pytest.fixture
def tara(api, google, joel):
    return join(api, google, joel, "tara@example.com", "Tara Illickal", "partner")


@pytest.fixture
def fn(joel):
    """Two functions' ids, by short name."""
    made = {}
    for name in ("wedding", "reception"):
        response = joel.post("/api/v1/functions", json={"name": name.title(), "date": "2027-02-13"})
        assert response.status_code == 201, response.text
        made[name] = response.json()["id"]
    return made


@pytest.fixture
def susan(api, google, joel, fn):
    return join(api, google, joel, "susan@example.com", "Mary Karott", "coordinator",
                scope={"sides": ["bride"], "functionIds": [fn["wedding"]]})


@pytest.fixture
def nevin(api, google, joel):
    return join(api, google, joel, "nevin@example.com", "Nevin", "helper")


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

def test_a_partner_creates_reads_lists_edits_and_deletes_a_task(joel, fn):
    me = member_id(joel)
    created = add_task(
        joel, title="Book the parish choir", description="Ask Fr. Jose", owners=[me],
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

    assert joel.get(f"{TASKS}/{created['id']}").json() == created
    assert ids(joel.get(TASKS)) == [created["id"]]

    edited = joel.patch(f"{TASKS}/{created['id']}", json={"title": "Book the choir and organist", "due": None})
    assert edited.status_code == 200, edited.text
    assert edited.json()["title"] == "Book the choir and organist"
    assert edited.json()["due"] is None
    assert edited.json()["priority"] == "high"

    assert joel.delete(f"{TASKS}/{created['id']}").status_code == 204
    assert joel.get(f"{TASKS}/{created['id']}").status_code == 404
    assert joel.get(TASKS).json() == []


def test_ticking_done_records_when_and_reopening_clears_it(joel):
    task = add_task(joel)

    done = joel.patch(f"{TASKS}/{task['id']}", json={"status": "done"}).json()
    assert done["status"] == "done"
    assert done["completedAt"] is not None and done["completedAt"].endswith("+05:30")

    again = joel.patch(f"{TASKS}/{task['id']}", json={"status": "done", "title": "Renamed"}).json()
    assert again["completedAt"] == done["completedAt"]

    reopened = joel.patch(f"{TASKS}/{task['id']}", json={"status": "doing"}).json()
    assert reopened["status"] == "doing"
    assert reopened["completedAt"] is None


@pytest.mark.parametrize("due, expected", [
    ("2027-02-13", "Wedding week"),   # the day itself
    ("2027-02-16", "Wedding week"),   # after the wedding
    ("2027-02-06", "Wedding week"),   # 7 days before
    ("2027-02-05", "Final month"),    # 8
    ("2027-01-14", "Final month"),    # 30
    ("2027-01-13", "1-3 months"),     # 31
    ("2026-11-14", "1-3 months"),     # 91
    ("2026-11-13", "3-6 months"),     # 92
    ("2026-08-15", "3-6 months"),     # 182
    ("2026-08-14", "6+ months"),      # 183
    (None, "6+ months"),
])
def test_the_bucket_counts_days_from_due_to_the_wedding(joel, due, expected):
    # 00:30 in Kerala is still the 12th in UTC: the wedding date is Kerala's.
    mark_the_wedding(joel, "2027-02-13", "00:30")
    assert add_task(joel, due=due)["bucket"] == expected


def test_without_a_wedding_date_every_task_is_six_months_out(joel):
    assert add_task(joel, due="2027-02-12")["bucket"] == "6+ months"


def test_a_set_bucket_wins_over_the_computed_one(joel):
    mark_the_wedding(joel, "2027-02-13", "11:00")
    task = add_task(joel, due="2027-02-12", bucket="Final month")
    assert task["bucket"] == "Final month"


def test_tasks_are_validated(joel):
    assert joel.post(TASKS, json={}).status_code == 400
    assert joel.post(TASKS, json={"title": ""}).status_code == 400
    assert joel.post(TASKS, json={"title": "x", "status": "blocked"}).status_code == 400
    assert joel.post(TASKS, json={"title": "x", "owners": ["not-a-member"]}).status_code == 400
    task = add_task(joel)
    assert joel.patch(f"{TASKS}/{task['id']}", json={"title": None}).status_code == 400
    assert joel.patch(f"{TASKS}/{task['id']}", json={"owners": ["not-a-member"]}).status_code == 400
    assert joel.get(f"{TASKS}/{task['id']}").json() == task


# ── Subtasks and comments ────────────────────────────────────────────────────

def test_subtasks_are_added_ticked_renamed_and_deleted_in_order(joel):
    task = add_task(joel)
    url = f"{TASKS}/{task['id']}/subtasks"

    first = joel.post(url, json={"title": "Shortlist starters"})
    assert first.status_code == 201, first.text
    assert first.json()["title"] == "Shortlist starters" and first.json()["done"] is False
    second = joel.post(url, json={"title": "Choose dessert", "done": True}).json()

    ticked = joel.patch(f"{url}/{first.json()['id']}", json={"done": True, "title": "Shortlist 3 starters"})
    assert ticked.status_code == 200
    assert ticked.json() == {"id": first.json()["id"], "title": "Shortlist 3 starters", "done": True}

    assert joel.get(f"{TASKS}/{task['id']}").json()["subtasks"] == [ticked.json(), second]
    assert joel.delete(f"{url}/{second['id']}").status_code == 204
    assert joel.get(f"{TASKS}/{task['id']}").json()["subtasks"] == [ticked.json()]
    assert joel.delete(f"{url}/{second['id']}").status_code == 404
    assert joel.post(url, json={}).status_code == 400


def test_a_subtask_is_reached_only_through_its_own_task(joel):
    one, other = add_task(joel), add_task(joel)
    sub = joel.post(f"{TASKS}/{one['id']}/subtasks", json={"title": "x"}).json()
    assert joel.patch(f"{TASKS}/{other['id']}/subtasks/{sub['id']}", json={"done": True}).status_code == 404
    assert joel.delete(f"{TASKS}/{other['id']}/subtasks/{sub['id']}").status_code == 404


def test_comments_carry_their_author_time_and_mentions(joel, tara):
    task = add_task(joel)
    url = f"{TASKS}/{task['id']}/comments"

    said = joel.post(url, json={"text": "@Tara can we keep the palada payasam?"})
    assert said.status_code == 201, said.text
    comment = said.json()
    assert comment["by"] == member_id(joel)
    assert comment["text"] == "@Tara can we keep the palada payasam?"
    assert comment["mentions"] == [member_id(tara)]
    assert comment["at"].endswith("+05:30")

    reply = tara.post(url, json={"text": "Yes"}).json()
    assert reply["mentions"] == []
    assert joel.get(f"{TASKS}/{task['id']}").json()["comments"] == [comment, reply]
    assert joel.post(url, json={"text": ""}).status_code == 400


def test_only_the_author_deletes_a_comment(joel, tara):
    task = add_task(joel)
    url = f"{TASKS}/{task['id']}/comments"
    hers = tara.post(url, json={"text": "Mine"}).json()

    assert joel.delete(f"{url}/{hers['id']}").status_code == 403
    assert tara.delete(f"{url}/{hers['id']}").status_code == 204
    assert joel.get(f"{TASKS}/{task['id']}").json()["comments"] == []
    assert tara.delete(f"{url}/{hers['id']}").status_code == 404


def test_a_comment_is_reached_only_through_its_own_task(joel):
    one, other = add_task(joel), add_task(joel)
    said = joel.post(f"{TASKS}/{one['id']}/comments", json={"text": "x"}).json()
    assert joel.delete(f"{TASKS}/{other['id']}/comments/{said['id']}").status_code == 404


# ── Helpers: only tasks assigned to them ─────────────────────────────────────

def test_helpers_see_only_tasks_assigned_to_them(joel, nevin):
    theirs = add_task(joel, title="Brief the ushers", owners=[member_id(nevin)])
    other = add_task(joel, title="Pay the choir", owners=[member_id(joel)])

    assert ids(nevin.get(TASKS)) == [theirs["id"]]
    assert nevin.get(f"{TASKS}/{theirs['id']}").status_code == 200
    assert nevin.get(f"{TASKS}/{other['id']}").status_code == 404


def test_helpers_get_404_on_every_route_for_a_task_not_theirs(joel, nevin):
    other = add_task(joel, owners=[member_id(joel)])
    url = f"{TASKS}/{other['id']}"
    sub = joel.post(f"{url}/subtasks", json={"title": "x"}).json()
    said = joel.post(f"{url}/comments", json={"text": "x"}).json()

    assert nevin.patch(url, json={"status": "done"}).status_code == 404
    assert nevin.delete(url).status_code == 404
    assert nevin.patch(f"{url}/subtasks/{sub['id']}", json={"done": True}).status_code == 404
    assert nevin.post(f"{url}/comments", json={"text": "hi"}).status_code == 404
    assert nevin.delete(f"{url}/comments/{said['id']}").status_code == 404
    assert joel.get(url).json()["status"] == "todo"


def test_helpers_tick_their_tasks_and_subtasks_and_comment(joel, nevin):
    task = add_task(joel, owners=[member_id(nevin)])
    url = f"{TASKS}/{task['id']}"
    sub = joel.post(f"{url}/subtasks", json={"title": "Print the seating chart"}).json()

    assert nevin.patch(url, json={"status": "done"}).json()["status"] == "done"
    assert nevin.patch(f"{url}/subtasks/{sub['id']}", json={"done": True}).json()["done"] is True
    assert nevin.post(f"{url}/comments", json={"text": "Done"}).status_code == 201


def test_helpers_change_nothing_else(joel, nevin):
    task = add_task(joel, owners=[member_id(nevin)])
    url = f"{TASKS}/{task['id']}"
    sub = joel.post(f"{url}/subtasks", json={"title": "x"}).json()

    assert nevin.post(TASKS, json={"title": "Mine", "owners": [member_id(nevin)]}).status_code == 403
    assert nevin.patch(url, json={"title": "Renamed"}).status_code == 403
    assert nevin.patch(url, json={"status": "done", "due": "2027-01-01"}).status_code == 403
    assert nevin.patch(url, json={"owners": []}).status_code == 403
    assert nevin.delete(url).status_code == 403
    assert nevin.post(f"{url}/subtasks", json={"title": "y"}).status_code == 403
    assert nevin.patch(f"{url}/subtasks/{sub['id']}", json={"title": "z"}).status_code == 403
    assert nevin.delete(f"{url}/subtasks/{sub['id']}").status_code == 403
    after = joel.get(url).json()
    assert after["title"] == "A task" and after["status"] == "todo" and after["owners"] == [member_id(nevin)]
    assert after["subtasks"] == [sub]


# ── Coordinators: functions in scope, or owned by them ───────────────────────

def test_coordinators_see_tasks_in_their_functions_or_owned_by_them(joel, susan, fn):
    in_scope = add_task(joel, title="Wedding flowers", functionId=fn["wedding"])
    theirs = add_task(joel, title="Call the caterer", functionId=fn["reception"], owners=[member_id(susan)])
    neither = add_task(joel, title="Reception DJ", functionId=fn["reception"])
    unlinked = add_task(joel, title="Honeymoon")

    assert sorted(ids(susan.get(TASKS))) == sorted([in_scope["id"], theirs["id"]])
    assert susan.get(f"{TASKS}/{neither['id']}").status_code == 404
    assert susan.get(f"{TASKS}/{unlinked['id']}").status_code == 404
    assert susan.patch(f"{TASKS}/{neither['id']}", json={"title": "x"}).status_code == 404


def test_coordinators_create_and_edit_inside_their_scope(joel, susan, fn):
    made = susan.post(TASKS, json={"title": "Bride's side list", "functionId": fn["wedding"]})
    assert made.status_code == 201, made.text
    owned = add_task(susan, title="Saree", owners=[member_id(susan)])
    url = f"{TASKS}/{made.json()['id']}"

    assert susan.patch(url, json={"priority": "high", "owners": [member_id(joel)]}).status_code == 200
    assert susan.post(f"{url}/subtasks", json={"title": "Phone aunts"}).status_code == 201
    assert susan.delete(f"{TASKS}/{owned['id']}").status_code == 204


def test_coordinators_cannot_put_a_task_outside_their_scope(joel, susan, fn):
    assert susan.post(TASKS, json={"title": "Reception DJ", "functionId": fn["reception"]}).status_code == 403
    assert susan.post(TASKS, json={"title": "Nothing linked"}).status_code == 403
    assert joel.get(TASKS).json() == []

    task = add_task(susan, functionId=fn["wedding"])
    url = f"{TASKS}/{task['id']}"
    assert susan.patch(url, json={"functionId": fn["reception"]}).status_code == 403
    assert susan.patch(url, json={"functionId": None}).status_code == 403
    assert susan.get(url).json()["functionId"] == fn["wedding"]


# ── Private tasks: their creator's alone ─────────────────────────────────────

def test_the_other_partner_never_sees_a_private_task(joel, tara):
    secret = add_task(joel, title="Surprise for Tara", visibility="private", owners=[member_id(joel)])
    url = f"{TASKS}/{secret['id']}"

    assert ids(joel.get(TASKS)) == [secret["id"]]
    assert tara.get(TASKS).json() == []
    assert tara.get(url).status_code == 404
    assert tara.patch(url, json={"status": "done"}).status_code == 404
    assert tara.delete(url).status_code == 404
    assert tara.post(f"{url}/comments", json={"text": "?"}).status_code == 404
    assert tara.post(f"{url}/subtasks", json={"title": "?"}).status_code == 404
    assert joel.get(url).json()["status"] == "todo"


def test_a_private_task_has_no_owner_but_its_creator(joel, tara):
    her = member_id(tara)
    assert joel.post(TASKS, json={"title": "x", "visibility": "private", "owners": [her]}).status_code == 400

    shared = add_task(joel, owners=[her])
    assert joel.patch(f"{TASKS}/{shared['id']}", json={"visibility": "private"}).status_code == 400
    mine = add_task(joel, visibility="private")
    assert joel.patch(f"{TASKS}/{mine['id']}", json={"owners": [her]}).status_code == 400
    assert tara.get(TASKS).json() == [joel.get(f"{TASKS}/{shared['id']}").json()]


def test_making_a_task_shared_shows_it_to_everyone(joel, tara):
    task = add_task(joel, visibility="private")
    assert joel.patch(f"{TASKS}/{task['id']}", json={"visibility": "shared"}).status_code == 200
    assert ids(tara.get(TASKS)) == [task["id"]]


# ── Removing a member ────────────────────────────────────────────────────────

def test_removing_a_member_keeps_their_shared_work_and_drops_their_private_tasks(joel, susan, fn):
    them = member_id(susan)
    created = add_task(susan, title="Bride's side list", functionId=fn["wedding"], owners=[them, member_id(joel)])
    susan.post(f"{TASKS}/{created['id']}/comments", json={"text": "Started"})
    add_task(susan, title="Private", visibility="private", owners=[them])

    assert joel.delete(f"/api/v1/members/{them}").status_code == 204

    [kept] = joel.get(TASKS).json()
    assert kept["id"] == created["id"]
    assert kept["createdBy"] == them
    assert kept["owners"] == [member_id(joel)]
    assert [(c["by"], c["text"]) for c in kept["comments"]] == [(them, "Started")]


# ── Filters ──────────────────────────────────────────────────────────────────

def days_from_today(n):
    from datetime import timedelta

    from forever_api.tasks import today

    return (today() + timedelta(days=n)).isoformat()


def test_smart_lists(joel, tara):
    me, her = member_id(joel), member_id(tara)
    mark_the_wedding(joel, days_from_today(5), "11:00")
    due_today = add_task(joel, title="Today", due=days_from_today(0), owners=[me])
    late = add_task(joel, title="Late", due=days_from_today(-1), owners=[her])
    late_done = add_task(joel, title="Late but done", due=days_from_today(-2), status="done", owners=[her])
    far = add_task(joel, title="Far", due=days_from_today(-60), owners=[me, her])

    def smart(name):
        return sorted(ids(joel.get(TASKS, params={"list": name})))

    assert smart("today") == [due_today["id"]]
    assert smart("overdue") == sorted([late["id"], far["id"]])
    assert smart("mine") == sorted([due_today["id"], far["id"]])
    assert smart("partner") == sorted([late["id"], late_done["id"], far["id"]])
    assert smart("week") == sorted([due_today["id"], late["id"], late_done["id"]])
    assert joel.get(TASKS, params={"list": "someday"}).status_code == 400


def test_lists_come_by_due_date_with_undated_last(joel):
    undated = add_task(joel, title="Undated")
    later = add_task(joel, title="Later", due="2027-01-20")
    sooner = add_task(joel, title="Sooner", due="2026-12-20")
    assert ids(joel.get(TASKS)) == [sooner["id"], later["id"], undated["id"]]


def test_filters_by_function_status_and_owner(joel, tara, fn):
    her = member_id(tara)
    wedding = add_task(joel, functionId=fn["wedding"], status="doing")
    reception = add_task(joel, functionId=fn["reception"], owners=[her])

    assert ids(joel.get(TASKS, params={"functionId": fn["wedding"]})) == [wedding["id"]]
    assert ids(joel.get(TASKS, params={"status": "doing"})) == [wedding["id"]]
    assert ids(joel.get(TASKS, params={"ownerId": her})) == [reception["id"]]
    assert ids(joel.get(TASKS, params={"status": "doing", "functionId": fn["reception"]})) == []
    assert joel.get(TASKS, params={"status": "blocked"}).status_code == 400


def test_filters_never_widen_what_a_member_sees(joel, tara, susan, nevin, fn):
    me = member_id(joel)
    add_task(joel, title="Secret", visibility="private", owners=[me])
    dj = add_task(joel, title="Reception DJ", functionId=fn["reception"], owners=[me])

    for params in [{}, {"list": "partner"}, {"ownerId": me}, {"status": "todo"}, {"functionId": fn["reception"]}]:
        assert ids(tara.get(TASKS, params=params)) == [dj["id"]], params
        assert nevin.get(TASKS, params=params).json() == [], params
        assert susan.get(TASKS, params=params).json() == [], params


def test_tasks_stay_inside_their_workspace(api, google, joel):
    stranger = api()
    sign_in(stranger, google, "someone@example.com", "Someone Else")  # a workspace of their own
    task = add_task(joel)
    url = f"{TASKS}/{task['id']}"

    assert stranger.get(TASKS).json() == []
    assert stranger.get(url).status_code == 404
    assert stranger.patch(url, json={"title": "x"}).status_code == 404
    assert stranger.delete(url).status_code == 404
    assert stranger.post(f"{url}/comments", json={"text": "x"}).status_code == 404
    assert joel.patch(url, json={"owners": [member_id(stranger)]}).status_code == 400
