"""The private calendar feed (#22): one .ics link per member, for Google and
Apple Calendar to subscribe to, holding exactly what GET /calendar gives that
member (docs/access.md, Calendar feed)."""

from datetime import date, datetime, timedelta
from urllib.parse import urlsplit

import icalendar
import pytest

from conftest import sign_in
from forever_api.tasks import today

FEED = "/api/v1/me/calendar-feed"
CALENDAR = "/api/v1/calendar"
FUNCTIONS = "/api/v1/functions"
EVENTS = "/api/v1/events"
TASKS = "/api/v1/tasks"


def day(n):
    return (today() + timedelta(days=n)).isoformat()


def join(api, google, partner, email, name, role, **extra):
    created = partner.post("/api/v1/invites", json={"email": email, "role": role, **extra})
    assert created.status_code == 201, created.text
    browser = api()
    sign_in(browser, google, email, name)
    return browser


def make_link(browser):
    made = browser.post(FEED)
    assert made.status_code == 201, made.text
    return made.json()


def fetch(api, url):
    """Fetch a feed the way a calendar app does: no cookies, just the URL."""
    return api().get(urlsplit(url).path)


def entries(response):
    """The feed's events, parsed, keyed by UID."""
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("text/calendar")
    calendar = icalendar.Calendar.from_ical(response.content)
    return {str(e["UID"]): e for e in calendar.walk("VEVENT")}


def uid_ids(feed):
    """The calendar entries' ids, from UIDs like 'task-<id>@host'."""
    return {uid.split("@")[0] for uid in feed}


def calendar_ids(browser, start, end):
    """What GET /calendar gives from start to end, asked for in chunks
    (it takes at most 366 days at a time; a feed's window can be wider)."""
    found, first, last = set(), date.fromisoformat(start), date.fromisoformat(end)
    while first <= last:
        until = min(first + timedelta(days=300), last)
        response = browser.get(CALENDAR, params={"from": first.isoformat(), "to": until.isoformat()})
        assert response.status_code == 200, response.text
        found |= {f"{x['kind']}-{x['id']}" for x in response.json()}
        first = until + timedelta(days=1)
    return found


@pytest.fixture
def thomas(api, google):
    browser = api()
    sign_in(browser, google, "thomas@example.com", "Thomas Varghese")
    return browser


def test_a_members_feed_holds_what_their_calendar_does(api, thomas):
    function = thomas.post(FUNCTIONS, json={"name": "Holy Matrimony", "date": day(50), "time": "11:00"}).json()
    thomas.patch("/api/v1/workspace", json={"weddingFunctionId": function["id"]})
    event = thomas.post(EVENTS, json={"title": "Cake tasting", "date": day(3)}).json()
    task = thomas.post(TASKS, json={"title": "Book the band", "due": day(10)}).json()

    link = make_link(thomas)
    feed = entries(fetch(api, link["url"]))

    assert uid_ids(feed) == {f"function-{function['id']}", f"event-{event['id']}", f"task-{task['id']}"}
    assert uid_ids(feed) == calendar_ids(thomas, day(-60), day(110))


def by_id(feed, kind, item):
    return next(e for uid, e in feed.items() if uid.startswith(f"{kind}-{item['id']}@"))


def test_timed_entries_are_in_ist_and_the_rest_are_all_day(api, thomas):
    function = thomas.post(FUNCTIONS, json={"name": "Reception", "date": day(50), "time": "18:30",
                                            "venue": "Le Méridien, Kochi"}).json()
    event = thomas.post(EVENTS, json={"title": "Cake tasting", "date": day(3), "timeNote": "After Mass"}).json()
    task = thomas.post(TASKS, json={"title": "Book the band", "due": day(10)}).json()

    feed = entries(fetch(api, make_link(thomas)["url"]))

    reception = by_id(feed, "function", function)
    start = reception.decoded("DTSTART")
    assert start.utcoffset() == timedelta(hours=5, minutes=30)
    assert (start.date().isoformat(), start.hour, start.minute) == (day(50), 18, 30)
    assert str(reception["LOCATION"]) == "Le Méridien, Kochi"
    tasting = by_id(feed, "event", event)
    assert tasting.decoded("DTSTART") == date.fromisoformat(day(3))
    assert tasting.decoded("DTEND") == date.fromisoformat(day(4))
    assert str(tasting["DESCRIPTION"]) == "After Mass"
    band = by_id(feed, "task", task)
    assert band.decoded("DTSTART") == date.fromisoformat(day(10))
    assert str(band["SUMMARY"]) == "Due: Book the band"


def test_titles_survive_commas_semicolons_backslashes_and_long_malayalam(api, thomas):
    title = "Mehndi; then dinner, songs\\games — " + "മധുരം വെപ്പ് " * 12
    thomas.post(EVENTS, json={"title": title.strip()[:200], "date": day(5)})

    response = fetch(api, make_link(thomas)["url"])

    assert all(len(line) <= 75 for line in response.content.split(b"\r\n"))
    # RFC 5545 §3.3.11: TEXT escapes ; , and \ (parsers are lenient, so check the wire).
    unfolded = response.content.replace(b"\r\n ", b"").decode()
    assert "SUMMARY:Mehndi\\; then dinner\\, songs\\\\games" in unfolded
    (only,) = entries(response).values()
    assert str(only["SUMMARY"]) == title.strip()[:200]


def test_a_renamed_or_moved_entry_keeps_its_uid_and_a_deleted_one_drops_out(api, thomas):
    url = make_link(thomas)["url"]
    kept = thomas.post(EVENTS, json={"title": "Venue visit", "date": day(5)}).json()
    gone = thomas.post(EVENTS, json={"title": "Florist", "date": day(6)}).json()
    before = entries(fetch(api, url))

    thomas.patch(f"{EVENTS}/{kept['id']}", json={"title": "Venue walk-through", "date": day(7)})
    thomas.delete(f"{EVENTS}/{gone['id']}")
    after = entries(fetch(api, url))

    (uid,) = [u for u in before if u.startswith(f"event-{kept['id']}@")]
    assert set(after) == {uid}
    assert str(after[uid]["SUMMARY"]) == "Venue walk-through"


def member_id(browser):
    return browser.get("/api/v1/me").json()["member"]["id"]


@pytest.fixture
def helena(api, google, thomas):
    return join(api, google, thomas, "helena@example.com", "Helena Mathew", "partner")


def test_a_partners_feed_never_holds_the_other_partners_private_tasks(api, thomas, helena):
    ring = thomas.post(TASKS, json={"title": "Ring", "due": day(3), "visibility": "private"}).json()
    shared = thomas.post(TASKS, json={"title": "Caterer", "due": day(4)}).json()

    helenas = uid_ids(entries(fetch(api, make_link(helena)["url"])))
    thomass = uid_ids(entries(fetch(api, make_link(thomas)["url"])))

    assert f"task-{ring['id']}" in thomass and f"task-{ring['id']}" not in helenas
    assert f"task-{shared['id']}" in helenas
    assert helenas == calendar_ids(helena, day(-60), day(365))


def test_a_coordinators_feed_holds_only_their_functions_and_appointments(api, google, thomas):
    wedding = thomas.post(FUNCTIONS, json={"name": "Holy Matrimony", "date": day(50)}).json()
    reception = thomas.post(FUNCTIONS, json={"name": "Reception", "date": day(50)}).json()
    amma = join(api, google, thomas, "amma@example.com", "Mary Joseph", "coordinator",
                scope={"sides": ["bride"], "functionIds": [wedding["id"]]})
    choir = thomas.post(EVENTS, json={"title": "Choir practice", "date": day(20), "functionId": wedding["id"]}).json()
    thomas.post(EVENTS, json={"title": "Reception DJ", "date": day(21), "functionId": reception["id"]})
    thomas.post(EVENTS, json={"title": "Ours alone", "date": day(22)})

    feed = uid_ids(entries(fetch(api, make_link(amma)["url"])))

    assert feed == {f"function-{wedding['id']}", f"event-{choir['id']}"}
    assert feed == calendar_ids(amma, day(-60), day(365))


def test_a_role_or_scope_change_shows_in_the_feed_at_the_next_fetch(api, google, thomas):
    wedding = thomas.post(FUNCTIONS, json={"name": "Holy Matrimony", "date": day(50)}).json()
    reception = thomas.post(FUNCTIONS, json={"name": "Reception", "date": day(50)}).json()
    amma = join(api, google, thomas, "amma@example.com", "Mary Joseph", "coordinator",
                scope={"sides": ["bride"], "functionIds": [wedding["id"]]})
    url = make_link(amma)["url"]

    changed = thomas.patch(f"/api/v1/members/{member_id(amma)}",
                           json={"scope": {"sides": ["bride"], "functionIds": [reception["id"]]}})
    assert changed.status_code == 200, changed.text

    assert uid_ids(entries(fetch(api, url))) == {f"function-{reception['id']}"}


def titles(feed):
    return {str(e["SUMMARY"]) for e in feed.values()}


def test_the_window_runs_from_60_days_ago_to_60_days_after_the_wedding(api, thomas):
    wedding = thomas.post(FUNCTIONS, json={"name": "Wedding", "date": day(400), "time": "11:00"}).json()
    thomas.patch("/api/v1/workspace", json={"weddingFunctionId": wedding["id"]})
    for n in (-61, -60, 460, 461):
        thomas.post(EVENTS, json={"title": f"Day {n}", "date": day(n)})

    assert titles(entries(fetch(api, make_link(thomas)["url"]))) == {"Day -60", "Wedding", "Day 460"}


def test_without_a_wedding_date_the_window_runs_a_year_ahead(api, thomas):
    for n in (-61, -60, 365, 366):
        thomas.post(EVENTS, json={"title": f"Day {n}", "date": day(n)})

    assert titles(entries(fetch(api, make_link(thomas)["url"]))) == {"Day -60", "Day 365"}


def test_a_member_sees_whether_they_have_a_link_and_when_it_was_last_fetched(api, thomas):
    assert thomas.get(FEED).status_code == 204  # no link yet

    made = make_link(thomas)
    assert made["url"].startswith("https://") and made["url"].endswith(".ics")
    assert made["lastFetchedAt"] is None
    shown = thomas.get(FEED).json()
    assert shown == {"createdAt": made["createdAt"], "lastFetchedAt": None}
    assert "url" not in shown  # only a hash is kept: the URL is given once

    fetch(api, made["url"])

    fetched = datetime.fromisoformat(thomas.get(FEED).json()["lastFetchedAt"])
    assert fetched.utcoffset() == timedelta(hours=5, minutes=30)


def test_making_a_new_link_replaces_the_old_one(api, thomas):
    leaked = make_link(thomas)["url"]
    fresh = make_link(thomas)["url"]

    assert fresh != leaked
    assert fetch(api, leaked).status_code == 404
    assert fetch(api, fresh).status_code == 200


def test_a_revoked_link_is_a_404(api, thomas):
    url = make_link(thomas)["url"]

    assert thomas.delete(FEED).status_code == 204

    assert fetch(api, url).status_code == 404
    assert thomas.get(FEED).status_code == 204
    assert thomas.delete(FEED).status_code == 404


def test_removing_a_member_revokes_their_link(api, google, thomas):
    jerin = join(api, google, thomas, "jerin@example.com", "Jerin", "helper")
    url = make_link(jerin)["url"]
    assert fetch(api, url).status_code == 200

    assert thomas.delete(f"/api/v1/members/{member_id(jerin)}").status_code == 204

    assert fetch(api, url).status_code == 404


def test_a_feed_holds_only_its_own_workspace(api, google, thomas):
    thomas.post(EVENTS, json={"title": "Ours", "date": day(5)})
    other = api()
    sign_in(other, google, "anu@example.com", "Anu")  # a couple of their own
    theirs = other.post(EVENTS, json={"title": "Theirs", "date": day(5)}).json()

    assert uid_ids(entries(fetch(api, make_link(other)["url"]))) == {f"event-{theirs['id']}"}


@pytest.mark.parametrize("token", ["made-up", "A" * 43])
def test_an_unknown_token_is_a_404(api, thomas, token):
    make_link(thomas)
    assert api().get(f"/api/v1/calendar/feed/{token}.ics").status_code == 404


def test_the_link_routes_need_a_session(api):
    stranger = api()
    assert stranger.get(FEED).status_code == 401
    assert stranger.post(FEED).status_code == 401
    assert stranger.delete(FEED).status_code == 401


def test_uids_stay_the_same_when_the_api_moves_to_another_host(api, thomas):
    thomas.post(EVENTS, json={"title": "Venue visit", "date": day(5)})
    path = urlsplit(make_link(thomas)["url"]).path

    on_workers_dev = entries(api().get(path))
    on_a_custom_domain = entries(api().get(path, headers={"host": "wedding.example.com"}))

    assert set(on_workers_dev) == set(on_a_custom_domain)
