"""Email alerts (#64): what each member chooses, what their morning email holds
(only what they may see), and that nothing is sent twice or lost to one failure.
Resend is a fake behind Settings.fetch_json."""

import asyncio
import dataclasses
import datetime as dt
import json
import logging
from typing import Any

import asyncpg
import pytest

from conftest import UNREACHABLE_DATABASE_URL, sign_in
from forever_api import alerts, jobs
from forever_api.config import AlertsConfig, GoogleConfig, Settings
from forever_api.ids import IST

ALERTS = "/api/v1/me/alerts"
TODAY = dt.datetime.now(IST).date()  # surprises reveal themselves by the database's own clock
OFF = {"task": [], "vendor_payment": [], "function": [], "shopping": []}


def day(n: int) -> str:
    return (TODAY + dt.timedelta(days=n)).isoformat()


LOST = "sent, but the answer never arrived"
HANGS = "no answer at all"
IN_PROGRESS = (409, {"name": "concurrent_idempotent_requests"})


class FakeResend:
    """Accepts emails like Resend: the same key sends nothing more."""

    def __init__(self, google) -> None:
        self.google = google
        self.calls: list[tuple[dict, dict]] = []  # headers, body
        self.sent: list[dict] = []
        self.keys: dict[str, str] = {}
        self.answers: dict[str, list] = {}  # by address, each once: (status, body), an exception, LOST or HANGS

    async def fetch_json(self, method, url, headers, body):
        if url != "https://api.resend.com/emails":
            return await self.google.fetch_json(method, url, headers, body)
        assert method == "POST"
        email, key = json.loads(body), headers["Idempotency-Key"]
        self.calls.append((headers, email))
        waiting = self.answers.get(email["to"][0])
        if waiting:
            answer = waiting.pop(0)
            if answer == HANGS:
                await asyncio.sleep(60)
            if answer == LOST:
                self.keys[key] = body
                self.sent.append(email)
                raise OSError("reset")
            if isinstance(answer, Exception):
                raise answer
            return answer
        if key in self.keys:
            return (200, {"id": key}) if self.keys[key] == body else (409, {"name": "invalid_idempotent_request"})
        self.keys[key] = body
        self.sent.append(email)
        return 200, {"id": key}

    def to(self, address):
        return [e for e in self.sent if e["to"] == [address]]


@pytest.fixture
def resend(google):
    return FakeResend(google)


@pytest.fixture
def settings_overrides(resend):
    return {"alerts": AlertsConfig(resend_api_key="re_test", sender="Forever <alerts@example.com>"), "fetch_json": resend.fetch_json}


@pytest.fixture(autouse=True)
def no_waiting(monkeypatch):
    monkeypatch.setattr(alerts, "RETRY_AFTER_SECONDS", (0, 0))


@pytest.fixture
def morning(migrated_database_url, settings_overrides):
    """Runs the job at 08:00 IST, `n` days from today. Returns how many emails it sent."""
    settings = Settings(
        database_url=migrated_database_url, version="t",
        google=GoogleConfig("id", "secret", "https://forever.example/api/v1/auth/google/callback"), **settings_overrides)

    def run(n: int = 0, hour: int = 8, **changes) -> int:
        now = dt.datetime.combine(TODAY + dt.timedelta(days=n), dt.time(hour), IST)
        return asyncio.run(alerts.run(dataclasses.replace(settings, **changes), now))
    return run


def ok(response) -> Any:
    assert response.status_code < 300, response.text
    return response.json() if response.content else None


def join(api, google, partner, email, name, role, **extra):
    ok(partner.post("/api/v1/invites", json={"email": email, "role": role, **extra}))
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
def wedding(thomas):
    return ok(thomas.post("/api/v1/functions", json={"name": "The wedding", "date": day(60)}))["id"]


@pytest.fixture
def amma(api, google, thomas, wedding):
    return join(api, google, thomas, "amma@example.com", "Mary Joseph", "coordinator", scope={"sides": ["bride"], "functionIds": [wedding]})


@pytest.fixture
def jerin(api, google, thomas):
    return join(api, google, thomas, "jerin@example.com", "Jerin", "helper")


def me(browser):
    return ok(browser.get("/api/v1/me"))["member"]["id"]


def turn_on(browser, **days):
    return ok(browser.put(ALERTS, json={"enabled": True, "days": {**OFF, **days}}))


def task(browser, title, due, owners=(), **fields):
    return ok(browser.post("/api/v1/tasks", json={"title": title, "due": day(due), "owners": [me(o) for o in owners], **fields}))["id"]


def payment(browser, vendor, due, amount=150000, instalment="Advance"):
    v = ok(browser.post("/api/v1/vendors", json={"name": vendor, "category": "Decor"}))
    return v["id"], ok(browser.post(f"/api/v1/vendors/{v['id']}/payments", json={"instalment": instalment, "amount": amount, "due": day(due)}))["id"]


def shop(browser, title, **fields):
    return ok(browser.post("/api/v1/shopping", json={"title": title, "list": "Outfits", **fields}))["id"]


def rows(database_url, sql, *args):
    async def fetch():
        conn = await asyncpg.connect(database_url)
        try:
            return await conn.fetch(sql, *args)
        finally:
            await conn.close()
    return asyncio.run(fetch())


# ── Choosing ─────────────────────────────────────────────────────────────────

def test_alerts_are_off_with_sensible_days_until_a_member_turns_them_on(thomas):
    assert ok(thomas.get(ALERTS)) == {
        "available": True, "email": "thomas@example.com", "enabled": False, "toSelf": True, "recipients": [],
        "kinds": ["task", "vendor_payment", "function", "shopping"],
        "days": {"task": [7, 1], "vendor_payment": [14, 7, 1], "function": [7, 1], "shopping": [7, 1]},
        "items": [],
    }


def test_days_are_saved_without_repeats_furthest_first_and_only_for_the_caller(thomas, helena):
    saved = turn_on(thomas, task=[1, 30, 1, 0], function=[90])

    assert saved["enabled"] is True
    assert saved["days"] == {**OFF, "task": [30, 1, 0], "function": [90]}
    assert ok(thomas.get(ALERTS)) == saved
    assert ok(helena.get(ALERTS))["enabled"] is False


@pytest.mark.parametrize("days", [[-1], [91], [1, 2, 3, 4, 5, 6], ["7"], [1.5], [True], None])
def test_days_outside_the_limits_are_refused(thomas, wedding, days):
    assert thomas.put(ALERTS, json={"enabled": True, "days": {**OFF, "task": days}}).status_code == 400
    assert thomas.put(f"{ALERTS}/items/function/{wedding}", json={"days": days}).status_code == 400


def test_every_kind_is_needed_and_nothing_else(thomas):
    assert thomas.put(ALERTS, json={"enabled": True, "days": {"task": [1]}}).status_code == 400
    assert thomas.put(ALERTS, json={"enabled": True, "days": OFF, "email": "x@example.com"}).status_code == 400


def test_a_role_is_offered_only_the_kinds_it_reads(amma, jerin):
    assert ok(amma.get(ALERTS))["kinds"] == ["task", "function"]
    assert ok(jerin.get(ALERTS))["kinds"] == ["task", "function"]


def test_other_days_for_one_item_can_be_set_and_cleared(thomas, wedding):
    url = f"{ALERTS}/items/function/{wedding}"

    assert ok(thomas.put(url, json={"days": [3, 21, 3]})) == {"kind": "function", "itemId": wedding, "days": [21, 3]}
    ok(thomas.put(url, json={"days": []}))
    assert ok(thomas.get(ALERTS))["items"] == [{"kind": "function", "itemId": wedding, "days": []}]
    assert thomas.delete(url).status_code == 204
    assert thomas.delete(url).status_code == 204
    assert ok(thomas.get(ALERTS))["items"] == []


def test_an_item_the_caller_cannot_see_is_not_found(api, google, thomas, helena, amma, wedding):
    other = ok(thomas.post("/api/v1/functions", json={"name": "Betrothal", "date": day(9)}))["id"]
    private = task(thomas, "A secret", 5, visibility="private")
    surprise = shop(thomas, "Ring", hiddenFrom=me(helena), hiddenUntil=day(40))
    _, due = payment(thomas, "Bloom", 5)
    stranger = api()
    sign_in(stranger, google, "other@example.com", "Other")

    def status(who, kind, item):
        return who.put(f"{ALERTS}/items/{kind}/{item}", json={"days": [1]}).status_code
    assert status(helena, "task", private) == 404
    assert status(helena, "shopping", surprise) == 404
    assert status(amma, "vendor_payment", due) == 404
    assert status(amma, "function", other) == 404
    assert status(stranger, "function", wedding) == 404
    assert status(thomas, "function", due) == 404  # another kind's id
    assert status(thomas, "budget", due) == 400
    assert status(amma, "function", wedding) == 200


# ── The morning email ────────────────────────────────────────────────────────

def test_nothing_is_sent_to_a_member_who_did_not_ask(thomas, morning, resend):
    task(thomas, "Book the choir", 1)

    assert morning() == 0
    assert resend.calls == []


def test_one_email_holds_everything_due_soonest_first(thomas, morning, resend):
    choir = task(thomas, "Book the choir", 7)
    vendor, _ = payment(thomas, "Bloom Decor", 14, amount=995000)
    fn = ok(thomas.post("/api/v1/functions", json={"name": "Betrothal", "date": day(1), "venue": "St Mary's"}))["id"]
    shop(thomas, "Saree", trialDate=day(1))
    task(thomas, "Not yet", 8)
    turn_on(thomas, task=[7, 1], vendor_payment=[14, 7, 1], function=[7, 1], shopping=[7, 1])

    assert morning() == 1

    [(headers, email)] = resend.calls
    assert headers["Authorization"] == "Bearer re_test" and headers["User-Agent"]
    assert headers["Idempotency-Key"] == f"alerts/{me(thomas)}/{TODAY.isoformat()}"
    assert (email["from"], email["to"]) == ("Forever <alerts@example.com>", ["thomas@example.com"])
    assert email["subject"] == "4 dates coming up, the first tomorrow"
    text = email["text"]
    assert [text.index(t) for t in ("Betrothal", "Saree", "Book the choir", "Bloom Decor")] == sorted(
        text.index(t) for t in ("Betrothal", "Saree", "Book the choir", "Bloom Decor"))
    assert "Not yet" not in text
    assert "Payment · Advance · ₹9,95,000" in text
    assert "Shopping · trial" in text
    assert "Tomorrow, " in text and "In 14 days, " in text
    assert text.startswith("4 dates coming up\n\nHi Thomas,\n\n") and "headers" not in email
    for path in (f"/tasks?task={choir}", f"/vendors/{vendor}", f"/events/{fn}", "/shopping", "/members"):
        assert f'href="https://forever.example{path}"' in email["html"]


def test_an_item_alerts_once_for_each_chosen_number_of_days(thomas, morning, resend):
    task(thomas, "Book the choir", 10)
    turn_on(thomas, task=[7, 1, 0])

    assert [morning(n) for n in range(12)] == [0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 1, 0]
    assert [e["subject"] for e in resend.sent] == [
        "1 date coming up, in 7 days", "1 date coming up, tomorrow", "1 date coming up, today"]


def test_running_twice_in_a_morning_sends_once(thomas, morning, resend):
    task(thomas, "Book the choir", 7)
    turn_on(thomas, task=[7])

    assert [morning(), morning()] == [1, 0]
    task(thomas, "Added since", 7)
    assert morning() == 0  # one email a day
    assert morning(1) == 1
    assert "Added since" in resend.sent[-1]["text"] and "Book the choir" not in resend.sent[-1]["text"]


def test_missed_mornings_are_caught_up_with_one_alert(thomas, morning, resend):
    task(thomas, "Book the choir", 10)
    turn_on(thomas, task=[7, 5, 1])

    # Nothing ran for days 3 to 5: both 7 and 5 days ahead have passed.
    assert morning(6) == 1
    assert "In 4 days" in resend.sent[0]["text"]
    assert [morning(7), morning(8), morning(9)] == [0, 0, 1]


def test_turning_alerts_on_late_still_tells_of_what_is_near_but_never_of_the_past(thomas, morning, resend):
    task(thomas, "Near", 3)
    task(thomas, "Yesterday", -1)
    turn_on(thomas, task=[7])

    assert morning() == 1
    assert "Near" in resend.sent[0]["text"] and "Yesterday" not in resend.sent[0]["text"]


def test_changing_the_days_does_not_repeat_what_was_said(thomas, morning):
    task(thomas, "Book the choir", 7)
    turn_on(thomas, task=[7])
    assert morning() == 1

    turn_on(thomas, task=[30, 14])
    assert morning(1) == 0
    turn_on(thomas, task=[5])
    assert [morning(1), morning(2)] == [0, 1]


def test_a_moved_date_alerts_again(thomas, morning):
    item = task(thomas, "Book the choir", 7)
    turn_on(thomas, task=[7])
    assert morning() == 1

    ok(thomas.patch(f"/api/v1/tasks/{item}", json={"due": day(8)}))
    assert morning(1) == 1


def test_an_items_own_days_replace_the_usual_ones(thomas, morning, resend):
    early, never, usual = task(thomas, "Early", 20), task(thomas, "Never", 7), task(thomas, "Usual", 7)
    turn_on(thomas, task=[7])
    ok(thomas.put(f"{ALERTS}/items/task/{early}", json={"days": [20]}))
    ok(thomas.put(f"{ALERTS}/items/task/{never}", json={"days": []}))

    assert morning() == 1
    text = resend.sent[0]["text"]
    assert "Early" in text and "Usual" in text and "Never" not in text

    ok(thomas.delete(f"{ALERTS}/items/task/{never}"))
    ok(thomas.put(f"{ALERTS}/items/task/{usual}", json={"days": [6]}))
    turn_on(thomas)  # the kind is off; the item's own days still count
    assert morning(1) == 1
    assert "Usual" in resend.sent[1]["text"] and "Never" not in resend.sent[1]["text"]


def test_an_items_own_days_do_nothing_while_alerts_are_off(thomas, morning):
    item = task(thomas, "Book the choir", 7)
    ok(thomas.put(f"{ALERTS}/items/task/{item}", json={"days": [7]}))

    assert morning() == 0


def test_done_paid_and_rejected_things_are_left_out(thomas, morning):
    ok(thomas.patch(f"/api/v1/tasks/{task(thomas, 'Done', 1)}", json={"status": "done"}))
    _, paid = payment(thomas, "Paid", 1)
    ok(thomas.patch(f"/api/v1/vendor-payments/{paid}", json={"paidOn": day(0)}))
    vendor, _ = payment(thomas, "Rejected", 1)
    ok(thomas.patch(f"/api/v1/vendors/{vendor}", json={"status": "rejected"}))
    turn_on(thomas, task=[1], vendor_payment=[1])

    assert morning() == 0


def test_a_bought_item_has_only_its_return_left(thomas, morning, resend):
    shop(thomas, "Saree", trialDate=day(1), pickupDate=day(1))
    shop(thomas, "Bought shoes", pickupDate=day(1), stage="ready")
    shop(thomas, "Suit", stage="ready", rental={"pickup": day(1), "return": day(2)})
    turn_on(thomas, shopping=[2, 1])

    assert morning() == 1
    text = resend.sent[0]["text"]
    assert "Shopping · trial and pickup" in text and text.count("Saree") == 1
    assert "Shopping · rental return" in text and "rental pickup" not in text
    assert "Bought shoes" not in text


def test_two_dates_of_one_item_alert_separately(thomas, morning, resend):
    shop(thomas, "Saree", trialDate=day(1), pickupDate=day(3))
    turn_on(thomas, shopping=[1])

    assert [morning(0), morning(1), morning(2)] == [1, 0, 1]
    assert "trial" in resend.sent[0]["text"] and "pickup" in resend.sent[1]["text"]


def test_a_date_added_to_a_day_already_alerted_is_still_told(thomas, morning, resend):
    item = shop(thomas, "Saree", trialDate=day(5))
    turn_on(thomas, shopping=[7])
    assert morning() == 1

    ok(thomas.patch(f"/api/v1/shopping/{item}", json={"pickupDate": day(5)}))
    assert [morning(1), morning(2)] == [1, 0]
    assert "Shopping · pickup" in resend.sent[1]["text"]


# ── Only what each member may see ────────────────────────────────────────────

def test_a_task_alerts_its_owners_and_the_partners_when_nobody_owns_it(thomas, helena, amma, jerin, wedding, morning, resend):
    for browser in (thomas, helena, amma, jerin):
        turn_on(browser, task=[1])
    task(thomas, "For Thomas", 1, [thomas])
    task(thomas, "For Mary", 1, [amma])
    task(thomas, "For Jerin and Helena", 1, [jerin, helena])
    task(thomas, "For nobody", 1, functionId=wedding)

    assert morning() == 4
    told = {who: {t for t in ("For Thomas", "For Mary", "For Jerin and Helena", "For nobody") if t in resend.to(f"{who}@example.com")[0]["text"]}
            for who in ("thomas", "helena", "amma", "jerin")}
    assert told == {"thomas": {"For Thomas", "For nobody"}, "helena": {"For Jerin and Helena", "For nobody"},
                    "amma": {"For Mary"}, "jerin": {"For Jerin and Helena"}}


def test_a_member_may_ask_about_a_task_someone_else_owns_while_they_can_see_it(thomas, helena, morning, resend):
    item = task(thomas, "For Thomas", 3, [thomas])
    turn_on(helena, task=[7])
    assert morning() == 0
    ok(helena.put(f"{ALERTS}/items/task/{item}", json={"days": [3, 2]}))
    assert morning() == 1

    ok(thomas.patch(f"/api/v1/tasks/{item}", json={"visibility": "private"}))
    assert morning(1) == 0
    assert len(resend.to("helena@example.com")) == 1


def test_a_private_task_and_a_surprise_stay_out_of_the_other_partners_email(thomas, helena, morning, resend):
    task(thomas, "Private errand", 1, visibility="private")
    shop(thomas, "Secret necklace", pickupDate=day(1), hiddenFrom=me(helena), hiddenUntil=day(30))
    for browser in (thomas, helena):
        turn_on(browser, task=[1], shopping=[1])

    assert morning() == 1
    assert resend.to("helena@example.com") == []
    assert "Secret necklace" in resend.to("thomas@example.com")[0]["text"]


def test_coordinators_hear_of_their_functions_and_never_of_money_or_shopping(thomas, amma, morning, resend):
    ok(thomas.post("/api/v1/functions", json={"name": "Not hers", "date": day(60)}))
    payment(thomas, "Bloom", 60)
    shop(thomas, "Saree", pickupDate=day(60))
    ok(amma.put(ALERTS, json={"enabled": True, "days": {k: [60] for k in OFF}}))

    assert morning() == 1
    text = resend.sent[0]["text"]
    assert "The wedding" in text
    assert not [t for t in ("Not hers", "Bloom", "Saree") if t in text]


def test_a_removed_member_gets_nothing_and_leaves_nothing_behind(thomas, jerin, morning, migrated_database_url):
    item = task(thomas, "For Jerin", 1, [jerin])
    turn_on(jerin, task=[1])
    ok(jerin.put(f"{ALERTS}/items/task/{item}", json={"days": [1, 0]}))
    assert morning() == 1
    ok(thomas.delete(f"/api/v1/members/{me(jerin)}"))

    assert morning(1) == 0
    assert [rows(migrated_database_url, f"SELECT count(*) FROM {t}")[0][0] for t in ("alert_preferences", "alert_items", "alerts_sent")] == [0, 0, 0]


# ── The email itself ─────────────────────────────────────────────────────────

def test_what_people_typed_is_escaped_and_never_in_the_subject(thomas, morning, resend):
    task(thomas, '<img src=x onerror="alert(1)"> & "roses"\nBcc: x@example.com', 1)
    ok(thomas.post("/api/v1/functions", json={"name": "<b>Party</b>", "date": day(1), "venue": "<script>x</script>"}))
    turn_on(thomas, task=[1], function=[1])
    assert morning() == 1

    email = resend.sent[0]
    assert email["subject"] == "2 dates coming up, the first tomorrow"
    assert "&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &quot;roses&quot; Bcc: x@example.com" in email["html"]
    assert not [t for t in ("<img", "<script", "<b>") if t in email["html"]]
    assert '\nBcc' not in email["text"]


def test_the_email_has_no_links_when_the_app_does_not_know_its_address():
    item = alerts.Due("task", "t1", "Book the choir", TODAY, 0)
    email = alerts.digest([item], TODAY, None)

    assert "href" not in email.html and "http" not in email.text


@pytest.mark.parametrize("amount, text", [(0, "₹0"), (999, "₹999"), (1000, "₹1,000"), (450000, "₹4,50,000"), (12345678, "₹1,23,45,678")])
def test_amounts_group_the_indian_way(amount, text):
    assert alerts.rupees(amount) == text


# ── Failures ─────────────────────────────────────────────────────────────────

def test_one_members_failure_does_not_stop_the_rest_and_is_tried_again_the_next_day(thomas, helena, morning, resend, caplog, migrated_database_url):
    caplog.set_level(logging.INFO)
    task(thomas, "Book the choir", 7)
    for browser in (thomas, helena):
        turn_on(browser, task=[7])
    resend.answers["thomas@example.com"] = [(422, {"name": "validation_error", "message": "thomas@example.com is bad"})]

    assert morning() == 1
    assert len(resend.to("helena@example.com")) == 1
    assert rows(migrated_database_url, "SELECT DISTINCT member_id FROM alerts_sent")[0][0] == me(helena)
    logged = caplog.text
    assert "alert_email_failed" in logged and "validation_error" in logged
    assert "thomas@example.com" not in logged and "choir" not in logged and "re_test" not in logged

    assert morning(1) == 1
    assert len(resend.to("thomas@example.com")) == 1 and len(resend.to("helena@example.com")) == 1


@pytest.mark.parametrize("fault", [(500, None), (429, {"name": "rate_limit_exceeded"}), OSError("reset")])
def test_a_passing_fault_is_tried_again_with_the_same_key(thomas, morning, resend, fault):
    task(thomas, "Book the choir", 7)
    turn_on(thomas, task=[7])
    resend.answers["thomas@example.com"] = [fault]

    assert morning() == 1
    assert len(resend.calls) == 2 and resend.calls[0] == resend.calls[1]
    assert len(resend.sent) == 1


@pytest.mark.parametrize("answers", [[LOST], [LOST, IN_PROGRESS], [LOST, IN_PROGRESS, IN_PROGRESS]])
def test_a_lost_answer_never_sends_the_same_alert_again(thomas, morning, resend, answers):
    task(thomas, "Book the choir", 7)
    turn_on(thomas, task=[7])
    resend.answers["thomas@example.com"] = list(answers)

    assert [morning(), morning(1)] == [1, 0]
    assert len(resend.sent) == 1


def test_a_request_that_hangs_is_given_up_and_the_rest_still_hear(thomas, helena, morning, resend, monkeypatch):
    monkeypatch.setattr(alerts, "ANSWER_WITHIN_SECONDS", 0.02)
    task(thomas, "Book the choir", 7)
    for browser in (thomas, helena):
        turn_on(browser, task=[7])
    first = min(("thomas", thomas), ("helena", helena), key=lambda who: me(who[1]))[0]  # they go by member id
    resend.answers[f"{first}@example.com"] = [HANGS] * 3

    assert morning() == 1
    assert resend.to(f"{first}@example.com") == []
    assert morning(1) == 1


def test_an_email_sent_but_not_recorded_is_not_sent_again_that_day(thomas, morning, resend, monkeypatch, migrated_database_url):
    task(thomas, "Book the choir", 7)
    turn_on(thomas, task=[7])
    record = alerts._record

    async def broken(*_args):
        raise OSError("gone")
    monkeypatch.setattr(alerts, "_record", broken)
    assert morning() == 0
    monkeypatch.setattr(alerts, "_record", record)
    task(thomas, "Added since", 7)  # so the same key now has other contents, which Resend refuses

    assert morning() == 1
    assert len(resend.sent) == 1
    assert rows(migrated_database_url, "SELECT count(*) FROM alerts_sent")[0][0] == 2


def test_a_failed_record_is_tried_once_more(thomas, morning, resend, monkeypatch):
    task(thomas, "Book the choir", 7)
    turn_on(thomas, task=[7])
    record, tries = alerts._record, []

    async def flaky(*args):
        tries.append(1)
        if len(tries) == 1:
            raise OSError("gone")
        await record(*args)
    monkeypatch.setattr(alerts, "_record", flaky)

    assert [morning(), morning(1)] == [1, 0]
    assert len(resend.sent) == 1


# ── When it runs ─────────────────────────────────────────────────────────────

def test_the_other_hours_never_touch_the_database(morning, caplog):
    for hour in set(range(24)) - {8}:
        assert morning(hour=hour, database_url=UNREACHABLE_DATABASE_URL) == 0
    assert morning(alerts=None, database_url=UNREACHABLE_DATABASE_URL) == 0
    with pytest.raises(Exception):
        morning(database_url=UNREACHABLE_DATABASE_URL)


def test_the_hourly_cron_sends_at_eight_in_india(thomas, migrated_database_url, settings_overrides, resend):
    task(thomas, "Book the choir", 1)
    turn_on(thomas, task=[1])
    settings = Settings(database_url=migrated_database_url, version="t", **settings_overrides)
    at = dt.datetime.combine(TODAY, dt.time(8, 0), IST).astimezone(dt.UTC)
    job = (("alerts", alerts.run),)

    assert asyncio.run(jobs.hourly(settings, at - dt.timedelta(hours=1), job)) == []
    assert resend.sent == []
    assert asyncio.run(jobs.hourly(settings, at, job)) == []
    assert len(resend.sent) == 1


# ── The test email ───────────────────────────────────────────────────────────

def test_a_test_goes_to_the_callers_own_address_at_most_once_a_minute(thomas, helena, resend, migrated_database_url):
    url = f"{ALERTS}/test"
    assert thomas.post(url, json={"to": "x@example.com"}).status_code == 204
    assert [e["to"] for e in resend.sent] == [["thomas@example.com"]]

    again = thomas.post(url)
    assert again.status_code == 429 and again.headers["Retry-After"] == "60"
    assert helena.post(url).status_code == 204  # each member's own minute
    assert ok(thomas.get(ALERTS))["enabled"] is False  # and it turns nothing on
    assert ok(thomas.get(ALERTS))["days"]["vendor_payment"] == [14, 7, 1]

    rows(migrated_database_url, "UPDATE alert_preferences SET test_sent_at = now() - interval '61 seconds'")
    assert thomas.post(url).status_code == 204


def test_a_refused_test_says_so_without_resends_words(thomas, resend):
    resend.answers["thomas@example.com"] = [(403, {"name": "invalid_api_key", "message": "API key is invalid"})]
    response = thomas.post(f"{ALERTS}/test")

    assert response.status_code == 502
    assert response.json()["type"] == "/problems/email-failed"
    assert "API key" not in response.text


class TestNotSetUp:
    @pytest.fixture
    def settings_overrides(self):
        return {}

    def test_choices_are_kept_but_nothing_can_be_sent(self, thomas):
        assert ok(thomas.get(ALERTS))["available"] is False
        assert turn_on(thomas, task=[3])["days"]["task"] == [3]
        response = thomas.post(f"{ALERTS}/test")
        assert response.status_code == 503 and response.json()["type"] == "/problems/unavailable"


def test_alerts_need_a_session(api):
    assert api().get(ALERTS).status_code == 401
    assert api().post(f"{ALERTS}/test").status_code == 401
