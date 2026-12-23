"""Decisions (#64): a question, the options weighed, the one chosen, who
decided, when and why. Partners only (docs/access.md).
"""

import pytest

from conftest import sign_in
from forever_api.tasks import today
from test_guests import join, made, ok

DECISIONS = "/api/v1/decisions"


@pytest.fixture
def joel(api, google):
    browser = api()
    sign_in(browser, google, "joel@example.com", "Joel Maruthodi")
    return browser


@pytest.fixture
def tara(api, google, joel):
    return join(api, google, joel, "tara@example.com", "Tara Joel", "partner")


def my_id(browser):
    return ok(browser.get("/api/v1/me"))["member"]["id"]


def decision(browser, question="Which caterer?", options=("Kayal Caterers", "Malabar Feast"), **fields):
    return made(browser.post(DECISIONS, json={"question": question, "options": [{"label": o} for o in options], **fields}))


def edit(browser, made_, **fields):
    return ok(browser.patch(f"{DECISIONS}/{made_['id']}", json=fields))


def refused(response, words=""):
    assert response.status_code == 400, response.text
    assert words in response.json()["title"]


# ── Logging one ──────────────────────────────────────────────────────────────

def test_a_decision_stays_open_until_an_option_is_chosen(joel, tara):
    logged = decision(joel)
    assert logged == {
        "id": logged["id"], "question": "Which caterer?", "options": logged["options"], "chosenOptionId": None,
        "deciders": [], "date": None, "reason": "", "link": None, "createdBy": my_id(joel),
        "updatedAt": logged["updatedAt"],
    }
    assert [o["label"] for o in logged["options"]] == ["Kayal Caterers", "Malabar Feast"]
    assert ok(tara.get(DECISIONS)) == [logged]

    chosen = edit(tara, logged, chosenOptionId=logged["options"][1]["id"], reason="Their appam won the tasting.")
    assert chosen["chosenOptionId"] == logged["options"][1]["id"]
    assert (chosen["date"], chosen["reason"]) == (today().isoformat(), "Their appam won the tasting.")


def test_a_question_alone_is_enough(joel):
    assert made(joel.post(DECISIONS, json={"question": "  Live music or a DJ? "}))["question"] == "Live music or a DJ?"
    refused(joel.post(DECISIONS, json={"options": [{"label": "A"}]}))
    refused(joel.post(DECISIONS, json={"question": "   "}))


def test_options_are_trimmed_and_never_blank(joel):
    assert decision(joel, options=["  Church hall "])["options"][0]["label"] == "Church hall"
    refused(joel.post(DECISIONS, json={"question": "Where?", "options": [{"label": "Church hall"}, {"label": "  "}]}))


def test_a_decision_already_made_is_logged_with_its_date_and_deciders(joel, tara):
    both = sorted([my_id(joel), my_id(tara)])
    logged = decision(joel, chosenIndex=0, date="2026-05-02", deciders=both)
    assert (logged["chosenOptionId"], logged["date"], logged["deciders"]) == (logged["options"][0]["id"], "2026-05-02", both)


def test_open_ones_are_listed_first_then_the_latest_decided(joel):
    decision(joel, "Older", chosenIndex=0, date="2026-02-01")
    decision(joel, "Open")
    decision(joel, "Newer", chosenIndex=0, date="2026-04-01")
    assert [d["question"] for d in ok(joel.get(DECISIONS))] == ["Open", "Newer", "Older"]


# ── The choice ───────────────────────────────────────────────────────────────

def test_the_choice_must_be_one_of_its_own_options(joel):
    logged, other = decision(joel), decision(joel, "Which church?")
    path = f"{DECISIONS}/{logged['id']}"
    refused(joel.patch(path, json={"chosenOptionId": other["options"][0]["id"]}), "chosenOptionId")
    refused(joel.patch(path, json={"chosenIndex": 0}), "chosenIndex")
    refused(joel.patch(path, json={"options": [{"label": "One"}], "chosenIndex": 1}), "chosenIndex")
    refused(joel.patch(path, json={"options": [{"label": "One"}], "chosenIndex": 0, "chosenOptionId": None}), "not both")
    refused(joel.patch(path, json={"options": [{"id": other["options"][0]["id"], "label": "Taken"}]}), "option's id")
    twice = {"id": logged["options"][0]["id"], "label": "Twice"}
    refused(joel.patch(path, json={"options": [twice, twice]}), "option's id")
    assert {d["id"]: d for d in ok(joel.get(DECISIONS))} == {logged["id"]: logged, other["id"]: other}


def test_editing_and_reordering_options_keeps_their_ids_and_the_choice(joel):
    logged = decision(joel, chosenIndex=1, date="2026-05-02")
    grace, malabar = logged["options"]
    got = edit(joel, logged, options=[{"id": malabar["id"], "label": "Malabar Feast, Thrissur"}, {"label": "Taj"}, grace])
    assert [o["label"] for o in got["options"]] == ["Malabar Feast, Thrissur", "Taj", "Kayal Caterers"]
    assert (got["options"][0]["id"], got["options"][2]["id"]) == (malabar["id"], grace["id"])
    assert (got["chosenOptionId"], got["date"]) == (malabar["id"], "2026-05-02")


def test_choosing_an_option_added_in_the_same_edit(joel):
    logged = decision(joel)
    got = edit(joel, logged, options=[*logged["options"], {"label": "Taj"}], chosenIndex=2)
    assert got["chosenOptionId"] == got["options"][2]["id"]


def test_removing_the_chosen_option_reopens_it(joel):
    logged = decision(joel, chosenIndex=1)
    got = edit(joel, logged, options=[logged["options"][0]])
    assert (got["chosenOptionId"], got["date"], len(got["options"])) == (None, None, 1)


def test_an_edit_from_before_the_other_partners_is_refused_and_changes_nothing(joel, tara):
    logged = decision(joel)
    path = f"{DECISIONS}/{logged['id']}"
    hers = edit(tara, logged, options=[*logged["options"], {"label": "Taj"}], chosenIndex=2, reason="Best", ifUpdatedAt=logged["updatedAt"])
    grace, malabar = logged["options"]
    reworded = {"options": [{"id": grace["id"], "label": "Grace"}, malabar]}
    for stale in (reworded, {"chosenOptionId": grace["id"]}):
        late = joel.patch(path, json={**stale, "ifUpdatedAt": logged["updatedAt"]})
        assert (late.status_code, late.json()["type"]) == (409, "/problems/decision-changed")
        assert ok(joel.get(DECISIONS)) == [hers]
    assert edit(joel, logged, options=[*hers["options"][1:]], ifUpdatedAt=hers["updatedAt"])["chosenOptionId"] == hers["chosenOptionId"]
    refused(joel.patch(path, json={"question": "Q", "ifUpdatedAt": "yesterday"}))


def test_a_date_goes_with_a_choice(joel):
    refused(joel.post(DECISIONS, json={"question": "Open?", "date": "2026-05-02"}), "date")
    logged = decision(joel, chosenIndex=0, date="2026-05-02")
    first, second = (o["id"] for o in logged["options"])
    assert edit(joel, logged, chosenOptionId=first, reason="Same choice")["date"] == "2026-05-02"
    assert edit(joel, logged, chosenOptionId=second)["date"] == today().isoformat()  # another choice, made today
    assert edit(joel, logged, chosenOptionId=first, date="2026-05-02")["date"] == "2026-05-02"
    assert edit(joel, logged, date=None)["date"] == today().isoformat()
    assert edit(joel, logged, chosenOptionId=None)["date"] is None


# ── Who decides, and what it is about ────────────────────────────────────────

def test_only_partners_decide(api, google, joel, tara):
    susan = join(api, google, joel, "susan@example.com", "Mary Karott", "coordinator", scope={"sides": ["bride"]})
    refused(joel.post(DECISIONS, json={"question": "Q", "deciders": [my_id(susan)]}), "partners")
    refused(joel.post(DECISIONS, json={"question": "Q", "deciders": ["nobody"]}), "partners")
    assert ok(joel.get(DECISIONS)) == []
    logged = decision(joel, deciders=[my_id(joel)])
    assert edit(joel, logged, deciders=[my_id(tara)])["deciders"] == [my_id(tara)]
    assert edit(joel, logged, deciders=[])["deciders"] == []


def test_a_decider_who_is_no_longer_a_partner_stays_until_removed(joel, tara):
    his, hers = my_id(joel), my_id(tara)
    logged = decision(joel, deciders=[hers])
    other = decision(joel, "Which church?")
    ok(joel.patch(f"/api/v1/members/{hers}", json={"role": "coordinator", "scope": {"sides": ["bride"]}}))
    assert edit(joel, logged, deciders=[hers, his])["deciders"] == sorted([his, hers])
    refused(joel.patch(f"{DECISIONS}/{other['id']}", json={"deciders": [hers]}), "partners")
    assert edit(joel, logged, deciders=[his])["deciders"] == [his]
    refused(joel.patch(f"{DECISIONS}/{logged['id']}", json={"deciders": [hers, his]}), "partners")


def linkable(browser):
    return {
        "vendor": (made(browser.post("/api/v1/vendors", json={"name": "Kayal Caterers", "category": "Catering"})), "/api/v1/vendors"),
        "function": (made(browser.post("/api/v1/functions", json={"name": "Reception", "date": "2027-02-13"})), "/api/v1/functions"),
        "task": (made(browser.post("/api/v1/tasks", json={"title": "Book the choir"})), "/api/v1/tasks"),
        "budgetCategory": (made(browser.post("/api/v1/budget/categories", json={"name": "Flowers", "budget": 50000})), "/api/v1/budget/categories"),
    }


def test_a_link_names_its_item_and_goes_when_the_item_does(joel):
    logged = decision(joel)
    for kind, (item, path) in linkable(joel).items():
        link = {"type": kind, "id": item["id"]}
        assert edit(joel, logged, link=link)["link"] == {**link, "label": item.get("name") or item["title"]}
        assert joel.delete(f"{path}/{item['id']}").status_code == 204, kind
        assert ok(joel.get(DECISIONS))[0]["link"] is None, kind


def test_a_link_can_be_changed_and_removed(joel):
    items = linkable(joel)
    logged = decision(joel, link={"type": "vendor", "id": items["vendor"][0]["id"]})
    assert edit(joel, logged, link={"type": "task", "id": items["task"][0]["id"]})["link"]["type"] == "task"
    assert edit(joel, logged, link=None)["link"] is None


def test_a_link_stays_inside_the_wedding(api, google, joel):
    outsider = api()
    sign_in(outsider, google, "someone@example.com", "Someone Else")
    for kind, (item, _) in linkable(outsider).items():
        refused(joel.post(DECISIONS, json={"question": "Q", "link": {"type": kind, "id": item["id"]}}), "link")
    refused(joel.post(DECISIONS, json={"question": "Q", "link": {"type": "guest", "id": "x"}}))
    theirs = decision(outsider)
    assert joel.patch(f"{DECISIONS}/{theirs['id']}", json={"question": "Mine now"}).status_code == 404
    assert joel.delete(f"{DECISIONS}/{theirs['id']}").status_code == 404
    assert ok(joel.get(DECISIONS)) == []


def test_a_link_to_a_private_task_reads_as_no_link_to_the_other_partner(joel, tara):
    surprise = made(joel.post("/api/v1/tasks", json={"title": "Plan the surprise", "visibility": "private"}))
    link = {"type": "task", "id": surprise["id"]}
    refused(tara.post(DECISIONS, json={"question": "Q", "link": link}), "link")
    logged = decision(joel, link=link)
    assert logged["link"]["label"] == "Plan the surprise"

    [seen] = ok(tara.get(DECISIONS))
    assert seen["link"] is None
    assert edit(tara, logged, reason="Because")["link"] is None
    # Her edit left the link she can't see alone.
    assert ok(joel.get(DECISIONS))[0]["link"]["id"] == surprise["id"]


# ── Deleting, access and activity ────────────────────────────────────────────

def test_deleting_a_decision(joel, tara):
    logged = decision(joel)
    assert tara.delete(f"{DECISIONS}/{logged['id']}").status_code == 204
    assert ok(joel.get(DECISIONS)) == []
    assert joel.delete(f"{DECISIONS}/{logged['id']}").status_code == 404


@pytest.mark.parametrize("role,extra", [("coordinator", {"scope": {"sides": ["bride"]}}), ("helper", {})])
def test_coordinators_and_helpers_have_no_decisions(api, google, joel, role, extra):
    logged = decision(joel)
    them = join(api, google, joel, "other@example.com", "Someone Helping", role, **extra)
    path = f"{DECISIONS}/{logged['id']}"
    assert them.get(DECISIONS).status_code == 403
    assert them.post(DECISIONS, json={"question": "Q"}).status_code == 403
    assert them.patch(path, json={"question": "Q"}).status_code == 403
    assert them.delete(path).status_code == 403
    assert "decision" not in {e["object"]["type"] for e in ok(them.get("/api/v1/activity"))}


def test_the_activity_log_follows_a_decision(joel, tara):
    logged = decision(joel)
    edit(joel, logged, reason="Still thinking")
    edit(joel, logged, chosenOptionId=logged["options"][0]["id"])
    edit(joel, logged, chosenOptionId=None)
    joel.delete(f"{DECISIONS}/{logged['id']}")
    feed = [e for e in ok(tara.get("/api/v1/activity")) if e["object"]["type"] == "decision"]
    assert [e["verb"] for e in feed] == ["deleted", "reopened", "decided", "updated", "created"]
    assert feed[2]["change"] == {"field": "choice", "from": None, "to": "Kayal Caterers"}
    assert {e["object"]["label"] for e in feed} == {"Which caterer?"}
