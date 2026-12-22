"""Who a Partner's email alerts go to (#64, #70): the people they add confirm
first, can stop at any time without signing in, never hear of a surprise, and
no one address's trouble touches another's. Resend is test_alerts.py's fake."""

import asyncio
import dataclasses
import datetime as dt
import json
import logging
import re

import pytest

from conftest import UNREACHABLE_DATABASE_URL, sign_in
from forever_api import alert_recipients, alerts
from forever_api.config import AlertsConfig, GoogleConfig, Settings
from forever_api.ids import IST, new_token
from forever_api.ratelimit import MemoryRateLimiter
from test_alerts import (  # noqa: F401 (fixtures)
    ALERTS, HANGS, LOST, OFF, TODAY, amma, day, helena, jerin, me, morning, no_waiting, ok, payment, resend, rows,
    shop, task, thomas, turn_on, wedding,
)

RECIPIENTS = f"{ALERTS}/recipients"
MUM = "mum@example.com"


@pytest.fixture(autouse=True)
def clock(monkeypatch):
    """07:00 unless a test says otherwise: this morning's email is still to come."""
    def at(hour):
        monkeypatch.setattr(alert_recipients, "_now", lambda: dt.datetime.combine(TODAY, dt.time(hour), IST))
    at(7)
    return at


@pytest.fixture
def later(clock):
    """After this morning's email."""
    return lambda: clock(9)


def add(browser, name="Mum", email=MUM, status=201):
    response = browser.post(RECIPIENTS, json={"name": name, "email": email})
    assert response.status_code == status, response.text
    return response.json()


def links(email, kind):
    """The path of a link in an email, the same in its HTML and its text."""
    found = set(re.findall(rf"https://forever\.example(/api/v1/alerts/{kind}/[\w-]+)", email["text"]))
    assert found and found == set(re.findall(rf"https://forever\.example(/api/v1/alerts/{kind}/[\w-]+)", email["html"]))
    [path] = found
    return path


@pytest.fixture
def settings_overrides(resend):  # noqa: F811
    return {
        "alerts": AlertsConfig(resend_api_key="re_test", sender="Forever <alerts@example.com>"), "fetch_json": resend.fetch_json,
        "google": GoogleConfig("client-id", "client-secret", "https://forever.example/api/v1/auth/google/callback"),
    }


@pytest.fixture
def morning(migrated_database_url, settings_overrides):  # noqa: F811
    """Runs the job at 08:00 IST, `n` days from today. Returns how many emails it sent."""
    settings = Settings(database_url=migrated_database_url, version="t", **settings_overrides)

    def run(n=0, hour=8, **changes):
        now = dt.datetime.combine(TODAY + dt.timedelta(days=n), dt.time(hour), IST)
        return asyncio.run(alerts.run(dataclasses.replace(settings, **changes), now))
    return run


@pytest.fixture
def anyone(api):
    """A browser nobody is signed in with."""
    return api()


@pytest.fixture
def confirmed(resend, anyone):  # noqa: F811
    """Adds someone and presses the button in their email."""
    def go(browser, name="Mum", email=MUM):
        made = add(browser, name, email)
        assert anyone.post(links(resend.to(email)[-1], "confirm")).status_code == 200
        return made
    return go


def state(browser, recipient):
    return next(r for r in ok(browser.get(ALERTS))["recipients"] if r["id"] == recipient["id"])["state"]


def age(database_url, minutes):
    rows(database_url, f"UPDATE alert_confirmations SET asked_at = asked_at - interval '{minutes} minutes'")


# ── Adding ───────────────────────────────────────────────────────────────────

def test_someone_added_is_asked_once_and_gets_nothing_until_they_confirm(thomas, morning, resend, anyone):  # noqa: F811
    task(thomas, "Book the choir", 7)
    turn_on(thomas, task=[7])
    made = add(thomas, "  Amma \n Mary ", " Mum@Example.com ")

    assert (made["name"], made["email"], made["state"], made["paused"]) == ("Amma Mary", MUM, "waiting", False)
    expires = dt.datetime.fromisoformat(made["confirmBy"]) - dt.datetime.now(dt.UTC)
    assert dt.timedelta(days=6, hours=23) < expires <= dt.timedelta(days=7)
    assert ok(thomas.get(ALERTS))["recipients"] == [made]
    assert morning() == 1
    assert len(resend.to(MUM)) == 1 and len(resend.to("thomas@example.com")) == 1


def test_the_confirmation_says_who_and_nothing_of_the_plan(thomas, resend):  # noqa: F811
    ok(thomas.patch("/api/v1/workspace", json={"place": "Kottayam", "tagline": "Secret tagline"}))
    task(thomas, "Book the choir", 1)
    add(thomas, "Amma")

    email = resend.to(MUM)[0]
    assert email["subject"] == "Please confirm your address for email alerts"
    assert "Hi Amma," in email["text"] and "Hi Amma," in email["html"]
    assert "Thomas Varghese would like you to get their email alerts" in email["text"]
    assert not [t for t in ("choir", "Kottayam", "tagline", str(TODAY.year), "thomas@") if t in email["text"] + email["html"]]


def test_names_cannot_put_a_link_or_a_header_in_an_email(thomas, resend, migrated_database_url):  # noqa: F811
    ok(thomas.patch(f"/api/v1/members/{me(thomas)}", json={"name": "Win at https://evil.example/x\r\nBcc: a@b.com <b>now</b>"}))
    add(thomas, "Dr.Mary & www.evil.com")

    [email] = resend.to(MUM)
    everything = email["html"] + email["text"]
    assert "evil.example" not in everything and "evil.com" not in everything and "b.com" not in everything
    assert "<b>" not in everything and "&lt;b" not in everything
    assert "Hi Dr. Mary & www. evil. com," in email["text"] and "Hi Dr. Mary &amp; www. evil. com," in email["html"]
    assert "Bcc" not in email["subject"] and "\nBcc" not in email["text"]


@pytest.mark.parametrize("name", ["", "   ", "x" * 61, "<b>Amma</b>", "http://evil.example", "a@b.com", "x\x00y", "\u202egnp", None, 5])
def test_names_that_are_not_names_are_refused(thomas, resend, name):  # noqa: F811
    assert thomas.post(RECIPIENTS, json={"name": name, "email": MUM}).status_code == 400
    assert resend.calls == []


@pytest.mark.parametrize("name", ["Fr. Joseph", "K.M. Joseph", "D'Souza-Pillai", "അമ്മ", "ചേച്ചി‌", "Amma ❤"])
def test_ordinary_names_are_kept_as_typed(thomas, name):  # noqa: F811
    assert add(thomas, name)["name"] == name


@pytest.mark.parametrize("email", [
    "", "amma", "a@b", "a b@example.com", "Amma <a@example.com>", "a@example.com,b@example.com", "a@example.com\nBcc: b@example.com",
    "<a@example.com>", '"a"@example.com', "a..b@example.com", ".a@example.com", "a@-example.com", "a@example..com", "a@example.c",
    "a@b@example.com", "a" * 65 + "@example.com", "a@" + "b" * 250 + ".com", "ä@example.com", None,
])
def test_only_one_plain_address_is_taken(thomas, resend, email):  # noqa: F811
    made = add(thomas, email="first@example.com")
    assert thomas.post(RECIPIENTS, json={"name": "Amma", "email": email}).status_code == 400
    assert thomas.patch(f"{RECIPIENTS}/{made['id']}", json={"email": email}).status_code == 400
    assert len(resend.calls) == 1


@pytest.mark.parametrize("email", ["first.last+wedding@mail.example.co.in", "o'neil_1@ex-ample.com"])
def test_unusual_but_real_addresses_are_taken(thomas, email):  # noqa: F811
    assert add(thomas, email=email)["email"] == email


def test_at_most_five_none_twice_and_not_ones_own(thomas, helena):  # noqa: F811
    assert add(thomas, email="THOMAS@example.com", status=409)["type"] == "/problems/own-address"
    first = add(thomas)
    assert add(thomas, "Again", "MUM@example.com", 409)["type"] == "/problems/duplicate-recipient"
    others = [add(thomas, f"P {n}", f"p{n}@example.com") for n in range(4)]
    assert add(thomas, "Sixth", "six@example.com", 409)["type"] == "/problems/recipient-limit"
    for email, problem in ((MUM, "duplicate-recipient"), ("thomas@example.com", "own-address")):
        response = thomas.patch(f"{RECIPIENTS}/{others[0]['id']}", json={"email": email})
        assert response.status_code == 409 and response.json()["type"] == f"/problems/{problem}"

    add(helena, "My mother", MUM)  # each Partner has their own list
    assert thomas.delete(f"{RECIPIENTS}/{first['id']}").status_code == 204
    assert thomas.delete(f"{RECIPIENTS}/{first['id']}").status_code == 404
    add(thomas, "Sixth", "six@example.com")


def test_only_partners_add_people_and_only_to_their_own_list(thomas, helena, amma, jerin, resend):  # noqa: F811
    made = add(thomas)
    url = f"{RECIPIENTS}/{made['id']}"
    for browser, status in ((amma, 403), (jerin, 403), (helena, 404)):
        if status == 403:
            add(browser, status=403)
            assert browser.put(ALERTS, json={"enabled": True, "days": OFF, "toSelf": False}).status_code == 403
        assert browser.patch(url, json={"paused": True}).status_code == status
        assert browser.delete(url).status_code == status
        assert browser.post(f"{url}/confirmation").status_code == status
        assert ok(browser.get(ALERTS))["recipients"] == [] and ok(browser.get(ALERTS))["toSelf"] is True
    assert len(resend.calls) == 1
    assert ok(thomas.get(ALERTS))["recipients"] == [made]


def test_recipients_need_a_session(anyone):
    assert anyone.post(RECIPIENTS, json={"name": "A", "email": MUM}).status_code == 401
    assert anyone.patch(f"{RECIPIENTS}/x", json={"paused": True}).status_code == 401
    assert anyone.delete(f"{RECIPIENTS}/x").status_code == 401
    assert anyone.post(f"{RECIPIENTS}/x/confirmation").status_code == 401


# ── Confirming ───────────────────────────────────────────────────────────────

def test_opening_the_link_changes_nothing_and_the_button_confirms(thomas, resend, anyone, migrated_database_url):  # noqa: F811
    made = add(thomas)
    path = links(resend.to(MUM)[0], "confirm")
    token = path.rsplit("/", 1)[1]
    assert token not in json.dumps([dict(r) for r in rows(migrated_database_url, "SELECT * FROM alert_recipients")], default=str)

    for _ in range(3):  # scanners
        shown = anyone.get(path)
        assert shown.status_code == 200 and "Thomas Varghese" in shown.text and MUM in shown.text and '<form method="post">' in shown.text
        assert shown.headers["cache-control"] == "no-store"
    assert state(thomas, made) == "waiting"

    done = anyone.post(path)
    assert done.status_code == 200 and "confirmed" in done.text
    assert state(thomas, made) == "receiving"
    assert ok(thomas.get(ALERTS))["recipients"][0]["confirmBy"] is None


def test_unknown_expired_and_used_links_get_the_same_answer(thomas, resend, anyone, migrated_database_url):  # noqa: F811
    add(thomas)
    used = links(resend.to(MUM)[0], "confirm")
    anyone.post(used)
    late = add(thomas, "Late", "late@example.com")
    expired = links(resend.to("late@example.com")[0], "confirm")
    rows(migrated_database_url, "UPDATE alert_recipients SET confirm_expires_at = now() - interval '1 second' WHERE id = $1", late["id"])

    paths = [used, expired, f"/api/v1/alerts/confirm/{new_token()}", "/api/v1/alerts/confirm/nonsense"]
    answers = {(r.status_code, r.text) for path in paths for r in (anyone.get(path), anyone.post(path))}
    assert len(answers) == 1 and answers.pop()[0] == 410
    assert state(thomas, late) == "waiting"


def test_a_removed_or_changed_address_cannot_confirm(thomas, resend, anyone):  # noqa: F811
    gone, moved = add(thomas), add(thomas, "Appa", "appa@example.com")
    ok(thomas.delete(f"{RECIPIENTS}/{gone['id']}"))
    ok(thomas.patch(f"{RECIPIENTS}/{moved['id']}", json={"email": "appa2@example.com"}))

    for address in (MUM, "appa@example.com"):
        assert anyone.post(links(resend.to(address)[0], "confirm")).status_code == 410
    assert anyone.post(links(resend.to("appa2@example.com")[0], "confirm")).status_code == 200


def test_the_pages_escape_names(thomas, resend, anyone):  # noqa: F811
    add(thomas)
    ok(thomas.patch(f"/api/v1/members/{me(thomas)}", json={"name": "<script>x</script>"}))
    assert "<script>" not in anyone.get(links(resend.to(MUM)[0], "confirm")).text


def test_a_link_that_cannot_be_one_costs_no_query():
    from fastapi.testclient import TestClient

    from forever_api.app import create_app
    browser = TestClient(create_app(lambda _r: Settings(database_url=UNREACHABLE_DATABASE_URL, version="t")))
    for kind, status in (("confirm", 410), ("unsubscribe", 200)):
        assert browser.get(f"/api/v1/alerts/{kind}/short").status_code == status
        assert browser.post(f"/api/v1/alerts/{kind}/short").status_code == status


@pytest.mark.parametrize("kind", ["confirm", "unsubscribe"])
def test_a_link_that_fails_leaves_no_token_in_the_logs(kind, caplog):
    from fastapi.testclient import TestClient

    from forever_api.app import create_app
    browser = TestClient(create_app(lambda _r: Settings(database_url=UNREACHABLE_DATABASE_URL, version="t")), raise_server_exceptions=False)
    token = new_token()
    with caplog.at_level(logging.INFO, logger="forever_api"):
        assert browser.post(f"/api/v1/alerts/{kind}/{token}").status_code >= 500
    logged = [r.getMessage() for r in caplog.records if r.name == "forever_api"]
    assert f"/api/v1/alerts/{kind}/{{token}}" in "".join(logged) and token not in "".join(logged)


class TestLimited:
    @pytest.fixture
    def settings_overrides(self):
        return {"rate_limit": MemoryRateLimiter({"feed": 2}, clock=lambda: 0.0)}

    def test_opening_links_is_limited_by_ip(self, anyone):
        path = f"/api/v1/alerts/confirm/{new_token()}"
        assert [anyone.get(path).status_code for _ in range(3)] == [410, 410, 429]
        assert anyone.post(path).status_code == 410  # a write, with its own limit


# ── Limits on confirmation emails ────────────────────────────────────────────

def test_a_new_confirmation_waits_and_replaces_the_one_before(thomas, resend, anyone, migrated_database_url):  # noqa: F811
    made = add(thomas)
    url = f"{RECIPIENTS}/{made['id']}/confirmation"
    soon = thomas.post(url)
    assert soon.status_code == 429 and 0 < int(soon.headers["Retry-After"]) <= 601 and "minutes" in soon.json()["title"]
    age(migrated_database_url, 11)
    assert ok(thomas.post(url))["state"] == "waiting"

    first, second = (links(e, "confirm") for e in resend.to(MUM))
    assert first != second
    assert anyone.post(first).status_code == 410
    assert anyone.post(second).status_code == 200
    age(migrated_database_url, 11)
    again = thomas.post(url)
    assert again.status_code == 409 and again.json()["type"] == "/problems/already-confirmed"


def test_adding_and_removing_does_not_get_round_the_limits(thomas, resend, migrated_database_url):  # noqa: F811
    for n in range(3):
        made = add(thomas)
        ok(thomas.delete(f"{RECIPIENTS}/{made['id']}"))
        if n < 2:
            add(thomas, status=429)  # straight away
        age(migrated_database_url, 11)
    assert add(thomas, status=409)["type"] == "/problems/asked-enough"
    other = add(thomas, "Other", "other-1@example.com")
    assert thomas.patch(f"{RECIPIENTS}/{other['id']}", json={"email": MUM, "name": "Changed"}).status_code == 409
    [kept] = ok(thomas.get(ALERTS))["recipients"]
    assert (kept["email"], kept["name"]) == ("other-1@example.com", "Other")  # all or nothing
    assert len(resend.to(MUM)) == 3


def test_an_address_that_never_answers_is_asked_three_times_ever(thomas, helena, resend, anyone, migrated_database_url):  # noqa: F811
    made = add(thomas)
    url = f"{RECIPIENTS}/{made['id']}/confirmation"
    for _ in range(2):
        age(migrated_database_url, 24 * 60)
        ok(thomas.post(url))
    age(migrated_database_url, 100 * 24 * 60)
    refused = thomas.post(url)
    assert refused.status_code == 409 and refused.json()["type"] == "/problems/asked-enough" and "3 times" in refused.json()["title"]
    add(helena, status=409)  # nor by the other Partner
    assert len(resend.to(MUM)) == 3
    assert "at most 3 times" in resend.to(MUM)[0]["text"] and "nothing more is sent" not in resend.to(MUM)[0]["text"]

    # The last link still works, and saying yes ends the count.
    path = links(resend.to(MUM)[-1], "confirm")
    assert anyone.post(path).status_code == 200
    add(helena)


def test_emails_that_never_went_out_do_not_use_up_the_three(thomas, resend, migrated_database_url):  # noqa: F811
    resend.answers[MUM] = [(422, {"name": "validation_error"})] * 5
    made = add(thomas)
    for _ in range(4):
        assert thomas.post(f"{RECIPIENTS}/{made['id']}/confirmation").status_code == 502
    ok(thomas.post(f"{RECIPIENTS}/{made['id']}/confirmation"))


@pytest.mark.parametrize("first, again", [("mum+1@example.com", "mum+2@example.com"), ("m.um+1@gmail.com", "mu.m@googlemail.com")])
def test_spellings_of_one_inbox_share_its_limits(thomas, first, again):  # noqa: F811
    made = add(thomas, email=first)
    assert made["email"] == first  # kept as typed
    ok(thomas.delete(f"{RECIPIENTS}/{made['id']}"))
    add(thomas, email=again, status=429)
    add(thomas, email="mum.two@example.com")


def test_a_workspace_sends_only_so_many_a_day(thomas, helena, resend, migrated_database_url):  # noqa: F811
    made = add(thomas, email="p0@example.com")
    for n in range(1, alert_recipients.MOST_FROM_A_WORKSPACE):
        ok(thomas.patch(f"{RECIPIENTS}/{made['id']}", json={"email": f"p{n}@example.com"}))
    assert "tomorrow" in add(helena, status=429)["title"]
    assert thomas.patch(f"{RECIPIENTS}/{made['id']}", json={"email": "more@example.com"}).status_code == 429
    assert len(resend.calls) == alert_recipients.MOST_FROM_A_WORKSPACE
    assert MUM not in str(rows(migrated_database_url, "SELECT * FROM alert_confirmations"))
    age(migrated_database_url, 24 * 60)
    add(helena)  # yesterday's are kept, but not counted against today


def test_two_at_once_pass_no_limit(thomas, resend):  # noqa: F811
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(8) as pool:
        statuses = list(pool.map(lambda n: thomas.post(RECIPIENTS, json={"name": "A", "email": f"p{n}@example.com"}).status_code, range(8)))
    assert sorted(statuses) == [201] * 5 + [409] * 3
    assert len(resend.calls) == 5


def test_a_confirmation_that_could_not_be_sent_can_be_sent_again_at_once(thomas, resend, anyone, caplog):  # noqa: F811
    caplog.set_level(logging.INFO)
    resend.answers[MUM] = [(422, {"name": "validation_error", "message": f"{MUM} is bad"})] * 2
    made = add(thomas)
    assert made["state"] == "waiting" and made["confirmBy"] is None
    url = f"{RECIPIENTS}/{made['id']}/confirmation"
    refused = thomas.post(url)
    assert refused.status_code == 502 and refused.json()["type"] == "/problems/email-failed"
    assert ok(thomas.post(url))["confirmBy"] is not None
    assert anyone.post(links(resend.to(MUM)[0], "confirm")).status_code == 200
    assert "alert_confirmation_failed" in caplog.text and MUM not in caplog.text


class TestNotSetUp:
    @pytest.fixture
    def settings_overrides(self):
        return {}

    def test_people_can_be_listed_ready_but_nobody_is_asked(self, thomas, migrated_database_url):  # noqa: F811
        made = add(thomas)
        assert (made["state"], made["confirmBy"]) == ("waiting", None)
        assert ok(thomas.patch(f"{RECIPIENTS}/{made['id']}", json={"email": "new@example.com"}))["email"] == "new@example.com"
        assert thomas.post(f"{RECIPIENTS}/{made['id']}/confirmation").status_code == 503
        assert rows(migrated_database_url, "SELECT count(*) FROM alert_confirmations")[0][0] == 0


# ── What an added recipient gets ─────────────────────────────────────────────

def test_an_added_recipient_gets_the_partners_dates_greeted_by_name(thomas, morning, resend, confirmed):  # noqa: F811
    confirmed(thomas, "Amma")
    task(thomas, "Book the choir", 7)
    task(thomas, "My errand", 7, visibility="private")
    payment(thomas, "Bloom", 7)
    turn_on(thomas, task=[7], vendor_payment=[7])

    assert morning() == 2
    own, theirs = resend.to("thomas@example.com")[0], resend.to(MUM)[-1]
    assert own["subject"] == theirs["subject"] == "3 dates coming up, the first in 7 days"
    assert "Hi Amma," in theirs["text"] and "Hi Amma," in theirs["html"] and "Hi Thomas," in own["text"]
    assert "These are Thomas Varghese's alerts" in theirs["text"] and "These are" not in own["text"]
    for title in ("Book the choir", "My errand", "Bloom"):
        assert title in own["text"] and title in theirs["text"]
    assert all(len(e["to"]) == 1 for _, e in resend.calls)
    # They may have no place in the app, so the one link stops the emails.
    assert set(re.findall(r'href="([^"]+)"', theirs["html"])) == {"https://forever.example" + links(theirs, "unsubscribe")}
    assert "You turned these emails on" not in theirs["html"]


def test_no_surprise_reaches_an_added_address_even_a_members(thomas, helena, morning, resend, confirmed):  # noqa: F811
    confirmed(thomas)
    confirmed(thomas, "Helena", "helena@example.com")
    shop(thomas, "Necklace", pickupDate=day(1), hiddenFrom=me(helena))
    shop(thomas, "Watch", pickupDate=day(1), hiddenFrom=me(helena), hiddenUntil=day(30))
    turn_on(thomas, shopping=[1])
    assert morning() == 1  # with nothing else due, not even an email
    assert resend.sent[-1]["to"] == ["thomas@example.com"] and "2 dates" in resend.sent[-1]["subject"]

    task(thomas, "Book the choir", 2)
    shop(thomas, "Shoes", pickupDate=day(2))
    turn_on(thomas, shopping=[1], task=[1])
    assert morning(1) == 3
    for address in (MUM, "helena@example.com"):
        email = resend.to(address)[-1]
        assert "2 dates coming up" in email["subject"] and "Shoes" in email["text"]
        assert "Necklace" not in json.dumps(email) and "Watch" not in json.dumps(email)


def test_what_is_hidden_from_the_partner_never_reaches_who_they_add(thomas, helena, morning, resend, confirmed):  # noqa: F811
    confirmed(helena)
    shop(thomas, "Necklace", pickupDate=day(1), hiddenFrom=me(helena))
    shop(thomas, "Told now", pickupDate=day(1), hiddenFrom=me(helena), hiddenUntil=day(0))
    turn_on(helena, shopping=[1])
    assert morning() == 2
    assert "Told now" in resend.to(MUM)[-1]["text"] and "Necklace" not in resend.to(MUM)[-1]["text"]


def test_the_partners_own_address_can_be_left_out(thomas, morning, resend, confirmed):  # noqa: F811
    confirmed(thomas)
    task(thomas, "Book the choir", 7)
    turn_on(thomas, task=[7])
    saved = ok(thomas.put(ALERTS, json={"enabled": True, "days": {**OFF, "task": [7]}, "toSelf": False}))
    assert saved["toSelf"] is False and saved["enabled"] is True
    assert turn_on(thomas, task=[7])["toSelf"] is False  # left out, it stays as it was

    assert morning() == 1
    assert resend.to("thomas@example.com") == [] and len(resend.to(MUM)) == 2


def test_with_alerts_off_nobody_gets_any(thomas, morning, confirmed):  # noqa: F811
    confirmed(thomas)
    task(thomas, "Book the choir", 7)
    assert morning() == 0


def test_someone_who_is_no_longer_a_partner_reaches_only_themselves(thomas, helena, morning, resend, confirmed, anyone):  # noqa: F811
    confirmed(helena)
    waiting = add(helena, "Slow", "slow@example.com")
    ok(helena.put(ALERTS, json={"enabled": True, "days": {**OFF, "task": [7]}, "toSelf": False}))
    task(thomas, "Hers", 7, [helena])
    ok(thomas.patch(f"/api/v1/members/{me(helena)}", json={"role": "helper"}))

    assert morning() == 1
    assert len(resend.to("helena@example.com")) == 1 and len(resend.to(MUM)) == 1
    got = ok(helena.get(ALERTS))
    assert got["toSelf"] is True and got["recipients"] == []
    assert anyone.post(links(resend.to("slow@example.com")[0], "confirm")).status_code == 410
    assert waiting["state"] == "waiting"


def test_who_a_partner_added_is_gone_when_they_stop_being_one(thomas, helena, morning, resend, confirmed, migrated_database_url):  # noqa: F811
    confirmed(helena)
    task(thomas, "Book the choir", 7)
    ok(helena.put(ALERTS, json={"enabled": True, "days": {**OFF, "task": [7]}, "toSelf": False}))
    for role in ("helper", "partner"):
        ok(thomas.patch(f"/api/v1/members/{me(helena)}", json={"role": role}))
    assert rows(migrated_database_url, "SELECT count(*) FROM alert_recipients")[0][0] == 0
    assert ok(helena.get(ALERTS))["toSelf"] is True and ok(helena.get(ALERTS))["recipients"] == []
    assert morning() == 1
    assert len(resend.to("helena@example.com")) == 1 and len(resend.to(MUM)) == 1


def test_whoever_confirms_gets_them_even_if_paused_while_waiting(thomas, resend, anyone):  # noqa: F811
    made = add(thomas)
    ok(thomas.patch(f"{RECIPIENTS}/{made['id']}", json={"paused": True}))
    assert "now come to" in anyone.post(links(resend.to(MUM)[0], "confirm")).text
    assert state(thomas, made) == "receiving"


def test_pausing_stops_and_resuming_starts_from_now(thomas, morning, resend, confirmed, later):  # noqa: F811
    made = confirmed(thomas)
    url = f"{RECIPIENTS}/{made['id']}"
    task(thomas, "Book the choir", 5)
    turn_on(thomas, task=[7, 3])
    assert ok(thomas.patch(url, json={"paused": True}))["state"] == "paused"
    assert morning() == 1
    later()
    assert ok(thomas.patch(url, json={"paused": False, "name": "Amma"}))["state"] == "receiving"

    assert [morning(1), morning(2)] == [0, 2]
    assert "Hi Amma," in resend.to(MUM)[-1]["text"]


def test_whoever_confirms_later_gets_no_backlog_but_all_that_is_new(thomas, morning, resend, confirmed, later):  # noqa: F811
    old = task(thomas, "Old news", 5)
    turn_on(thomas, task=[7, 2])
    assert morning() == 1
    later()
    confirmed(thomas)
    asked = len(resend.to(MUM))
    assert morning(1) == 0

    task(thomas, "Added since", 4)  # within 7 days already: told as the Partner is
    assert morning(1) == 2
    assert "Added since" in resend.to(MUM)[-1]["text"] and "Old news" not in resend.to(MUM)[-1]["text"]
    assert morning(3) == 2  # 2 days before the old one: the next lead
    assert "Old news" in resend.to(MUM)[-1]["text"]
    ok(thomas.patch(f"/api/v1/tasks/{old}", json={"due": day(6)}))
    assert morning(4) == 2  # it moved
    assert len(resend.to(MUM)) == asked + 3


def test_confirming_before_the_morning_email_is_in_time_for_it(thomas, morning, resend, confirmed):  # noqa: F811
    task(thomas, "Today's", 7)
    task(thomas, "Yesterday's", 6)
    turn_on(thomas, task=[7])
    confirmed(thomas)

    assert morning() == 2
    assert "Today's" in resend.to(MUM)[-1]["text"] and "Yesterday's" not in resend.to(MUM)[-1]["text"]


def test_a_new_address_has_to_confirm_and_the_old_one_stops(thomas, morning, resend, confirmed, anyone):  # noqa: F811
    made = confirmed(thomas)
    task(thomas, "Book the choir", 7)
    turn_on(thomas, task=[7, 6, 5])
    assert morning() == 2
    old_link = links(resend.to(MUM)[-1], "unsubscribe")
    changed = ok(thomas.patch(f"{RECIPIENTS}/{made['id']}", json={"email": "new@example.com"}))
    assert changed["state"] == "waiting" and changed["id"] == made["id"]

    assert morning(1) == 1
    anyone.post(links(resend.to("new@example.com")[0], "confirm"))
    anyone.post(old_link)  # no longer theirs to stop
    assert state(thomas, made) == "receiving"
    assert morning(2) == 2
    assert len(resend.to(MUM)) == 2


def test_a_pause_does_not_outlast_the_address_it_was_for(thomas, morning, resend, confirmed, anyone, migrated_database_url):  # noqa: F811
    made = confirmed(thomas)
    url = f"{RECIPIENTS}/{made['id']}"
    turn_on(thomas, task=[7])
    ok(thomas.patch(url, json={"paused": True}))
    ok(thomas.patch(url, json={"email": "new@example.com"}))
    anyone.post(links(resend.to("new@example.com")[-1], "confirm"))
    assert state(thomas, made) == "receiving"  # as the page has just told them
    task(thomas, "Book the choir", 7)
    assert morning() == 2

    ok(thomas.patch(url, json={"paused": True}))
    anyone.post(links(resend.to("new@example.com")[-1], "unsubscribe"))
    age(migrated_database_url, 11)
    ok(thomas.post(f"{url}/confirmation"))
    anyone.post(links(resend.to("new@example.com")[-1], "confirm"))
    assert state(thomas, made) == "receiving"


# ── Unsubscribing ────────────────────────────────────────────────────────────

def test_unsubscribing_works_from_the_mail_app_and_stops_at_once(thomas, morning, resend, confirmed, anyone, migrated_database_url):  # noqa: F811
    made = confirmed(thomas)
    task(thomas, "Book the choir", 7)
    turn_on(thomas, task=[7, 6, 5])
    assert morning() == 2
    email = resend.to(MUM)[-1]
    path = links(email, "unsubscribe")
    assert email["headers"] == {"List-Unsubscribe": f"<https://forever.example{path}>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"}

    assert '<form method="post">' in anyone.get(path).text
    assert state(thomas, made) == "receiving"  # opening it changed nothing
    done = anyone.post(path, content="List-Unsubscribe=One-Click", follow_redirects=False,
                       headers={"Content-Type": "application/x-www-form-urlencoded", "Origin": "https://mail.example"})
    assert done.status_code == 200 and "unsubscribed" in done.text
    assert state(thomas, made) == "unsubscribed"
    assert morning(1) == 1

    # Back only by confirming again: not by unpausing, nor by being removed and added.
    ok(thomas.patch(f"{RECIPIENTS}/{made['id']}", json={"paused": False, "name": "Amma"}))
    assert state(thomas, made) == "unsubscribed" and add(thomas, status=409)
    age(migrated_database_url, 11)
    assert ok(thomas.post(f"{RECIPIENTS}/{made['id']}/confirmation"))["state"] == "unsubscribed"
    assert morning(2) == 1
    anyone.post(links(resend.to(MUM)[-1], "confirm"))
    assert state(thomas, made) == "receiving"
    age(migrated_database_url, 11)
    ok(thomas.delete(f"{RECIPIENTS}/{made['id']}"))
    assert add(thomas)["state"] == "waiting"


def test_every_unsubscribe_link_answers_alike_and_twice_is_fine(thomas, morning, resend, confirmed, anyone):  # noqa: F811
    confirmed(thomas)
    task(thomas, "Book the choir", 7)
    turn_on(thomas, task=[7])
    morning()
    path = links(resend.to(MUM)[-1], "unsubscribe")
    answers = [anyone.post(path), anyone.post(path), anyone.get(path)]
    answers += [r for made_up in (new_token(), "x") for r in (anyone.get(f"/api/v1/alerts/unsubscribe/{made_up}"), anyone.post(f"/api/v1/alerts/unsubscribe/{made_up}"))]
    assert {(r.status_code, r.text) for r in answers} == {(200, answers[0].text)}


def test_unsubscribing_while_the_morning_run_is_under_way_still_counts(thomas, morning, resend, confirmed, anyone, monkeypatch):  # noqa: F811
    confirmed(thomas)
    task(thomas, "Book the choir", 7)
    turn_on(thomas, task=[7])
    dated = alerts.dated

    async def then_unsubscribes(conn, *args):
        found = await dated(conn, *args)
        await conn.execute("UPDATE alert_recipients SET unsubscribed_at = now()")
        return found
    monkeypatch.setattr(alerts, "dated", then_unsubscribes)
    assert morning() == 1
    assert len(resend.to(MUM)) == 1  # the confirmation


# ── One address's trouble is its own ─────────────────────────────────────────

@pytest.mark.parametrize("bad", [MUM, "thomas@example.com"])
def test_a_refused_address_neither_stops_nor_repeats_the_others(thomas, morning, resend, confirmed, bad, caplog):  # noqa: F811
    confirmed(thomas)
    confirmed(thomas, "Appa", "appa@example.com")
    task(thomas, "Book the choir", 7)
    turn_on(thomas, task=[7])
    before = {a: len(resend.to(a)) for a in (MUM, "appa@example.com", "thomas@example.com")}
    resend.answers[bad] = [(422, {"name": "validation_error"})]

    assert [morning(), morning(1), morning(2)] == [2, 1, 0]
    assert {a: len(resend.to(a)) - n for a, n in before.items()} == dict.fromkeys(before, 1)
    assert "alert_email_failed" in caplog.text and bad not in caplog.text


def test_an_address_that_hangs_does_not_hold_up_the_others(thomas, morning, resend, confirmed, monkeypatch):  # noqa: F811
    confirmed(thomas)
    confirmed(thomas, "Appa", "appa@example.com")
    task(thomas, "Book the choir", 7)
    turn_on(thomas, task=[7])
    monkeypatch.setattr(alerts, "ANSWER_WITHIN_SECONDS", 0.5)
    resend.answers["thomas@example.com"] = [HANGS] * 3
    order, record = [], alerts._record

    async def noted(settings, member_id, to, *args):
        order.append((to, len([1 for h, e in resend.calls if e["to"] == ["thomas@example.com"]])))
        await record(settings, member_id, to, *args)
    monkeypatch.setattr(alerts, "_record", noted)

    assert morning() == 2
    assert [tries for _, tries in order] == [1, 1]  # both done during the first try


def test_a_lost_answer_repeats_nothing(thomas, morning, resend, confirmed):  # noqa: F811
    confirmed(thomas)
    task(thomas, "Book the choir", 7)
    turn_on(thomas, task=[7])
    resend.answers[MUM] = [LOST]
    assert [morning(), morning(), morning(1)] == [2, 0, 0]
    keys = {h["Idempotency-Key"] for h, e in resend.calls}
    assert len(keys) == 3  # the confirmation, and one for each address


def test_one_email_not_recorded_is_alone_in_being_tried_again(thomas, morning, resend, confirmed, monkeypatch):  # noqa: F811
    confirmed(thomas)
    task(thomas, "Book the choir", 7)
    turn_on(thomas, task=[7])
    record = alerts._record

    async def broken(settings, member_id, to, *args):
        if to:
            raise OSError("gone")
        await record(settings, member_id, to, *args)
    monkeypatch.setattr(alerts, "_record", broken)
    assert morning() == 1
    monkeypatch.setattr(alerts, "_record", record)
    sent = len(resend.sent)
    assert morning() == 1 and len(resend.sent) == sent  # the same key: Resend sends nothing more


def test_a_removed_recipient_leaves_nothing_behind(thomas, jerin, morning, confirmed, migrated_database_url):  # noqa: F811
    made = confirmed(thomas)
    task(thomas, "Book the choir", 7)
    turn_on(thomas, task=[7])
    assert morning() == 2
    ok(thomas.delete(f"{RECIPIENTS}/{made['id']}"))
    assert rows(migrated_database_url, "SELECT count(*) FROM alerts_sent WHERE recipient_id IS NOT NULL")[0][0] == 0
    assert rows(migrated_database_url, "SELECT count(*) FROM alerts_sent")[0][0] == 1
    assert morning(1) == 0


def test_without_the_apps_address_there_is_no_way_to_unsubscribe_so_only_the_partner_hears(thomas, morning, confirmed, resend):  # noqa: F811
    confirmed(thomas)
    task(thomas, "Book the choir", 7)
    turn_on(thomas, task=[7])
    assert morning(google=None) == 1
    assert len(resend.to(MUM)) == 1


def test_the_morning_is_cheap(thomas, helena, morning, confirmed, monkeypatch):  # noqa: F811
    """One query for everyone, and one more for each member with somewhere to send, whoever they've added."""
    import asyncpg
    for n in range(3):
        confirmed(thomas, f"P {n}", f"p{n}@example.com")
    turn_on(thomas, task=[7])
    turn_on(helena, task=[7])
    ran, fetch = [], asyncpg.Connection.fetch

    async def counted(self, query, *args, **kwargs):
        ran.append(query)
        return await fetch(self, query, *args, **kwargs)
    monkeypatch.setattr(asyncpg.Connection, "fetch", counted)
    assert morning() == 0
    assert len(ran) == 3
    assert morning(hour=9, database_url=UNREACHABLE_DATABASE_URL) == 0
