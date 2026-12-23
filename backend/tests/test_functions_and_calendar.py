"""Wedding functions, run-sheets, appointments and the calendar (#9), and
who may see and change what (docs/access.md: Functions, Run-sheets,
Calendar)."""

from datetime import timedelta

import pytest

from conftest import sign_in
from forever_api.tasks import today

FUNCTIONS = "/api/v1/functions"
EVENTS = "/api/v1/events"
CALENDAR = "/api/v1/calendar"
TASKS = "/api/v1/tasks"


def join(api, google, partner, email, name, role, **extra):
    created = partner.post("/api/v1/invites", json={"email": email, "role": role, **extra})
    assert created.status_code == 201, created.text
    browser = api()
    sign_in(browser, google, email, name)
    return browser


def member_id(browser):
    return browser.get("/api/v1/me").json()["member"]["id"]


def day(n):
    return (today() + timedelta(days=n)).isoformat()


def add_function(browser, **fields):
    response = browser.post(FUNCTIONS, json={"name": "A function", "date": day(30), **fields})
    assert response.status_code == 201, response.text
    return response.json()


def ids(response):
    assert response.status_code == 200, response.text
    return [x["id"] for x in response.json()]


@pytest.fixture
def joel(api, google):
    browser = api()
    sign_in(browser, google, "joel@example.com", "Joel Maruthodi")
    return browser


@pytest.fixture
def tara(api, google, joel):
    return join(api, google, joel, "tara@example.com", "Tara Illickal", "partner")


@pytest.fixture
def wedding(joel):
    return add_function(joel, name="Holy Matrimony", date=day(50), guestEvent=True)


@pytest.fixture
def reception(joel):
    return add_function(joel, name="Reception", date=day(50))


@pytest.fixture
def susan(api, google, joel, wedding):
    """A coordinator whose scope is the wedding only."""
    return join(api, google, joel, "susan@example.com", "Mary Karott", "coordinator",
                scope={"sides": ["bride"], "functionIds": [wedding["id"]]})


@pytest.fixture
def nevin(api, google, joel):
    return join(api, google, joel, "nevin@example.com", "Nevin", "helper")


# ── Functions: a partner ─────────────────────────────────────────────────────

def test_a_partner_creates_reads_lists_edits_and_deletes_a_function(joel):
    created = add_function(
        joel, name="Holy Matrimony", subtitle="Wedding Mass", date=day(50), time="11:00",
        venue="St. Eulalia Church", notes="Choir at 10:30", color="#B08D57",
        dressCode="White and kasavu gold", swatches=["#FFFFFF", "#B08D57"], guestEvent=True,
    )
    assert created["name"] == "Holy Matrimony"
    assert created["subtitle"] == "Wedding Mass"
    assert created["date"] == day(50)
    assert created["time"] == "11:00"
    assert created["venue"] == "St. Eulalia Church"
    assert created["swatches"] == ["#FFFFFF", "#B08D57"]
    assert created["guestEvent"] is True
    assert created["status"] == "upcoming"
    assert (created["readiness"], created["invited"], created["confirmed"]) == (0, 0, 0)

    assert joel.get(f"{FUNCTIONS}/{created['id']}").json() == created
    assert ids(joel.get(FUNCTIONS)) == [created["id"]]

    edited = joel.patch(f"{FUNCTIONS}/{created['id']}", json={"time": None, "timeNote": "After the 10 am Mass"})
    assert edited.status_code == 200, edited.text
    assert edited.json()["time"] is None and edited.json()["timeNote"] == "After the 10 am Mass"

    assert joel.delete(f"{FUNCTIONS}/{created['id']}").status_code == 204
    assert joel.get(f"{FUNCTIONS}/{created['id']}").status_code == 404
    assert joel.delete(f"{FUNCTIONS}/{created['id']}").status_code == 404


def test_functions_come_by_date_and_past_ones_are_done(joel):
    later = add_function(joel, name="Reception", date=day(10))
    past = add_function(joel, name="Engagement", date=day(-1))
    on_the_day = add_function(joel, name="Today", date=day(0))

    listed = joel.get(FUNCTIONS).json()
    assert [f["id"] for f in listed] == [past["id"], on_the_day["id"], later["id"]]
    assert [f["status"] for f in listed] == ["done", "upcoming", "upcoming"]


def test_functions_are_validated(joel):
    assert joel.post(FUNCTIONS, json={"date": day(1)}).status_code == 400  # a name is needed; a date isn't (#33)
    assert joel.post(FUNCTIONS, json={"name": "x", "date": day(1), "time": "25:00"}).status_code == 400
    assert joel.post(FUNCTIONS, json={"name": "x", "date": day(1), "color": "gold"}).status_code == 400
    assert joel.post(FUNCTIONS, json={"name": "x", "date": day(1), "swatches": ["#000000"] * 4}).status_code == 400
    made = add_function(joel)
    assert joel.patch(f"{FUNCTIONS}/{made['id']}", json={"name": None}).status_code == 400
    assert joel.patch(f"{FUNCTIONS}/{made['id']}", json={"date": "someday"}).status_code == 400


def test_readiness_is_the_share_of_its_tasks_done_that_the_caller_may_see(joel, tara, wedding):
    url = f"{FUNCTIONS}/{wedding['id']}"
    for status in ["done", "todo", "todo"]:
        joel.post(TASKS, json={"title": "t", "functionId": wedding["id"], "status": status})
    joel.post(TASKS, json={"title": "secret", "functionId": wedding["id"], "status": "done", "visibility": "private"})

    assert tara.get(url).json()["readiness"] == 33   # 1 of 3; the private task isn't hers to count
    assert joel.get(url).json()["readiness"] == 50   # 2 of 4


# ── Run-sheets ───────────────────────────────────────────────────────────────

def run_sheet(browser, function):
    return f"{FUNCTIONS}/{function['id']}/run-sheet"


def add_item(browser, function, **fields):
    response = browser.post(run_sheet(browser, function), json={"time": "10:00", "segment": "A segment", **fields})
    assert response.status_code == 201, response.text
    return response.json()


def test_run_sheet_items_are_added_edited_and_deleted_by_time(joel, wedding):
    me = member_id(joel)
    mass = add_item(joel, wedding, time="11:00", segment="Wedding Mass", note="Fr. Jose", ownerMemberId=me, status="confirmed")
    assert mass["functionId"] == wedding["id"]
    assert (mass["time"], mass["segment"], mass["note"]) == ("11:00", "Wedding Mass", "Fr. Jose")
    assert (mass["ownerMemberId"], mass["ownerLabel"], mass["status"]) == (me, None, "confirmed")
    choir = add_item(joel, wedding, time="10:30", segment="Choir warm-up", ownerLabel="Parish choir")
    assert choir["status"] == "draft"
    second = add_item(joel, wedding, time="11:00", segment="Signing the register", position=1)
    untimed = add_item(joel, wedding, time=None, segment="Photos when the light is right")

    assert ids(joel.get(run_sheet(joel, wedding))) == [choir["id"], mass["id"], second["id"], untimed["id"]]

    url = f"/api/v1/run-sheet-items/{choir['id']}"
    edited = joel.patch(url, json={"time": "10:15", "status": "pending", "ownerLabel": None})
    assert edited.status_code == 200, edited.text
    assert (edited.json()["time"], edited.json()["status"], edited.json()["ownerLabel"]) == ("10:15", "pending", None)
    assert joel.delete(url).status_code == 204
    assert joel.delete(url).status_code == 404
    assert choir["id"] not in ids(joel.get(run_sheet(joel, wedding)))


def test_run_sheet_items_are_validated(joel, wedding):
    url = run_sheet(joel, wedding)
    assert joel.post(url, json={"time": "10:00"}).status_code == 400
    assert joel.post(url, json={"segment": "x", "time": "7pm"}).status_code == 400
    assert joel.post(url, json={"segment": "x", "status": "maybe"}).status_code == 400
    assert joel.post(url, json={"segment": "x", "ownerMemberId": "not-a-member"}).status_code == 400
    assert joel.post(f"{FUNCTIONS}/no-such-function/run-sheet", json={"segment": "x"}).status_code == 404
    assert joel.get(f"{FUNCTIONS}/no-such-function/run-sheet").status_code == 404


def test_deleting_a_function_takes_its_run_sheet_and_unlinks_its_tasks(joel, wedding):
    item = add_item(joel, wedding)
    task = joel.post(TASKS, json={"title": "Choir", "functionId": wedding["id"]}).json()

    assert joel.delete(f"{FUNCTIONS}/{wedding['id']}").status_code == 204
    assert joel.patch(f"/api/v1/run-sheet-items/{item['id']}", json={"segment": "x"}).status_code == 404
    assert joel.get(f"{TASKS}/{task['id']}").json()["functionId"] is None


# ── Coordinators: their functions only ───────────────────────────────────────

def test_a_coordinator_sees_and_edits_only_the_functions_in_scope(joel, susan, wedding, reception):
    assert ids(susan.get(FUNCTIONS)) == [wedding["id"]]
    assert susan.get(f"{FUNCTIONS}/{reception['id']}").status_code == 404
    assert susan.patch(f"{FUNCTIONS}/{reception['id']}", json={"venue": "x"}).status_code == 404
    assert susan.get(run_sheet(susan, reception)).status_code == 404
    assert susan.post(run_sheet(susan, reception), json={"segment": "x"}).status_code == 404

    edited = susan.patch(f"{FUNCTIONS}/{wedding['id']}", json={"venue": "St. Mary's"})
    assert edited.status_code == 200 and edited.json()["venue"] == "St. Mary's"


def test_a_coordinator_cant_add_or_delete_functions(susan, wedding):
    assert susan.post(FUNCTIONS, json={"name": "Haldi", "date": day(5)}).status_code == 403
    assert susan.delete(f"{FUNCTIONS}/{wedding['id']}").status_code == 403


def test_a_coordinator_edits_the_run_sheets_of_their_functions(joel, susan, wedding, reception):
    theirs = add_item(susan, wedding, segment="Choir warm-up")
    assert susan.patch(f"/api/v1/run-sheet-items/{theirs['id']}", json={"status": "confirmed"}).status_code == 200
    assert susan.delete(f"/api/v1/run-sheet-items/{theirs['id']}").status_code == 204

    other = add_item(joel, reception)
    assert susan.patch(f"/api/v1/run-sheet-items/{other['id']}", json={"segment": "x"}).status_code == 404
    assert susan.delete(f"/api/v1/run-sheet-items/{other['id']}").status_code == 404


def test_deleting_a_function_drops_it_from_coordinator_scopes(joel, susan, wedding):
    assert joel.delete(f"{FUNCTIONS}/{wedding['id']}").status_code == 204
    member = next(m for m in joel.get("/api/v1/members").json() if m["role"] == "coordinator")
    assert member["scope"]["functionIds"] == []


def test_a_coordinator_scope_may_name_only_functions_in_the_workspace(joel, wedding):
    bad = joel.post("/api/v1/invites", json={"email": "x@example.com", "role": "coordinator",
                                               "scope": {"functionIds": ["no-such-function"]}})
    assert bad.status_code == 400
    good = joel.post("/api/v1/invites", json={"email": "x@example.com", "role": "coordinator",
                                                "scope": {"functionIds": [wedding["id"]]}})
    assert good.status_code == 201, good.text


# ── Helpers: read what touches their tasks ───────────────────────────────────

def test_a_helper_reads_the_functions_of_their_tasks_and_their_own_items(joel, nevin, wedding, reception):
    assert ids(nevin.get(FUNCTIONS)) == []
    joel.post(TASKS, json={"title": "Chairs", "functionId": wedding["id"], "owners": [member_id(nevin)]})
    joel.post(TASKS, json={"title": "Not his", "functionId": reception["id"]})
    assert ids(nevin.get(FUNCTIONS)) == [wedding["id"]]
    assert nevin.get(f"{FUNCTIONS}/{reception['id']}").status_code == 404

    mine = add_item(joel, wedding, segment="Set out chairs", ownerMemberId=member_id(nevin))
    add_item(joel, wedding, segment="Not his")
    assert ids(nevin.get(run_sheet(nevin, wedding))) == [mine["id"]]


def test_a_helper_changes_no_function_or_run_sheet(joel, nevin, wedding):
    joel.post(TASKS, json={"title": "Chairs", "functionId": wedding["id"], "owners": [member_id(nevin)]})
    mine = add_item(joel, wedding, ownerMemberId=member_id(nevin))
    assert nevin.post(FUNCTIONS, json={"name": "x", "date": day(1)}).status_code == 403
    assert nevin.patch(f"{FUNCTIONS}/{wedding['id']}", json={"venue": "x"}).status_code == 403
    assert nevin.delete(f"{FUNCTIONS}/{wedding['id']}").status_code == 403
    assert nevin.post(run_sheet(nevin, wedding), json={"segment": "x"}).status_code == 403
    assert nevin.patch(f"/api/v1/run-sheet-items/{mine['id']}", json={"status": "confirmed"}).status_code == 403
    assert nevin.delete(f"/api/v1/run-sheet-items/{mine['id']}").status_code == 403


def test_removing_a_member_clears_them_as_a_run_sheet_owner(joel, nevin, wedding):
    item = add_item(joel, wedding, ownerMemberId=member_id(nevin))
    assert joel.delete(f"/api/v1/members/{member_id(nevin)}").status_code == 204
    assert joel.get(run_sheet(joel, wedding)).json()[0]["ownerMemberId"] is None
    assert item["id"]


def test_functions_and_run_sheets_stay_in_their_workspace(api, google, joel, wedding):
    stranger = api()
    sign_in(stranger, google, "other@example.com", "Someone Else")
    item = add_item(joel, wedding)
    assert ids(stranger.get(FUNCTIONS)) == []
    assert stranger.get(f"{FUNCTIONS}/{wedding['id']}").status_code == 404
    assert stranger.get(run_sheet(stranger, wedding)).status_code == 404
    assert stranger.patch(f"/api/v1/run-sheet-items/{item['id']}", json={"segment": "x"}).status_code == 404
    assert stranger.post(TASKS, json={"title": "x", "functionId": wedding["id"]}).status_code == 400


# ── Appointments and the calendar ────────────────────────────────────────────

def add_event(browser, **fields):
    response = browser.post(EVENTS, json={"title": "Cake tasting", "date": day(20), **fields})
    assert response.status_code == 201, response.text
    return response.json()


def calendar(browser, start=-400, end=400):
    response = browser.get(CALENDAR, params={"from": day(max(start, -183)), "to": day(min(end, 183))})
    assert response.status_code == 200, response.text
    return [(e["kind"], e["title"]) for e in response.json()]


def test_a_partner_adds_edits_and_deletes_an_appointment(joel, tara, wedding):
    them = [member_id(joel), member_id(tara)]
    made = add_event(joel, time="16:00", place="Bakers' Lane", who=them, functionId=wedding["id"])
    assert (made["title"], made["date"], made["time"], made["place"]) == ("Cake tasting", day(20), "16:00", "Bakers' Lane")
    assert (made["who"], made["functionId"]) == (them, wedding["id"])

    edited = tara.patch(f"{EVENTS}/{made['id']}", json={"time": None, "timeNote": "After work", "who": []})
    assert edited.status_code == 200, edited.text
    assert (edited.json()["time"], edited.json()["timeNote"], edited.json()["who"]) == (None, "After work", [])
    assert joel.delete(f"{EVENTS}/{made['id']}").status_code == 204
    assert joel.delete(f"{EVENTS}/{made['id']}").status_code == 404


def test_appointments_are_validated(api, google, joel, wedding):
    assert joel.post(EVENTS, json={"date": day(1)}).status_code == 400
    assert joel.post(EVENTS, json={"title": "x"}).status_code == 400
    assert joel.post(EVENTS, json={"title": "x", "date": day(1), "who": ["not-a-member"]}).status_code == 400
    assert joel.post(EVENTS, json={"title": "x", "date": day(1), "functionId": "nope"}).status_code == 400
    stranger = api()
    sign_in(stranger, google, "other@example.com", "Someone Else")
    assert stranger.post(EVENTS, json={"title": "x", "date": day(1), "functionId": wedding["id"]}).status_code == 400


def test_the_calendar_lists_functions_appointments_and_dated_tasks_by_date_then_time(joel, wedding):
    add_function(joel, name="Engagement", date=day(10), time="18:00")
    add_event(joel, title="Dress fitting", date=day(10), time="11:00")
    joel.post(TASKS, json={"title": "Book the band", "due": day(10)})
    joel.post(TASKS, json={"title": "No date"})
    add_event(joel, title="Too late", date=day(150))

    entries = joel.get(CALENDAR, params={"from": day(0), "to": day(60)}).json()
    assert [(e["kind"], e["title"], e["date"]) for e in entries] == [
        ("event", "Dress fitting", day(10)),
        ("function", "Engagement", day(10)),
        ("task", "Book the band", day(10)),
        ("function", "Holy Matrimony", day(50)),
    ]
    assert entries[3]["id"] == wedding["id"]


def test_the_calendar_range_is_checked(joel):
    assert joel.get(CALENDAR, params={"from": day(5), "to": day(1)}).status_code == 400
    assert joel.get(CALENDAR, params={"from": day(0), "to": day(367)}).status_code == 400
    assert joel.get(CALENDAR, params={"from": day(0)}).status_code == 400


def test_the_calendar_never_shows_another_members_private_task(joel, tara):
    joel.post(TASKS, json={"title": "Ring", "due": day(3), "visibility": "private"})
    assert ("task", "Ring") in calendar(joel)
    assert ("task", "Ring") not in calendar(tara)


def test_a_coordinator_sees_their_functions_and_their_appointments(joel, susan, wedding, reception):
    add_event(joel, title="Choir practice", functionId=wedding["id"])
    add_event(joel, title="Florist", who=[member_id(susan)])
    add_event(joel, title="Reception DJ", functionId=reception["id"])
    add_event(joel, title="Ours alone")

    seen = calendar(susan)
    assert ("function", "Holy Matrimony") in seen and ("function", "Reception") not in seen
    assert ("event", "Choir practice") in seen and ("event", "Florist") in seen
    assert ("event", "Reception DJ") not in seen and ("event", "Ours alone") not in seen


def test_only_partners_change_appointments(joel, susan, nevin, wedding):
    linked = add_event(joel, functionId=wedding["id"], who=[member_id(nevin)])
    assert susan.post(EVENTS, json={"title": "x", "date": day(1)}).status_code == 403
    assert susan.patch(f"{EVENTS}/{linked['id']}", json={"title": "x"}).status_code == 403
    assert susan.delete(f"{EVENTS}/{linked['id']}").status_code == 403
    assert nevin.patch(f"{EVENTS}/{linked['id']}", json={"title": "x"}).status_code == 403
    hidden = add_event(joel)
    assert susan.patch(f"{EVENTS}/{hidden['id']}", json={"title": "x"}).status_code == 404


def test_a_helper_sees_their_tasks_their_functions_and_appointments_they_are_in(joel, nevin, wedding, reception):
    me = member_id(nevin)
    joel.post(TASKS, json={"title": "Chairs", "due": day(5), "functionId": wedding["id"], "owners": [me]})
    joel.post(TASKS, json={"title": "Not his", "due": day(5)})
    add_event(joel, title="Venue walk-through", who=[me])
    add_event(joel, title="Not his either", functionId=wedding["id"])

    assert sorted(calendar(nevin)) == [("event", "Venue walk-through"), ("function", "Holy Matrimony"), ("task", "Chairs")]


def test_removing_a_member_takes_them_out_of_appointments(joel, nevin):
    made = add_event(joel, who=[member_id(joel), member_id(nevin)])
    assert joel.delete(f"/api/v1/members/{member_id(nevin)}").status_code == 204
    assert joel.get(CALENDAR, params={"from": day(0), "to": day(60)}).json()[0]["who"] == [member_id(joel)]
    assert made["id"]


def test_deleting_a_function_unlinks_its_appointments(joel, wedding):
    made = add_event(joel, functionId=wedding["id"])
    joel.delete(f"{FUNCTIONS}/{wedding['id']}")
    entry = next(e for e in joel.get(CALENDAR, params={"from": day(0), "to": day(60)}).json() if e["id"] == made["id"])
    assert entry["functionId"] is None


def test_a_helper_reads_an_item_they_own_on_a_function_with_none_of_their_tasks(joel, nevin, wedding, reception):
    add_item(joel, reception, segment="Not his", ownerMemberId=member_id(joel))
    mine = add_item(joel, wedding, segment="Ring bearer", ownerMemberId=member_id(nevin))
    assert ids(nevin.get(FUNCTIONS)) == [wedding["id"]]
    assert ids(nevin.get(run_sheet(nevin, wedding))) == [mine["id"]]
