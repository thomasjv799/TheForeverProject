"""The rest of My space (#15): the Forever Challenge, grooming, habits and the
journal. All of it is its owner's; the other partner gets numbers only,
through /partner/status (docs/access.md, "The My space rule"), and the
challenge's day rules are in docs/data-model.md.
"""

import datetime
from zoneinfo import ZoneInfo

import pytest

from conftest import sign_in
from test_guests import join, made, ok

CHALLENGE = "/api/v1/me/challenge"
GROOMING = "/api/v1/me/grooming"
HABITS = "/api/v1/me/habits"
JOURNAL = "/api/v1/me/journal"
STATUS = "/api/v1/partner/status"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def today(offset=0):
    """Today in India, where the couple are: what the API counts days by."""
    return (datetime.datetime.now(ZoneInfo("Asia/Kolkata")).date() + datetime.timedelta(days=offset)).isoformat()


@pytest.fixture
def thomas(api, google):
    browser = api()
    sign_in(browser, google, "thomas@example.com", "Thomas Varghese")
    return browser


@pytest.fixture
def helena(api, google, thomas):
    return join(api, google, thomas, "helena@example.com", "Helena Thomas", "partner")


@pytest.fixture
def amma(api, google, thomas):
    return join(api, google, thomas, "amma@example.com", "Mary Joseph", "coordinator", scope={"sides": ["bride"]})


@pytest.fixture
def jerin(api, google, thomas):
    return join(api, google, thomas, "jerin@example.com", "Jerin", "helper")


def challenge(browser, **change):
    got = ok(browser.get(CHALLENGE))
    return ok(browser.patch(CHALLENGE, json=change)) if change else got


def log(browser, date, done=True, water=2500, **extra):
    """Log a day with every rule done (or none), water as given."""
    rules = ok(browser.get(CHALLENGE))["rules"]
    body = {"done": {r["id"]: done for r in rules if r["kind"] == "check"}, "waterMl": water, **extra}
    return ok(browser.put(f"{CHALLENGE}/days/{date}", json=body))


def day(c, date):
    return next(d for d in c["log"] if d["date"] == date)


# ── Rules ────────────────────────────────────────────────────────────────────

def test_a_challenge_starts_with_three_locked_rules(thomas):
    c = challenge(thomas)
    assert (c["startDate"], c["length"], c["mode"], c["day"], c["waterTargetMl"]) == (today(), 75, "Flexible", 1, 2500)
    mandatory = [r for r in c["rules"] if r["mandatory"]]
    assert sorted(r["kind"] for r in mandatory) == ["check", "check", "water"]
    for r in mandatory:
        assert thomas.patch(f"{CHALLENGE}/rules/{r['id']}", json={"label": "Nap"}).status_code == 409
        assert thomas.delete(f"{CHALLENGE}/rules/{r['id']}").status_code == 409
    assert len(ok(thomas.get(CHALLENGE))["rules"]) == 3


def test_your_own_rules_are_yours_to_change(thomas):
    challenge(thomas)
    rule = made(thomas.post(f"{CHALLENGE}/rules", json={"label": "No sugar", "mandatory": True}))
    assert (rule["label"], rule["kind"], rule["mandatory"]) == ("No sugar", "check", False)
    assert ok(thomas.patch(f"{CHALLENGE}/rules/{rule['id']}", json={"detail": "Not even chai"}))["detail"] == "Not even chai"
    assert thomas.delete(f"{CHALLENGE}/rules/{rule['id']}").status_code == 204
    assert len(ok(thomas.get(CHALLENGE))["rules"]) == 3


def test_mode_length_and_start_can_change(thomas):
    c = challenge(thomas, mode="Steady", length=30, startDate=today(-9), name="Before the wedding")
    assert (c["mode"], c["length"], c["day"], c["name"], c["endDate"]) == ("Steady", 30, 10, "Before the wedding", today(20))
    assert len(c["log"]) == 30
    # Nine days unlogged: the first three are grace, then grace runs out.
    assert [d["status"] for d in c["log"][:10]] == ["grace"] * 3 + ["missed"] * 6 + ["today"]
    assert c["graceLeft"] == 0


# ── Days ─────────────────────────────────────────────────────────────────────

def test_a_day_is_logged_and_read_back(thomas):
    challenge(thomas)
    d = log(thomas, today(), water=2600, weightKg=78.5, note="Long walk")
    assert (d["status"], d["waterMl"], d["weightKg"], d["note"]) == ("done", 2600, 78.5, "Long walk")
    water = next(r for r in ok(thomas.get(CHALLENGE))["rules"] if r["kind"] == "water")
    assert d["done"][water["id"]] is True  # water is done by the amount, not the tick
    assert ok(thomas.get(f"{CHALLENGE}/days/{today()}"))["note"] == "Long walk"
    assert log(thomas, today(), water=1000)["status"] == "today"


def test_only_days_of_the_challenge_up_to_today_are_logged(thomas):
    challenge(thomas, startDate=today(-2))
    assert thomas.put(f"{CHALLENGE}/days/{today(1)}", json={"waterMl": 0}).status_code == 409
    assert thomas.put(f"{CHALLENGE}/days/{today(-3)}", json={"waterMl": 0}).status_code == 409
    assert thomas.get(f"{CHALLENGE}/days/{today(-3)}").status_code == 404
    assert ok(thomas.get(f"{CHALLENGE}/days/{today(-2)}"))["status"] == "missed"
    assert thomas.put(f"{CHALLENGE}/days/{today()}", json={"done": {"not-a-rule": True}}).status_code == 400


def test_flexible_carries_on_after_a_miss(thomas):
    challenge(thomas, startDate=today(-4))
    for offset in (-4, -3, -1, 0):
        log(thomas, today(offset))
    log(thomas, today(-2), done=False, water=0)
    c = ok(thomas.get(CHALLENGE))
    assert [day(c, today(o))["status"] for o in range(-4, 2)] == ["done", "done", "missed", "done", "done", "future"]
    assert (c["streak"], c["best"], c["restarts"], c["day"]) == (2, 2, 0, 5)


def test_steady_spends_a_grace_day_on_a_miss(thomas):
    challenge(thomas, startDate=today(-4), mode="Steady")
    for offset in (-4, -3, -1, 0):
        log(thomas, today(offset))
    c = ok(thomas.get(CHALLENGE))
    assert day(c, today(-2))["status"] == "grace"
    assert (c["streak"], c["best"], c["graceLeft"]) == (5, 5, 2)


def test_a_partly_done_day_is_partial_and_breaks_the_streak(thomas):
    challenge(thomas, startDate=today(-1))
    log(thomas, today(-1), water=500)
    log(thomas, today())
    c = ok(thomas.get(CHALLENGE))
    assert (day(c, today(-1))["status"], c["streak"]) == ("partial", 1)


def test_hard_restarts_after_a_miss(thomas):
    challenge(thomas, startDate=today(-4), mode="Hard")
    for offset in (-4, -3, -1, 0):
        log(thomas, today(offset))
    c = ok(thomas.get(CHALLENGE))
    assert (c["restarts"], c["day"], c["streak"], c["endDate"]) == (1, 2, 2, today(-1 + 74))


# ── Weekly photos ────────────────────────────────────────────────────────────

def test_a_weekly_photo_is_the_owners_alone(thomas, helena):
    challenge(thomas)
    f = made(thomas.post("/api/v1/files", files={"file": ("week1.png", PNG, "image/png")}))
    photo = ok(thomas.put(f"{CHALLENGE}/photos/1", json={"fileId": f["id"]}))
    assert (photo["week"], photo["uploaded"], photo["file"]["id"]) == (1, True, f["id"])
    assert ok(thomas.get(CHALLENGE))["weeklyPhotos"][0]["uploaded"] is True
    assert thomas.get(f["url"]).status_code == 200
    assert helena.get(f["url"]).status_code == 404
    again = made(thomas.post("/api/v1/files", files={"file": ("week1b.png", PNG, "image/png")}))
    ok(thomas.put(f"{CHALLENGE}/photos/1", json={"fileId": again["id"]}))
    assert thomas.get(f["url"]).status_code == 404  # the photo it replaced is gone
    assert thomas.delete(f"{CHALLENGE}/photos/1").status_code == 204
    assert thomas.get(again["url"]).status_code == 404
    assert thomas.put(f"{CHALLENGE}/photos/12", json={"fileId": again["id"]}).status_code == 404  # 75 days: 11 weeks


# ── Grooming, habits, journal ────────────────────────────────────────────────

def test_grooming_items_are_the_owners(thomas, helena):
    item = made(thomas.post(GROOMING, json={"kind": "appointment", "title": "Facial", "date": "2027-01-20", "time": "11:00", "place": "Kochi"}))
    assert (item["done"], item["visibility"], item["time"]) == (False, "visible", "11:00")
    assert ok(thomas.patch(f"{GROOMING}/{item['id']}", json={"done": True}))["done"] is True
    assert ok(helena.get(GROOMING)) == []
    assert helena.patch(f"{GROOMING}/{item['id']}", json={"done": False}).status_code == 404
    assert helena.delete(f"{GROOMING}/{item['id']}").status_code == 404
    assert thomas.delete(f"{GROOMING}/{item['id']}").status_code == 204
    assert ok(thomas.get(GROOMING)) == []


def test_a_habit_is_logged_and_keeps_a_streak(thomas, helena):
    h = made(thomas.post(HABITS, json={"title": "Stretch", "cadence": "daily", "startDate": today(-3)}))
    for offset in (-2, -1, 0):
        ok(thomas.put(f"{HABITS}/{h['id']}/history/{today(offset)}", json={"done": True}))
    got = next(x for x in ok(thomas.get(HABITS)) if x["id"] == h["id"])
    assert got["streak"] == 3 and {e["date"] for e in got["history"] if e["done"]} == {today(-2), today(-1), today()}
    assert ok(thomas.put(f"{HABITS}/{h['id']}/history/{today()}", json={"done": False}))["streak"] == 2
    assert thomas.put(f"{HABITS}/{h['id']}/history/{today(1)}", json={"done": True}).status_code == 400
    assert ok(helena.get(HABITS)) == []
    assert helena.put(f"{HABITS}/{h['id']}/history/{today()}", json={"done": True}).status_code == 404


def test_the_journal_never_leaves_its_owner(thomas, helena):
    e = made(thomas.post(JOURNAL, json={"text": "Booked the church today."}))
    assert e["date"] == today()
    assert ok(thomas.patch(f"{JOURNAL}/{e['id']}", json={"text": "Booked St. Mary's."}))["text"] == "Booked St. Mary's."
    assert ok(helena.get(JOURNAL)) == []
    assert helena.patch(f"{JOURNAL}/{e['id']}", json={"text": "x"}).status_code == 404
    assert helena.delete(f"{JOURNAL}/{e['id']}").status_code == 404
    assert "journal" not in ok(helena.get(STATUS))


# ── Partner status ───────────────────────────────────────────────────────────

def test_the_partner_sees_rings_and_streaks_only(thomas, helena):
    challenge(thomas, startDate=today(-1), mode="Steady")
    made(thomas.post(f"{CHALLENGE}/rules", json={"label": "Secret rule"}))
    log(thomas, today(-1), note="private note")
    rules = ok(thomas.get(CHALLENGE))["rules"]
    first = next(r for r in rules if r["kind"] == "check")
    ok(thomas.put(f"{CHALLENGE}/days/{today()}", json={"done": {first["id"]: True}, "waterMl": 2500}))
    s = ok(helena.get(STATUS))
    assert set(s["challenge"]) == {"day", "length", "doneToday", "totalToday", "streak", "jointStreak"}
    assert (s["challenge"]["day"], s["challenge"]["doneToday"], s["challenge"]["totalToday"], s["challenge"]["streak"]) == (2, 2, 4, 1)
    assert s["challenge"]["jointStreak"] == 0
    assert "Secret" not in str(s) and "private note" not in str(s) and "Steady" not in str(s)


def test_the_joint_streak_counts_days_both_kept(thomas, helena):
    for browser in (thomas, helena):
        challenge(browser, startDate=today(-2))
        for offset in (-2, -1):
            log(browser, today(offset))
    log(thomas, today())
    assert ok(helena.get(STATUS))["challenge"]["jointStreak"] == 2
    log(helena, today())
    assert ok(thomas.get(STATUS))["challenge"]["jointStreak"] == 3


def test_no_challenge_shows_as_null_and_reading_status_starts_none(thomas, helena):
    assert ok(helena.get(STATUS))["challenge"] is None
    assert ok(helena.get(STATUS))["challenge"] is None


def test_private_grooming_and_habits_count_in_status_too(thomas, helena):
    made(thomas.post(GROOMING, json={"kind": "routine", "title": "Skin care", "done": True}))
    made(thomas.post(GROOMING, json={"kind": "routine", "title": "Hair"}))
    made(thomas.post(GROOMING, json={"kind": "routine", "title": "Secret", "visibility": "private", "done": True}))
    h = made(thomas.post(HABITS, json={"title": "Walk", "cadence": "daily"}))
    made(thomas.post(HABITS, json={"title": "Private", "cadence": "daily", "visibility": "private"}))
    made(thomas.post(HABITS, json={"title": "Read", "cadence": "weekly"}))
    ok(thomas.put(f"{HABITS}/{h['id']}/history/{today()}", json={"done": True}))
    s = ok(helena.get(STATUS))
    assert s["grooming"] == {"done": 2, "total": 3}
    assert s["habits"] == {"doneToday": 1, "total": 3}
    assert "Skin" not in str(s) and "Walk" not in str(s) and "Secret" not in str(s)


def test_nothing_at_all_shows_as_null(thomas, helena):
    s = ok(helena.get(STATUS))
    assert (s["grooming"], s["habits"]) == (None, None)
    made(thomas.post(GROOMING, json={"kind": "routine", "title": "Secret", "visibility": "private"}))
    made(thomas.post(HABITS, json={"title": "Private", "cadence": "daily", "visibility": "private"}))
    s = ok(helena.get(STATUS))
    assert (s["grooming"], s["habits"]) == ({"done": 0, "total": 1}, {"doneToday": 0, "total": 1})


# ── Nobody else ──────────────────────────────────────────────────────────────

def test_coordinators_and_helpers_have_no_my_space(amma, jerin):
    for browser in (amma, jerin):
        for path in (CHALLENGE, GROOMING, HABITS, JOURNAL):
            assert browser.get(path).status_code == 403


def test_the_partners_challenge_is_out_of_reach(thomas, helena):
    challenge(thomas)
    rule = made(thomas.post(f"{CHALLENGE}/rules", json={"label": "No sugar"}))
    challenge(helena)
    assert helena.patch(f"{CHALLENGE}/rules/{rule['id']}", json={"label": "x"}).status_code == 404
    assert helena.delete(f"{CHALLENGE}/rules/{rule['id']}").status_code == 404
    assert helena.put(f"{CHALLENGE}/days/{today()}", json={"done": {rule["id"]: True}}).status_code == 400


def test_a_new_rule_counts_only_from_the_day_it_was_added(thomas):
    challenge(thomas, startDate=today(-2))
    for offset in (-2, -1, 0):
        log(thomas, today(offset))
    made(thomas.post(f"{CHALLENGE}/rules", json={"label": "No sugar"}))
    c = ok(thomas.get(CHALLENGE))
    assert [day(c, today(o))["status"] for o in (-2, -1, 0)] == ["done", "done", "today"]
    assert (c["streak"], c["best"]) == (2, 2)


def test_a_finished_challenge_keeps_its_last_day_and_streak(thomas):
    challenge(thomas, startDate=today(-9), length=7)
    for offset in range(-9, -2):
        log(thomas, today(offset))
    c = ok(thomas.get(CHALLENGE))
    assert (c["day"], c["streak"], c["best"]) == (7, 7, 7)
