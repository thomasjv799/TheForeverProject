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
def joel(api, google):
    browser = api()
    sign_in(browser, google, "joel@example.com", "Joel Maruthodi")
    return browser


@pytest.fixture
def tara(api, google, joel):
    return join(api, google, joel, "tara@example.com", "Tara Illickal", "partner")


@pytest.fixture
def wedding(joel):
    return ok(joel.post("/api/v1/functions", json={"name": "The wedding", "date": day(60)}))["id"]


@pytest.fixture
def susan(api, google, joel, wedding):
    return join(api, google, joel, "susan@example.com", "Mary Karott", "coordinator", scope={"sides": ["bride"], "functionIds": [wedding]})


@pytest.fixture
def nevin(api, google, joel):
    return join(api, google, joel, "nevin@example.com", "Nevin", "helper")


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

def test_alerts_are_off_with_sensible_days_until_a_member_turns_them_on(joel):
    assert ok(joel.get(ALERTS)) == {
        "available": True, "email": "joel@example.com", "enabled": False, "toSelf": True, "recipients": [],
        "kinds": ["task", "vendor_payment", "function", "shopping"],
        "days": {"task": [7, 1], "vendor_payment": [14, 7, 1], "function": [7, 1], "shopping": [7, 1]},
        "items": [],
    }


def test_days_are_saved_without_repeats_furthest_first_and_only_for_the_caller(joel, tara):
    saved = turn_on(joel, task=[1, 30, 1, 0], function=[90])

    assert saved["enabled"] is True
    assert saved["days"] == {**OFF, "task": [30, 1, 0], "function": [90]}
    assert ok(joel.get(ALERTS)) == saved
    assert ok(tara.get(ALERTS))["enabled"] is False


@pytest.mark.parametrize("days", [[-1], [91], [1, 2, 3, 4, 5, 6], ["7"], [1.5], [True], None])
def test_days_outside_the_limits_are_refused(joel, wedding, days):
    assert joel.put(ALERTS, json={"enabled": True, "days": {**OFF, "task": days}}).status_code == 400
    assert joel.put(f"{ALERTS}/items/function/{wedding}", json={"days": days}).status_code == 400


def test_every_kind_is_needed_and_nothing_else(joel):
    assert joel.put(ALERTS, json={"enabled": True, "days": {"task": [1]}}).status_code == 400
    assert joel.put(ALERTS, json={"enabled": True, "days": OFF, "email": "x@example.com"}).status_code == 400


def test_a_role_is_offered_only_the_kinds_it_reads(susan, nevin):
    assert ok(susan.get(ALERTS))["kinds"] == ["task", "function"]
    assert ok(nevin.get(ALERTS))["kinds"] == ["task", "function"]


def test_other_days_for_one_item_can_be_set_and_cleared(joel, wedding):
    url = f"{ALERTS}/items/function/{wedding}"

    assert ok(joel.put(url, json={"days": [3, 21, 3]})) == {"kind": "function", "itemId": wedding, "days": [21, 3]}
    ok(joel.put(url, json={"days": []}))
    assert ok(joel.get(ALERTS))["items"] == [{"kind": "function", "itemId": wedding, "days": []}]
    assert joel.delete(url).status_code == 204
    assert joel.delete(url).status_code == 204
    assert ok(joel.get(ALERTS))["items"] == []


def test_an_item_the_caller_cannot_see_is_not_found(api, google, joel, tara, susan, wedding):
    other = ok(joel.post("/api/v1/functions", json={"name": "Betrothal", "date": day(9)}))["id"]
    private = task(joel, "A secret", 5, visibility="private")
    surprise = shop(joel, "Ring", hiddenFrom=me(tara), hiddenUntil=day(40))
    _, due = payment(joel, "Bloom", 5)
    stranger = api()
    sign_in(stranger, google, "other@example.com", "Other")

    def status(who, kind, item):
        return who.put(f"{ALERTS}/items/{kind}/{item}", json={"days": [1]}).status_code
    assert status(tara, "task", private) == 404
    assert status(tara, "shopping", surprise) == 404
    assert status(susan, "vendor_payment", due) == 404
    assert status(susan, "function", other) == 404
    assert status(stranger, "function", wedding) == 404
    assert status(joel, "function", due) == 404  # another kind's id
    assert status(joel, "budget", due) == 400
    assert status(susan, "function", wedding) == 200


# ── The morning email ────────────────────────────────────────────────────────

def test_nothing_is_sent_to_a_member_who_did_not_ask(joel, morning, resend):
    task(joel, "Book the choir", 1)

    assert morning() == 0
    assert resend.calls == []


def test_one_email_holds_everything_due_soonest_first(joel, morning, resend):
    choir = task(joel, "Book the choir", 7)
    vendor, _ = payment(joel, "Bloom Decor", 14, amount=865000)
    fn = ok(joel.post("/api/v1/functions", json={"name": "Betrothal", "date": day(1), "venue": "St Mary's"}))["id"]
    shop(joel, "Saree", trialDate=day(1))
    task(joel, "Not yet", 8)
    turn_on(joel, task=[7, 1], vendor_payment=[14, 7, 1], function=[7, 1], shopping=[7, 1])

    assert morning() == 1

    [(headers, email)] = resend.calls
    assert headers["Authorization"] == "Bearer re_test" and headers["User-Agent"]
    assert headers["Idempotency-Key"] == f"alerts/{me(joel)}/{TODAY.isoformat()}"
    assert (email["from"], email["to"]) == ("Forever <alerts@example.com>", ["joel@example.com"])
    assert email["subject"] == "4 dates coming up, the first tomorrow"
    text = email["text"]
    assert [text.index(t) for t in ("Betrothal", "Saree", "Book the choir", "Bloom Decor")] == sorted(
        text.index(t) for t in ("Betrothal", "Saree", "Book the choir", "Bloom Decor"))
    assert "Not yet" not in text
    assert "Payment · Advance · ₹8,65,000" in text
    assert "Shopping · trial" in text
    assert "Tomorrow, " in text and "In 14 days, " in text
    assert text.startswith("4 dates coming up\n\nHi Joel,\n\n") and "headers" not in email
    for path in (f"/tasks?task={choir}", f"/vendors/{vendor}", f"/events/{fn}", "/shopping", "/members"):
        assert f'href="https://forever.example{path}"' in email["html"]


def test_an_item_alerts_once_for_each_chosen_number_of_days(joel, morning, resend):
    task(joel, "Book the choir", 10)
    turn_on(joel, task=[7, 1, 0])

    assert [morning(n) for n in range(12)] == [0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 1, 0]
    assert [e["subject"] for e in resend.sent] == [
        "1 date coming up, in 7 days", "1 date coming up, tomorrow", "1 date coming up, today"]


def test_running_twice_in_a_morning_sends_once(joel, morning, resend):
    task(joel, "Book the choir", 7)
    turn_on(joel, task=[7])

    assert [morning(), morning()] == [1, 0]
    task(joel, "Added since", 7)
    assert morning() == 0  # one email a day
    assert morning(1) == 1
    assert "Added since" in resend.sent[-1]["text"] and "Book the choir" not in resend.sent[-1]["text"]


def test_missed_mornings_are_caught_up_with_one_alert(joel, morning, resend):
    task(joel, "Book the choir", 10)
    turn_on(joel, task=[7, 5, 1])

    # Nothing ran for days 3 to 5: both 7 and 5 days ahead have passed.
    assert morning(6) == 1
    assert "In 4 days" in resend.sent[0]["text"]
    assert [morning(7), morning(8), morning(9)] == [0, 0, 1]


def test_turning_alerts_on_late_still_tells_of_what_is_near_but_never_of_the_past(joel, morning, resend):
    task(joel, "Near", 3)
    task(joel, "Yesterday", -1)
    turn_on(joel, task=[7])

    assert morning() == 1
    assert "Near" in resend.sent[0]["text"] and "Yesterday" not in resend.sent[0]["text"]


def test_changing_the_days_does_not_repeat_what_was_said(joel, morning):
    task(joel, "Book the choir", 7)
    turn_on(joel, task=[7])
    assert morning() == 1

    turn_on(joel, task=[30, 14])
    assert morning(1) == 0
    turn_on(joel, task=[5])
    assert [morning(1), morning(2)] == [0, 1]


def test_a_moved_date_alerts_again(joel, morning):
    item = task(joel, "Book the choir", 7)
    turn_on(joel, task=[7])
    assert morning() == 1

    ok(joel.patch(f"/api/v1/tasks/{item}", json={"due": day(8)}))
    assert morning(1) == 1


def test_an_items_own_days_replace_the_usual_ones(joel, morning, resend):
    early, never, usual = task(joel, "Early", 20), task(joel, "Never", 7), task(joel, "Usual", 7)
    turn_on(joel, task=[7])
    ok(joel.put(f"{ALERTS}/items/task/{early}", json={"days": [20]}))
    ok(joel.put(f"{ALERTS}/items/task/{never}", json={"days": []}))

    assert morning() == 1
    text = resend.sent[0]["text"]
    assert "Early" in text and "Usual" in text and "Never" not in text

    ok(joel.delete(f"{ALERTS}/items/task/{never}"))
    ok(joel.put(f"{ALERTS}/items/task/{usual}", json={"days": [6]}))
    turn_on(joel)  # the kind is off; the item's own days still count
    assert morning(1) == 1
    assert "Usual" in resend.sent[1]["text"] and "Never" not in resend.sent[1]["text"]


def test_an_items_own_days_do_nothing_while_alerts_are_off(joel, morning):
    item = task(joel, "Book the choir", 7)
    ok(joel.put(f"{ALERTS}/items/task/{item}", json={"days": [7]}))

    assert morning() == 0


def test_done_paid_and_rejected_things_are_left_out(joel, morning):
    ok(joel.patch(f"/api/v1/tasks/{task(joel, 'Done', 1)}", json={"status": "done"}))
    _, paid = payment(joel, "Paid", 1)
    ok(joel.patch(f"/api/v1/vendor-payments/{paid}", json={"paidOn": day(0)}))
    vendor, _ = payment(joel, "Rejected", 1)
    ok(joel.patch(f"/api/v1/vendors/{vendor}", json={"status": "rejected"}))
    turn_on(joel, task=[1], vendor_payment=[1])

    assert morning() == 0


def test_a_bought_item_has_only_its_return_left(joel, morning, resend):
    shop(joel, "Saree", trialDate=day(1), pickupDate=day(1))
    shop(joel, "Bought shoes", pickupDate=day(1), stage="ready")
    shop(joel, "Suit", stage="ready", rental={"pickup": day(1), "return": day(2)})
    turn_on(joel, shopping=[2, 1])

    assert morning() == 1
    text = resend.sent[0]["text"]
    assert "Shopping · trial and pickup" in text and text.count("Saree") == 1
    assert "Shopping · rental return" in text and "rental pickup" not in text
    assert "Bought shoes" not in text


def test_two_dates_of_one_item_alert_separately(joel, morning, resend):
    shop(joel, "Saree", trialDate=day(1), pickupDate=day(3))
    turn_on(joel, shopping=[1])

    assert [morning(0), morning(1), morning(2)] == [1, 0, 1]
    assert "trial" in resend.sent[0]["text"] and "pickup" in resend.sent[1]["text"]


def test_a_date_added_to_a_day_already_alerted_is_still_told(joel, morning, resend):
    item = shop(joel, "Saree", trialDate=day(5))
    turn_on(joel, shopping=[7])
    assert morning() == 1

    ok(joel.patch(f"/api/v1/shopping/{item}", json={"pickupDate": day(5)}))
    assert [morning(1), morning(2)] == [1, 0]
    assert "Shopping · pickup" in resend.sent[1]["text"]


# ── Only what each member may see ────────────────────────────────────────────

def test_a_task_alerts_its_owners_and_the_partners_when_nobody_owns_it(joel, tara, susan, nevin, wedding, morning, resend):
    for browser in (joel, tara, susan, nevin):
        turn_on(browser, task=[1])
    task(joel, "For Joel", 1, [joel])
    task(joel, "For Mary", 1, [susan])
    task(joel, "For Nevin and Tara", 1, [nevin, tara])
    task(joel, "For nobody", 1, functionId=wedding)

    assert morning() == 4
    told = {who: {t for t in ("For Joel", "For Mary", "For Nevin and Tara", "For nobody") if t in resend.to(f"{who}@example.com")[0]["text"]}
            for who in ("joel", "tara", "susan", "nevin")}
    assert told == {"joel": {"For Joel", "For nobody"}, "tara": {"For Nevin and Tara", "For nobody"},
                    "susan": {"For Mary"}, "nevin": {"For Nevin and Tara"}}


def test_a_member_may_ask_about_a_task_someone_else_owns_while_they_can_see_it(joel, tara, morning, resend):
    item = task(joel, "For Joel", 3, [joel])
    turn_on(tara, task=[7])
    assert morning() == 0
    ok(tara.put(f"{ALERTS}/items/task/{item}", json={"days": [3, 2]}))
    assert morning() == 1

    ok(joel.patch(f"/api/v1/tasks/{item}", json={"visibility": "private"}))
    assert morning(1) == 0
    assert len(resend.to("tara@example.com")) == 1


def test_a_private_task_and_a_surprise_stay_out_of_the_other_partners_email(joel, tara, morning, resend):
    task(joel, "Private errand", 1, visibility="private")
    shop(joel, "Secret necklace", pickupDate=day(1), hiddenFrom=me(tara), hiddenUntil=day(30))
    for browser in (joel, tara):
        turn_on(browser, task=[1], shopping=[1])

    assert morning() == 1
    assert resend.to("tara@example.com") == []
    assert "Secret necklace" in resend.to("joel@example.com")[0]["text"]


def test_coordinators_hear_of_their_functions_and_never_of_money_or_shopping(joel, susan, morning, resend):
    ok(joel.post("/api/v1/functions", json={"name": "Not hers", "date": day(60)}))
    payment(joel, "Bloom", 60)
    shop(joel, "Saree", pickupDate=day(60))
    ok(susan.put(ALERTS, json={"enabled": True, "days": {k: [60] for k in OFF}}))

    assert morning() == 1
    text = resend.sent[0]["text"]
    assert "The wedding" in text
    assert not [t for t in ("Not hers", "Bloom", "Saree") if t in text]


def test_a_removed_member_gets_nothing_and_leaves_nothing_behind(joel, nevin, morning, migrated_database_url):
    item = task(joel, "For Nevin", 1, [nevin])
    turn_on(nevin, task=[1])
    ok(nevin.put(f"{ALERTS}/items/task/{item}", json={"days": [1, 0]}))
    assert morning() == 1
    ok(joel.delete(f"/api/v1/members/{me(nevin)}"))

    assert morning(1) == 0
    assert [rows(migrated_database_url, f"SELECT count(*) FROM {t}")[0][0] for t in ("alert_preferences", "alert_items", "alerts_sent")] == [0, 0, 0]


# ── The email itself ─────────────────────────────────────────────────────────

def test_what_people_typed_is_escaped_and_never_in_the_subject(joel, morning, resend):
    task(joel, '<img src=x onerror="alert(1)"> & "roses"\nBcc: x@example.com', 1)
    ok(joel.post("/api/v1/functions", json={"name": "<b>Party</b>", "date": day(1), "venue": "<script>x</script>"}))
    turn_on(joel, task=[1], function=[1])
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


@pytest.mark.parametrize("amount, text", [(0, "₹0"), (999, "₹999"), (1000, "₹1,000"), (380000, "₹3,80,000"), (12345678, "₹1,23,45,678")])
def test_amounts_group_the_indian_way(amount, text):
    assert alerts.rupees(amount) == text


# ── Failures ─────────────────────────────────────────────────────────────────

def test_one_members_failure_does_not_stop_the_rest_and_is_tried_again_the_next_day(joel, tara, morning, resend, caplog, migrated_database_url):
    caplog.set_level(logging.INFO)
    task(joel, "Book the choir", 7)
    for browser in (joel, tara):
        turn_on(browser, task=[7])
    resend.answers["joel@example.com"] = [(422, {"name": "validation_error", "message": "joel@example.com is bad"})]

    assert morning() == 1
    assert len(resend.to("tara@example.com")) == 1
    assert rows(migrated_database_url, "SELECT DISTINCT member_id FROM alerts_sent")[0][0] == me(tara)
    logged = caplog.text
    assert "alert_email_failed" in logged and "validation_error" in logged
    assert "joel@example.com" not in logged and "choir" not in logged and "re_test" not in logged

    assert morning(1) == 1
    assert len(resend.to("joel@example.com")) == 1 and len(resend.to("tara@example.com")) == 1


@pytest.mark.parametrize("fault", [(500, None), (429, {"name": "rate_limit_exceeded"}), OSError("reset")])
def test_a_passing_fault_is_tried_again_with_the_same_key(joel, morning, resend, fault):
    task(joel, "Book the choir", 7)
    turn_on(joel, task=[7])
    resend.answers["joel@example.com"] = [fault]

    assert morning() == 1
    assert len(resend.calls) == 2 and resend.calls[0] == resend.calls[1]
    assert len(resend.sent) == 1


@pytest.mark.parametrize("answers", [[LOST], [LOST, IN_PROGRESS], [LOST, IN_PROGRESS, IN_PROGRESS]])
def test_a_lost_answer_never_sends_the_same_alert_again(joel, morning, resend, answers):
    task(joel, "Book the choir", 7)
    turn_on(joel, task=[7])
    resend.answers["joel@example.com"] = list(answers)

    assert [morning(), morning(1)] == [1, 0]
    assert len(resend.sent) == 1


def test_a_request_that_hangs_is_given_up_and_the_rest_still_hear(joel, tara, morning, resend, monkeypatch):
    monkeypatch.setattr(alerts, "ANSWER_WITHIN_SECONDS", 0.02)
    task(joel, "Book the choir", 7)
    for browser in (joel, tara):
        turn_on(browser, task=[7])
    first = min(("joel", joel), ("tara", tara), key=lambda who: me(who[1]))[0]  # they go by member id
    resend.answers[f"{first}@example.com"] = [HANGS] * 3

    assert morning() == 1
    assert resend.to(f"{first}@example.com") == []
    assert morning(1) == 1


def test_an_email_sent_but_not_recorded_is_not_sent_again_that_day(joel, morning, resend, monkeypatch, migrated_database_url):
    task(joel, "Book the choir", 7)
    turn_on(joel, task=[7])
    record = alerts._record

    async def broken(*_args):
        raise OSError("gone")
    monkeypatch.setattr(alerts, "_record", broken)
    assert morning() == 0
    monkeypatch.setattr(alerts, "_record", record)
    task(joel, "Added since", 7)  # so the same key now has other contents, which Resend refuses

    assert morning() == 1
    assert len(resend.sent) == 1
    assert rows(migrated_database_url, "SELECT count(*) FROM alerts_sent")[0][0] == 2


def test_a_failed_record_is_tried_once_more(joel, morning, resend, monkeypatch):
    task(joel, "Book the choir", 7)
    turn_on(joel, task=[7])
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


def test_the_hourly_cron_sends_at_eight_in_india(joel, migrated_database_url, settings_overrides, resend):
    task(joel, "Book the choir", 1)
    turn_on(joel, task=[1])
    settings = Settings(database_url=migrated_database_url, version="t", **settings_overrides)
    at = dt.datetime.combine(TODAY, dt.time(8, 0), IST).astimezone(dt.UTC)
    job = (("alerts", alerts.run),)

    assert asyncio.run(jobs.hourly(settings, at - dt.timedelta(hours=1), job)) == []
    assert resend.sent == []
    assert asyncio.run(jobs.hourly(settings, at, job)) == []
    assert len(resend.sent) == 1


# ── The test email ───────────────────────────────────────────────────────────

def test_a_test_goes_to_the_callers_own_address_at_most_once_a_minute(joel, tara, resend, migrated_database_url):
    url = f"{ALERTS}/test"
    assert joel.post(url, json={"to": "x@example.com"}).status_code == 204
    assert [e["to"] for e in resend.sent] == [["joel@example.com"]]

    again = joel.post(url)
    assert again.status_code == 429 and again.headers["Retry-After"] == "60"
    assert tara.post(url).status_code == 204  # each member's own minute
    assert ok(joel.get(ALERTS))["enabled"] is False  # and it turns nothing on
    assert ok(joel.get(ALERTS))["days"]["vendor_payment"] == [14, 7, 1]

    rows(migrated_database_url, "UPDATE alert_preferences SET test_sent_at = now() - interval '61 seconds'")
    assert joel.post(url).status_code == 204


def test_a_refused_test_says_so_without_resends_words(joel, resend):
    resend.answers["joel@example.com"] = [(403, {"name": "invalid_api_key", "message": "API key is invalid"})]
    response = joel.post(f"{ALERTS}/test")

    assert response.status_code == 502
    assert response.json()["type"] == "/problems/email-failed"
    assert "API key" not in response.text


class TestNotSetUp:
    @pytest.fixture
    def settings_overrides(self):
        return {}

    def test_choices_are_kept_but_nothing_can_be_sent(self, joel):
        assert ok(joel.get(ALERTS))["available"] is False
        assert turn_on(joel, task=[3])["days"]["task"] == [3]
        response = joel.post(f"{ALERTS}/test")
        assert response.status_code == 503 and response.json()["type"] == "/problems/unavailable"


def test_alerts_need_a_session(api):
    assert api().get(ALERTS).status_code == 401
    assert api().post(f"{ALERTS}/test").status_code == 401
