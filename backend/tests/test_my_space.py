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
def joel(api, google):
    browser = api()
    sign_in(browser, google, "joel@example.com", "Joel Maruthodi")
    return browser


@pytest.fixture
def tara(api, google, joel):
    return join(api, google, joel, "tara@example.com", "Tara Joel", "partner")


@pytest.fixture
def susan(api, google, joel):
    return join(api, google, joel, "susan@example.com", "Mary Karott", "coordinator", scope={"sides": ["bride"]})


@pytest.fixture
def nevin(api, google, joel):
    return join(api, google, joel, "nevin@example.com", "Nevin", "helper")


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

def test_a_challenge_starts_with_three_locked_rules(joel):
    c = challenge(joel)
    assert (c["startDate"], c["length"], c["mode"], c["day"], c["waterTargetMl"]) == (today(), 75, "Flexible", 1, 2500)
    mandatory = [r for r in c["rules"] if r["mandatory"]]
    assert sorted(r["kind"] for r in mandatory) == ["check", "check", "water"]
    for r in mandatory:
        assert joel.patch(f"{CHALLENGE}/rules/{r['id']}", json={"label": "Nap"}).status_code == 409
        assert joel.delete(f"{CHALLENGE}/rules/{r['id']}").status_code == 409
    assert len(ok(joel.get(CHALLENGE))["rules"]) == 3


def test_your_own_rules_are_yours_to_change(joel):
    challenge(joel)
    rule = made(joel.post(f"{CHALLENGE}/rules", json={"label": "No sugar", "mandatory": True}))
    assert (rule["label"], rule["kind"], rule["mandatory"]) == ("No sugar", "check", False)
    assert ok(joel.patch(f"{CHALLENGE}/rules/{rule['id']}", json={"detail": "Not even chai"}))["detail"] == "Not even chai"
    assert joel.delete(f"{CHALLENGE}/rules/{rule['id']}").status_code == 204
    assert len(ok(joel.get(CHALLENGE))["rules"]) == 3


def test_mode_length_and_start_can_change(joel):
    c = challenge(joel, mode="Steady", length=30, startDate=today(-9), name="Before the wedding")
    assert (c["mode"], c["length"], c["day"], c["name"], c["endDate"]) == ("Steady", 30, 10, "Before the wedding", today(20))
    assert len(c["log"]) == 30
    # Nine days unlogged: the first three are grace, then grace runs out.
    assert [d["status"] for d in c["log"][:10]] == ["grace"] * 3 + ["missed"] * 6 + ["today"]
    assert c["graceLeft"] == 0


# ── Days ─────────────────────────────────────────────────────────────────────

def test_a_day_is_logged_and_read_back(joel):
    challenge(joel)
    d = log(joel, today(), water=2600, weightKg=78.5, note="Long walk")
    assert (d["status"], d["waterMl"], d["weightKg"], d["note"]) == ("done", 2600, 78.5, "Long walk")
    water = next(r for r in ok(joel.get(CHALLENGE))["rules"] if r["kind"] == "water")
    assert d["done"][water["id"]] is True  # water is done by the amount, not the tick
    assert ok(joel.get(f"{CHALLENGE}/days/{today()}"))["note"] == "Long walk"
    assert log(joel, today(), water=1000)["status"] == "today"


def test_only_days_of_the_challenge_up_to_today_are_logged(joel):
    challenge(joel, startDate=today(-2))
    assert joel.put(f"{CHALLENGE}/days/{today(1)}", json={"waterMl": 0}).status_code == 409
    assert joel.put(f"{CHALLENGE}/days/{today(-3)}", json={"waterMl": 0}).status_code == 409
    assert joel.get(f"{CHALLENGE}/days/{today(-3)}").status_code == 404
    assert ok(joel.get(f"{CHALLENGE}/days/{today(-2)}"))["status"] == "missed"
    assert joel.put(f"{CHALLENGE}/days/{today()}", json={"done": {"not-a-rule": True}}).status_code == 400


def test_flexible_carries_on_after_a_miss(joel):
    challenge(joel, startDate=today(-4))
    for offset in (-4, -3, -1, 0):
        log(joel, today(offset))
    log(joel, today(-2), done=False, water=0)
    c = ok(joel.get(CHALLENGE))
    assert [day(c, today(o))["status"] for o in range(-4, 2)] == ["done", "done", "missed", "done", "done", "future"]
    assert (c["streak"], c["best"], c["restarts"], c["day"]) == (2, 2, 0, 5)


def test_steady_spends_a_grace_day_on_a_miss(joel):
    challenge(joel, startDate=today(-4), mode="Steady")
    for offset in (-4, -3, -1, 0):
        log(joel, today(offset))
    c = ok(joel.get(CHALLENGE))
    assert day(c, today(-2))["status"] == "grace"
    assert (c["streak"], c["best"], c["graceLeft"]) == (5, 5, 2)


def test_a_partly_done_day_is_partial_and_breaks_the_streak(joel):
    challenge(joel, startDate=today(-1))
    log(joel, today(-1), water=500)
    log(joel, today())
    c = ok(joel.get(CHALLENGE))
    assert (day(c, today(-1))["status"], c["streak"]) == ("partial", 1)


def test_hard_restarts_after_a_miss(joel):
    challenge(joel, startDate=today(-4), mode="Hard")
    for offset in (-4, -3, -1, 0):
        log(joel, today(offset))
    c = ok(joel.get(CHALLENGE))
    assert (c["restarts"], c["day"], c["streak"], c["endDate"]) == (1, 2, 2, today(-1 + 74))


# ── Weekly photos ────────────────────────────────────────────────────────────

def test_a_weekly_photo_is_the_owners_alone(joel, tara):
    challenge(joel)
    f = made(joel.post("/api/v1/files", files={"file": ("week1.png", PNG, "image/png")}))
    photo = ok(joel.put(f"{CHALLENGE}/photos/1", json={"fileId": f["id"]}))
    assert (photo["week"], photo["uploaded"], photo["file"]["id"]) == (1, True, f["id"])
    assert ok(joel.get(CHALLENGE))["weeklyPhotos"][0]["uploaded"] is True
    assert joel.get(f["url"]).status_code == 200
    assert tara.get(f["url"]).status_code == 404
    again = made(joel.post("/api/v1/files", files={"file": ("week1b.png", PNG, "image/png")}))
    ok(joel.put(f"{CHALLENGE}/photos/1", json={"fileId": again["id"]}))
    assert joel.get(f["url"]).status_code == 404  # the photo it replaced is gone
    assert joel.delete(f"{CHALLENGE}/photos/1").status_code == 204
    assert joel.get(again["url"]).status_code == 404
    assert joel.put(f"{CHALLENGE}/photos/12", json={"fileId": again["id"]}).status_code == 404  # 75 days: 11 weeks


# ── Grooming, habits, journal ────────────────────────────────────────────────

def test_grooming_items_are_the_owners(joel, tara):
    item = made(joel.post(GROOMING, json={"kind": "appointment", "title": "Facial", "date": "2027-01-20", "time": "11:00", "place": "Kochi"}))
    assert (item["done"], item["visibility"], item["time"]) == (False, "visible", "11:00")
    assert ok(joel.patch(f"{GROOMING}/{item['id']}", json={"done": True}))["done"] is True
    assert ok(tara.get(GROOMING)) == []
    assert tara.patch(f"{GROOMING}/{item['id']}", json={"done": False}).status_code == 404
    assert tara.delete(f"{GROOMING}/{item['id']}").status_code == 404
    assert joel.delete(f"{GROOMING}/{item['id']}").status_code == 204
    assert ok(joel.get(GROOMING)) == []


def test_a_habit_is_logged_and_keeps_a_streak(joel, tara):
    h = made(joel.post(HABITS, json={"title": "Stretch", "cadence": "daily", "startDate": today(-3)}))
    for offset in (-2, -1, 0):
        ok(joel.put(f"{HABITS}/{h['id']}/history/{today(offset)}", json={"done": True}))
    got = next(x for x in ok(joel.get(HABITS)) if x["id"] == h["id"])
    assert got["streak"] == 3 and {e["date"] for e in got["history"] if e["done"]} == {today(-2), today(-1), today()}
    assert ok(joel.put(f"{HABITS}/{h['id']}/history/{today()}", json={"done": False}))["streak"] == 2
    assert joel.put(f"{HABITS}/{h['id']}/history/{today(1)}", json={"done": True}).status_code == 400
    assert ok(tara.get(HABITS)) == []
    assert tara.put(f"{HABITS}/{h['id']}/history/{today()}", json={"done": True}).status_code == 404


def test_the_journal_never_leaves_its_owner(joel, tara):
    e = made(joel.post(JOURNAL, json={"text": "Booked the church today."}))
    assert e["date"] == today()
    assert ok(joel.patch(f"{JOURNAL}/{e['id']}", json={"text": "Booked St. Mary's."}))["text"] == "Booked St. Mary's."
    assert ok(tara.get(JOURNAL)) == []
    assert tara.patch(f"{JOURNAL}/{e['id']}", json={"text": "x"}).status_code == 404
    assert tara.delete(f"{JOURNAL}/{e['id']}").status_code == 404
    assert "journal" not in ok(tara.get(STATUS))


# ── Partner status ───────────────────────────────────────────────────────────

def test_the_partner_sees_rings_and_streaks_only(joel, tara):
    challenge(joel, startDate=today(-1), mode="Steady")
    made(joel.post(f"{CHALLENGE}/rules", json={"label": "Secret rule"}))
    log(joel, today(-1), note="private note")
    rules = ok(joel.get(CHALLENGE))["rules"]
    first = next(r for r in rules if r["kind"] == "check")
    ok(joel.put(f"{CHALLENGE}/days/{today()}", json={"done": {first["id"]: True}, "waterMl": 2500}))
    s = ok(tara.get(STATUS))
    assert set(s["challenge"]) == {"day", "length", "doneToday", "totalToday", "streak", "jointStreak"}
    assert (s["challenge"]["day"], s["challenge"]["doneToday"], s["challenge"]["totalToday"], s["challenge"]["streak"]) == (2, 2, 4, 1)
    assert s["challenge"]["jointStreak"] == 0
    assert "Secret" not in str(s) and "private note" not in str(s) and "Steady" not in str(s)


def test_the_joint_streak_counts_days_both_kept(joel, tara):
    for browser in (joel, tara):
        challenge(browser, startDate=today(-2))
        for offset in (-2, -1):
            log(browser, today(offset))
    log(joel, today())
    assert ok(tara.get(STATUS))["challenge"]["jointStreak"] == 2
    log(tara, today())
    assert ok(joel.get(STATUS))["challenge"]["jointStreak"] == 3


def test_no_challenge_shows_as_null_and_reading_status_starts_none(joel, tara):
    assert ok(tara.get(STATUS))["challenge"] is None
    assert ok(tara.get(STATUS))["challenge"] is None


def test_private_grooming_and_habits_count_in_status_too(joel, tara):
    made(joel.post(GROOMING, json={"kind": "routine", "title": "Skin care", "done": True}))
    made(joel.post(GROOMING, json={"kind": "routine", "title": "Hair"}))
    made(joel.post(GROOMING, json={"kind": "routine", "title": "Secret", "visibility": "private", "done": True}))
    h = made(joel.post(HABITS, json={"title": "Walk", "cadence": "daily"}))
    made(joel.post(HABITS, json={"title": "Private", "cadence": "daily", "visibility": "private"}))
    made(joel.post(HABITS, json={"title": "Read", "cadence": "weekly"}))
    ok(joel.put(f"{HABITS}/{h['id']}/history/{today()}", json={"done": True}))
    s = ok(tara.get(STATUS))
    assert s["grooming"] == {"done": 2, "total": 3}
    assert s["habits"] == {"doneToday": 1, "total": 3}
    assert "Skin" not in str(s) and "Walk" not in str(s) and "Secret" not in str(s)


def test_nothing_at_all_shows_as_null(joel, tara):
    s = ok(tara.get(STATUS))
    assert (s["grooming"], s["habits"]) == (None, None)
    made(joel.post(GROOMING, json={"kind": "routine", "title": "Secret", "visibility": "private"}))
    made(joel.post(HABITS, json={"title": "Private", "cadence": "daily", "visibility": "private"}))
    s = ok(tara.get(STATUS))
    assert (s["grooming"], s["habits"]) == ({"done": 0, "total": 1}, {"doneToday": 0, "total": 1})


# ── Nobody else ──────────────────────────────────────────────────────────────

def test_coordinators_and_helpers_have_no_my_space(susan, nevin):
    for browser in (susan, nevin):
        for path in (CHALLENGE, GROOMING, HABITS, JOURNAL):
            assert browser.get(path).status_code == 403


def test_the_partners_challenge_is_out_of_reach(joel, tara):
    challenge(joel)
    rule = made(joel.post(f"{CHALLENGE}/rules", json={"label": "No sugar"}))
    challenge(tara)
    assert tara.patch(f"{CHALLENGE}/rules/{rule['id']}", json={"label": "x"}).status_code == 404
    assert tara.delete(f"{CHALLENGE}/rules/{rule['id']}").status_code == 404
    assert tara.put(f"{CHALLENGE}/days/{today()}", json={"done": {rule["id"]: True}}).status_code == 400


def test_a_new_rule_counts_only_from_the_day_it_was_added(joel):
    challenge(joel, startDate=today(-2))
    for offset in (-2, -1, 0):
        log(joel, today(offset))
    made(joel.post(f"{CHALLENGE}/rules", json={"label": "No sugar"}))
    c = ok(joel.get(CHALLENGE))
    assert [day(c, today(o))["status"] for o in (-2, -1, 0)] == ["done", "done", "today"]
    assert (c["streak"], c["best"]) == (2, 2)


def test_a_finished_challenge_keeps_its_last_day_and_streak(joel):
    challenge(joel, startDate=today(-9), length=7)
    for offset in range(-9, -2):
        log(joel, today(offset))
    c = ok(joel.get(CHALLENGE))
    assert (c["day"], c["streak"], c["best"]) == (7, 7, 7)
