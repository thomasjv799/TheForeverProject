"""Decisions (#64): a question, the options weighed, the one chosen, who
decided, when and why. Partners only (docs/access.md).
"""

import pytest

from conftest import sign_in
from forever_api.tasks import today
from test_guests import join, made, ok

DECISIONS = "/api/v1/decisions"


@pytest.fixture
def thomas(api, google):
    browser = api()
    sign_in(browser, google, "thomas@example.com", "Thomas Varghese")
    return browser


@pytest.fixture
def helena(api, google, thomas):
    return join(api, google, thomas, "helena@example.com", "Helena Thomas", "partner")


def my_id(browser):
    return ok(browser.get("/api/v1/me"))["member"]["id"]


def decision(browser, question="Which caterer?", options=("Grace Caterers", "Malabar Feast"), **fields):
    return made(browser.post(DECISIONS, json={"question": question, "options": [{"label": o} for o in options], **fields}))


def edit(browser, made_, **fields):
    return ok(browser.patch(f"{DECISIONS}/{made_['id']}", json=fields))


def refused(response, words=""):
    assert response.status_code == 400, response.text
    assert words in response.json()["title"]


# ── Logging one ──────────────────────────────────────────────────────────────

def test_a_decision_stays_open_until_an_option_is_chosen(thomas, helena):
    logged = decision(thomas)
    assert logged == {
        "id": logged["id"], "question": "Which caterer?", "options": logged["options"], "chosenOptionId": None,
        "deciders": [], "date": None, "reason": "", "link": None, "createdBy": my_id(thomas),
        "updatedAt": logged["updatedAt"],
    }
    assert [o["label"] for o in logged["options"]] == ["Grace Caterers", "Malabar Feast"]
    assert ok(helena.get(DECISIONS)) == [logged]

    chosen = edit(helena, logged, chosenOptionId=logged["options"][1]["id"], reason="Their appam won the tasting.")
    assert chosen["chosenOptionId"] == logged["options"][1]["id"]
    assert (chosen["date"], chosen["reason"]) == (today().isoformat(), "Their appam won the tasting.")


def test_a_question_alone_is_enough(thomas):
    assert made(thomas.post(DECISIONS, json={"question": "  Live music or a DJ? "}))["question"] == "Live music or a DJ?"
    refused(thomas.post(DECISIONS, json={"options": [{"label": "A"}]}))
    refused(thomas.post(DECISIONS, json={"question": "   "}))


def test_options_are_trimmed_and_never_blank(thomas):
    assert decision(thomas, options=["  Church hall "])["options"][0]["label"] == "Church hall"
    refused(thomas.post(DECISIONS, json={"question": "Where?", "options": [{"label": "Church hall"}, {"label": "  "}]}))


def test_a_decision_already_made_is_logged_with_its_date_and_deciders(thomas, helena):
    both = sorted([my_id(thomas), my_id(helena)])
    logged = decision(thomas, chosenIndex=0, date="2026-05-02", deciders=both)
    assert (logged["chosenOptionId"], logged["date"], logged["deciders"]) == (logged["options"][0]["id"], "2026-05-02", both)


def test_open_ones_are_listed_first_then_the_latest_decided(thomas):
    decision(thomas, "Older", chosenIndex=0, date="2026-02-01")
    decision(thomas, "Open")
    decision(thomas, "Newer", chosenIndex=0, date="2026-04-01")
    assert [d["question"] for d in ok(thomas.get(DECISIONS))] == ["Open", "Newer", "Older"]


# ── The choice ───────────────────────────────────────────────────────────────

def test_the_choice_must_be_one_of_its_own_options(thomas):
    logged, other = decision(thomas), decision(thomas, "Which church?")
    path = f"{DECISIONS}/{logged['id']}"
    refused(thomas.patch(path, json={"chosenOptionId": other["options"][0]["id"]}), "chosenOptionId")
    refused(thomas.patch(path, json={"chosenIndex": 0}), "chosenIndex")
    refused(thomas.patch(path, json={"options": [{"label": "One"}], "chosenIndex": 1}), "chosenIndex")
    refused(thomas.patch(path, json={"options": [{"label": "One"}], "chosenIndex": 0, "chosenOptionId": None}), "not both")
    refused(thomas.patch(path, json={"options": [{"id": other["options"][0]["id"], "label": "Taken"}]}), "option's id")
    twice = {"id": logged["options"][0]["id"], "label": "Twice"}
    refused(thomas.patch(path, json={"options": [twice, twice]}), "option's id")
    assert {d["id"]: d for d in ok(thomas.get(DECISIONS))} == {logged["id"]: logged, other["id"]: other}


def test_editing_and_reordering_options_keeps_their_ids_and_the_choice(thomas):
    logged = decision(thomas, chosenIndex=1, date="2026-05-02")
    grace, malabar = logged["options"]
    got = edit(thomas, logged, options=[{"id": malabar["id"], "label": "Malabar Feast, Thrissur"}, {"label": "Taj"}, grace])
    assert [o["label"] for o in got["options"]] == ["Malabar Feast, Thrissur", "Taj", "Grace Caterers"]
    assert (got["options"][0]["id"], got["options"][2]["id"]) == (malabar["id"], grace["id"])
    assert (got["chosenOptionId"], got["date"]) == (malabar["id"], "2026-05-02")


def test_choosing_an_option_added_in_the_same_edit(thomas):
    logged = decision(thomas)
    got = edit(thomas, logged, options=[*logged["options"], {"label": "Taj"}], chosenIndex=2)
    assert got["chosenOptionId"] == got["options"][2]["id"]


def test_removing_the_chosen_option_reopens_it(thomas):
    logged = decision(thomas, chosenIndex=1)
    got = edit(thomas, logged, options=[logged["options"][0]])
    assert (got["chosenOptionId"], got["date"], len(got["options"])) == (None, None, 1)


def test_an_edit_from_before_the_other_partners_is_refused_and_changes_nothing(thomas, helena):
    logged = decision(thomas)
    path = f"{DECISIONS}/{logged['id']}"
    hers = edit(helena, logged, options=[*logged["options"], {"label": "Taj"}], chosenIndex=2, reason="Best", ifUpdatedAt=logged["updatedAt"])
    grace, malabar = logged["options"]
    reworded = {"options": [{"id": grace["id"], "label": "Grace"}, malabar]}
    for stale in (reworded, {"chosenOptionId": grace["id"]}):
        late = thomas.patch(path, json={**stale, "ifUpdatedAt": logged["updatedAt"]})
        assert (late.status_code, late.json()["type"]) == (409, "/problems/decision-changed")
        assert ok(thomas.get(DECISIONS)) == [hers]
    assert edit(thomas, logged, options=[*hers["options"][1:]], ifUpdatedAt=hers["updatedAt"])["chosenOptionId"] == hers["chosenOptionId"]
    refused(thomas.patch(path, json={"question": "Q", "ifUpdatedAt": "yesterday"}))


def test_a_date_goes_with_a_choice(thomas):
    refused(thomas.post(DECISIONS, json={"question": "Open?", "date": "2026-05-02"}), "date")
    logged = decision(thomas, chosenIndex=0, date="2026-05-02")
    first, second = (o["id"] for o in logged["options"])
    assert edit(thomas, logged, chosenOptionId=first, reason="Same choice")["date"] == "2026-05-02"
    assert edit(thomas, logged, chosenOptionId=second)["date"] == today().isoformat()  # another choice, made today
    assert edit(thomas, logged, chosenOptionId=first, date="2026-05-02")["date"] == "2026-05-02"
    assert edit(thomas, logged, date=None)["date"] == today().isoformat()
    assert edit(thomas, logged, chosenOptionId=None)["date"] is None


# ── Who decides, and what it is about ────────────────────────────────────────

def test_only_partners_decide(api, google, thomas, helena):
    amma = join(api, google, thomas, "amma@example.com", "Mary Joseph", "coordinator", scope={"sides": ["bride"]})
    refused(thomas.post(DECISIONS, json={"question": "Q", "deciders": [my_id(amma)]}), "partners")
    refused(thomas.post(DECISIONS, json={"question": "Q", "deciders": ["nobody"]}), "partners")
    assert ok(thomas.get(DECISIONS)) == []
    logged = decision(thomas, deciders=[my_id(thomas)])
    assert edit(thomas, logged, deciders=[my_id(helena)])["deciders"] == [my_id(helena)]
    assert edit(thomas, logged, deciders=[])["deciders"] == []


def test_a_decider_who_is_no_longer_a_partner_stays_until_removed(thomas, helena):
    his, hers = my_id(thomas), my_id(helena)
    logged = decision(thomas, deciders=[hers])
    other = decision(thomas, "Which church?")
    ok(thomas.patch(f"/api/v1/members/{hers}", json={"role": "coordinator", "scope": {"sides": ["bride"]}}))
    assert edit(thomas, logged, deciders=[hers, his])["deciders"] == sorted([his, hers])
    refused(thomas.patch(f"{DECISIONS}/{other['id']}", json={"deciders": [hers]}), "partners")
    assert edit(thomas, logged, deciders=[his])["deciders"] == [his]
    refused(thomas.patch(f"{DECISIONS}/{logged['id']}", json={"deciders": [hers, his]}), "partners")


def linkable(browser):
    return {
        "vendor": (made(browser.post("/api/v1/vendors", json={"name": "Grace Caterers", "category": "Catering"})), "/api/v1/vendors"),
        "function": (made(browser.post("/api/v1/functions", json={"name": "Reception", "date": "2027-01-30"})), "/api/v1/functions"),
        "task": (made(browser.post("/api/v1/tasks", json={"title": "Book the choir"})), "/api/v1/tasks"),
        "budgetCategory": (made(browser.post("/api/v1/budget/categories", json={"name": "Flowers", "budget": 50000})), "/api/v1/budget/categories"),
    }


def test_a_link_names_its_item_and_goes_when_the_item_does(thomas):
    logged = decision(thomas)
    for kind, (item, path) in linkable(thomas).items():
        link = {"type": kind, "id": item["id"]}
        assert edit(thomas, logged, link=link)["link"] == {**link, "label": item.get("name") or item["title"]}
        assert thomas.delete(f"{path}/{item['id']}").status_code == 204, kind
        assert ok(thomas.get(DECISIONS))[0]["link"] is None, kind


def test_a_link_can_be_changed_and_removed(thomas):
    items = linkable(thomas)
    logged = decision(thomas, link={"type": "vendor", "id": items["vendor"][0]["id"]})
    assert edit(thomas, logged, link={"type": "task", "id": items["task"][0]["id"]})["link"]["type"] == "task"
    assert edit(thomas, logged, link=None)["link"] is None


def test_a_link_stays_inside_the_wedding(api, google, thomas):
    outsider = api()
    sign_in(outsider, google, "someone@example.com", "Someone Else")
    for kind, (item, _) in linkable(outsider).items():
        refused(thomas.post(DECISIONS, json={"question": "Q", "link": {"type": kind, "id": item["id"]}}), "link")
    refused(thomas.post(DECISIONS, json={"question": "Q", "link": {"type": "guest", "id": "x"}}))
    theirs = decision(outsider)
    assert thomas.patch(f"{DECISIONS}/{theirs['id']}", json={"question": "Mine now"}).status_code == 404
    assert thomas.delete(f"{DECISIONS}/{theirs['id']}").status_code == 404
    assert ok(thomas.get(DECISIONS)) == []


def test_a_link_to_a_private_task_reads_as_no_link_to_the_other_partner(thomas, helena):
    surprise = made(thomas.post("/api/v1/tasks", json={"title": "Plan the surprise", "visibility": "private"}))
    link = {"type": "task", "id": surprise["id"]}
    refused(helena.post(DECISIONS, json={"question": "Q", "link": link}), "link")
    logged = decision(thomas, link=link)
    assert logged["link"]["label"] == "Plan the surprise"

    [seen] = ok(helena.get(DECISIONS))
    assert seen["link"] is None
    assert edit(helena, logged, reason="Because")["link"] is None
    # Her edit left the link she can't see alone.
    assert ok(thomas.get(DECISIONS))[0]["link"]["id"] == surprise["id"]


# ── Deleting, access and activity ────────────────────────────────────────────

def test_deleting_a_decision(thomas, helena):
    logged = decision(thomas)
    assert helena.delete(f"{DECISIONS}/{logged['id']}").status_code == 204
    assert ok(thomas.get(DECISIONS)) == []
    assert thomas.delete(f"{DECISIONS}/{logged['id']}").status_code == 404


@pytest.mark.parametrize("role,extra", [("coordinator", {"scope": {"sides": ["bride"]}}), ("helper", {})])
def test_coordinators_and_helpers_have_no_decisions(api, google, thomas, role, extra):
    logged = decision(thomas)
    them = join(api, google, thomas, "other@example.com", "Someone Helping", role, **extra)
    path = f"{DECISIONS}/{logged['id']}"
    assert them.get(DECISIONS).status_code == 403
    assert them.post(DECISIONS, json={"question": "Q"}).status_code == 403
    assert them.patch(path, json={"question": "Q"}).status_code == 403
    assert them.delete(path).status_code == 403
    assert "decision" not in {e["object"]["type"] for e in ok(them.get("/api/v1/activity"))}


def test_the_activity_log_follows_a_decision(thomas, helena):
    logged = decision(thomas)
    edit(thomas, logged, reason="Still thinking")
    edit(thomas, logged, chosenOptionId=logged["options"][0]["id"])
    edit(thomas, logged, chosenOptionId=None)
    thomas.delete(f"{DECISIONS}/{logged['id']}")
    feed = [e for e in ok(helena.get("/api/v1/activity")) if e["object"]["type"] == "decision"]
    assert [e["verb"] for e in feed] == ["deleted", "reopened", "decided", "updated", "created"]
    assert feed[2]["change"] == {"field": "choice", "from": None, "to": "Grace Caterers"}
    assert {e["object"]["label"] for e in feed} == {"Which caterer?"}
