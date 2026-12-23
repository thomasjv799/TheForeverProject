"""Our Journey and the honeymoon (#16). Both are the couple's together: full for
partners, nothing for coordinators and helpers, except a partner's personal
packing list, which the other partner sees only as packed/total
(docs/access.md).
"""

import pytest

from conftest import sign_in
from test_guests import join, made, ok

MEMORIES = "/api/v1/memories"
TRIP = "/api/v1/trip"
RESEARCH = "/api/v1/trip/research"
DAYS = "/api/v1/trip/days"
PACKING = "/api/v1/trip/packing"
TRIP_DOCUMENTS = "/api/v1/trip/documents"
FILES = "/api/v1/files"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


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
def outsider(api, google):
    browser = api()
    sign_in(browser, google, "someone@example.com", "Someone Else")
    return browser


def upload(browser):
    return made(browser.post(FILES, files={"file": ("photo.png", PNG, "image/png")}))


def my_id(browser):
    return ok(browser.get("/api/v1/me"))["member"]["id"]


def memory(browser, **fields):
    return made(browser.post(MEMORIES, json={"title": "Kozhikode", "date": "2021-10", **fields}))


# ── Our Journey ──────────────────────────────────────────────────────────────

def test_memories_are_listed_oldest_first_for_both_partners(joel, tara):
    memory(joel, title="The proposal", date="2026-01-10", place="Vagamon")
    memory(tara, title="The lost quiz", date="2021-10", place="Kozhikode", story="We were one point short.", tint="#EFE4D8")
    memory(joel, title="First trip", date="2023")
    got = ok(tara.get(MEMORIES))
    assert [m["title"] for m in got] == ["The lost quiz", "First trip", "The proposal"]
    assert got[0] == {**got[0], "date": "2021-10", "place": "Kozhikode", "story": "We were one point short.", "tint": "#EFE4D8", "photo": None}


def test_a_memory_needs_a_title_and_a_real_date(joel):
    assert joel.post(MEMORIES, json={"date": "2022"}).status_code == 400
    assert joel.post(MEMORIES, json={"title": "No date"}).status_code == 400
    for bad in ("March 2022", "2022-13", "2022-02-30", "22"):
        assert joel.post(MEMORIES, json={"title": "Bad", "date": bad}).status_code == 400, bad


def test_a_memory_is_edited_and_deleted(joel, tara):
    m = memory(joel)
    changed = ok(tara.patch(f"{MEMORIES}/{m['id']}", json={"story": "We both remember it differently.", "date": "2021-10-12"}))
    assert (changed["story"], changed["date"], changed["title"]) == ("We both remember it differently.", "2021-10-12", "Kozhikode")
    assert tara.delete(f"{MEMORIES}/{m['id']}").status_code == 204
    assert ok(joel.get(MEMORIES)) == []
    assert joel.patch(f"{MEMORIES}/{m['id']}", json={"title": "Gone"}).status_code == 404


def test_a_memory_photo_is_both_partners_and_goes_with_the_memory(joel, tara):
    f = upload(joel)
    m = memory(joel, photoFileId=f["id"])
    assert m["photo"]["id"] == f["id"]
    assert tara.get(f["url"]).status_code == 200
    replacement = upload(tara)
    assert ok(tara.patch(f"{MEMORIES}/{m['id']}", json={"photoFileId": replacement["id"]}))["photo"]["id"] == replacement["id"]
    assert joel.get(f["url"]).status_code == 404  # the replaced photo is deleted
    assert joel.delete(f"{MEMORIES}/{m['id']}").status_code == 204
    assert tara.get(replacement["url"]).status_code == 404


def test_a_memory_takes_only_your_own_unattached_upload(joel, tara):
    theirs = upload(tara)
    assert joel.post(MEMORIES, json={"title": "Sneaky", "date": "2022", "photoFileId": theirs["id"]}).status_code == 400
    mine = upload(joel)
    memory(joel, photoFileId=mine["id"])
    assert joel.post(MEMORIES, json={"title": "Twice", "date": "2022", "photoFileId": mine["id"]}).status_code == 409


def test_coordinators_never_see_our_journey(joel, susan):
    f = upload(joel)
    m = memory(joel, photoFileId=f["id"])
    assert susan.get(MEMORIES).status_code == 403
    assert susan.post(MEMORIES, json={"title": "Mine", "date": "2022"}).status_code == 403
    assert susan.patch(f"{MEMORIES}/{m['id']}", json={"title": "Mine"}).status_code == 403
    assert susan.delete(f"{MEMORIES}/{m['id']}").status_code == 403
    assert susan.get(f["url"]).status_code == 404


def test_memories_stay_in_their_wedding(joel, outsider):
    f = upload(joel)
    m = memory(joel, photoFileId=f["id"])
    assert ok(outsider.get(MEMORIES)) == []
    assert outsider.get(f["url"]).status_code == 404
    assert outsider.patch(f"{MEMORIES}/{m['id']}", json={"title": "Mine"}).status_code == 404
    assert outsider.delete(f"{MEMORIES}/{m['id']}").status_code == 404


# ── The trip and its research board ──────────────────────────────────────────

def research(browser, **fields):
    return made(browser.post(RESEARCH, json={"title": "Kyoto", "kind": "destination", **fields}))


def test_a_new_wedding_has_an_empty_undecided_trip(joel):
    assert ok(joel.get(TRIP)) == {
        "destination": "", "decided": False, "from": None, "to": None, "budget": 0, "booked": 0,
        "research": [], "days": [], "packing": {"shared": [], "mine": [], "partner": {"packed": 0, "total": 0}}, "documents": [],
    }


def test_partners_decide_a_destination_and_set_dates_and_budget(joel, tara):
    ok(joel.patch(TRIP, json={"destination": "Kyoto", "decided": True, "from": "2027-02-03", "to": "2027-02-12", "budget": 400000}))
    got = ok(tara.get(TRIP))
    assert (got["destination"], got["decided"], got["from"], got["to"], got["budget"]) == ("Kyoto", True, "2027-02-03", "2027-02-12", 400000)
    reopened = ok(tara.patch(TRIP, json={"decided": False, "from": None}))
    assert (reopened["decided"], reopened["from"], reopened["destination"]) == (False, None, "Kyoto")


def test_a_trip_cant_end_before_it_starts(joel):
    assert joel.patch(TRIP, json={"from": "2027-02-12", "to": "2027-02-03"}).status_code == 400
    ok(joel.patch(TRIP, json={"from": "2027-02-03"}))
    assert joel.patch(TRIP, json={"to": "2027-02-01"}).status_code == 400


def test_research_items_are_added_edited_and_deleted(joel, tara):
    r = research(joel, link="https://example.com/kyoto", notes="Cherry blossom is late Feb", price=250000)
    assert r == {**r, "kind": "destination", "status": "idea", "link": "https://example.com/kyoto", "notes": "Cherry blossom is late Feb", "price": 250000, "votes": {}}
    changed = ok(tara.patch(f"{RESEARCH}/{r['id']}", json={"status": "shortlisted", "price": None}))
    assert changed["status"] == "shortlisted" and "price" not in changed
    assert [x["id"] for x in ok(joel.get(TRIP))["research"]] == [r["id"]]
    assert joel.delete(f"{RESEARCH}/{r['id']}").status_code == 204
    assert ok(joel.get(TRIP))["research"] == []
    assert joel.delete(f"{RESEARCH}/{r['id']}").status_code == 404


def test_a_research_link_must_be_a_web_address(joel):
    for bad in ("javascript:alert(1)", "example.com", "ftp://example.com/x"):
        assert joel.post(RESEARCH, json={"title": "X", "kind": "stay", "link": bad}).status_code == 400, bad
    assert joel.post(RESEARCH, json={"title": "X", "kind": "cruise"}).status_code == 400


def test_booked_is_the_sum_of_booked_prices(joel):
    research(joel, title="Ryokan", kind="stay", price=120000, status="booked")
    research(joel, title="Flights", kind="flight", price=90000, status="booked")
    research(joel, title="Tea ceremony", kind="activity", price=8000, status="shortlisted")
    research(joel, title="Free walk", kind="activity", status="booked")
    assert ok(joel.get(TRIP))["booked"] == 210000


def test_each_partner_votes_once_and_can_change_or_clear_it(joel, tara):
    r = research(joel)
    t, h = my_id(joel), my_id(tara)
    assert ok(joel.put(f"{RESEARCH}/{r['id']}/vote", json={"vote": "up"}))["votes"] == {t: "up"}
    assert ok(tara.put(f"{RESEARCH}/{r['id']}/vote", json={"vote": "down"}))["votes"] == {t: "up", h: "down"}
    assert ok(tara.put(f"{RESEARCH}/{r['id']}/vote", json={"vote": "up"}))["votes"] == {t: "up", h: "up"}
    assert ok(joel.put(f"{RESEARCH}/{r['id']}/vote", json={"vote": None}))["votes"] == {h: "up"}
    assert ok(joel.get(TRIP))["research"][0]["votes"] == {h: "up"}
    assert joel.put(f"{RESEARCH}/{r['id']}/vote", json={"vote": "meh"}).status_code == 400
    assert joel.put(f"{RESEARCH}/{r['id']}/vote", json={}).status_code == 400
    assert joel.put(f"{RESEARCH}/nope/vote", json={"vote": "up"}).status_code == 404


def test_coordinators_never_see_the_honeymoon(joel, susan):
    r = research(joel)
    assert susan.get(TRIP).status_code == 403
    assert susan.patch(TRIP, json={"destination": "Goa"}).status_code == 403
    assert susan.post(RESEARCH, json={"title": "Goa", "kind": "destination"}).status_code == 403
    assert susan.patch(f"{RESEARCH}/{r['id']}", json={"title": "Goa"}).status_code == 403
    assert susan.delete(f"{RESEARCH}/{r['id']}").status_code == 403
    assert susan.put(f"{RESEARCH}/{r['id']}/vote", json={"vote": "up"}).status_code == 403


def test_the_trip_stays_in_its_wedding(joel, outsider):
    ok(joel.patch(TRIP, json={"destination": "Kyoto"}))
    r = research(joel)
    assert ok(outsider.get(TRIP))["destination"] == ""
    assert ok(outsider.get(TRIP))["research"] == []
    assert outsider.patch(f"{RESEARCH}/{r['id']}", json={"title": "Mine"}).status_code == 404
    assert outsider.put(f"{RESEARCH}/{r['id']}/vote", json={"vote": "up"}).status_code == 404
    assert outsider.delete(f"{RESEARCH}/{r['id']}").status_code == 404


# ── Days, packing and travel documents ───────────────────────────────────────

def test_itinerary_days_are_kept_in_date_order(joel, tara):
    later = made(joel.post(DAYS, json={"date": "2027-02-05", "title": "Arashiyama", "items": ["Bamboo grove", "Boat ride"]}))
    first = made(tara.post(DAYS, json={"date": "2027-02-03", "title": "Travel day"}))
    assert first["items"] == []
    assert [d["title"] for d in ok(joel.get(TRIP))["days"]] == ["Travel day", "Arashiyama"]
    changed = ok(tara.patch(f"{DAYS}/{later['id']}", json={"items": ["Bamboo grove"]}))
    assert changed == {"id": later["id"], "date": "2027-02-05", "title": "Arashiyama", "items": ["Bamboo grove"]}
    assert joel.post(DAYS, json={"title": "No date"}).status_code == 400
    assert joel.delete(f"{DAYS}/{first['id']}").status_code == 204
    assert [d["id"] for d in ok(joel.get(TRIP))["days"]] == [later["id"]]
    assert joel.patch(f"{DAYS}/{first['id']}", json={"title": "Gone"}).status_code == 404


def test_the_shared_packing_list_is_both_partners(joel, tara):
    p = made(joel.post(PACKING, json={"item": "Adapter plugs", "list": "shared"}))
    assert (p["list"], p["packed"], p["owner"]) == ("shared", False, None)
    assert ok(tara.patch(f"{PACKING}/{p['id']}", json={"packed": True}))["packed"] is True
    assert [x["item"] for x in ok(joel.get(TRIP))["packing"]["shared"]] == ["Adapter plugs"]
    assert tara.delete(f"{PACKING}/{p['id']}").status_code == 204
    assert ok(joel.get(TRIP))["packing"]["shared"] == []


def test_a_personal_packing_list_is_status_only_to_the_other_partner(joel, tara):
    mine = made(joel.post(PACKING, json={"item": "Linen shirts", "list": "mine"}))
    made(joel.post(PACKING, json={"item": "Camera", "list": "mine", "packed": True}))
    assert mine["owner"] == my_id(joel)
    assert [x["item"] for x in ok(joel.get(TRIP))["packing"]["mine"]] == ["Linen shirts", "Camera"]
    theirs = ok(tara.get(TRIP))["packing"]
    assert theirs["mine"] == [] and theirs["shared"] == []
    assert theirs["partner"] == {"packed": 1, "total": 2}
    assert ok(joel.get(TRIP))["packing"]["partner"] == {"packed": 0, "total": 0}
    assert tara.patch(f"{PACKING}/{mine['id']}", json={"packed": True}).status_code == 404
    assert tara.delete(f"{PACKING}/{mine['id']}").status_code == 404
    assert ok(joel.get(TRIP))["packing"]["mine"][0]["packed"] is False


def test_moving_a_packing_item_between_lists(joel, tara):
    p = made(joel.post(PACKING, json={"item": "Sunscreen", "list": "mine"}))
    assert ok(joel.patch(f"{PACKING}/{p['id']}", json={"list": "shared"}))["owner"] is None
    assert [x["id"] for x in ok(tara.get(TRIP))["packing"]["shared"]] == [p["id"]]
    taken = ok(tara.patch(f"{PACKING}/{p['id']}", json={"list": "mine"}))
    assert taken["owner"] == my_id(tara)
    assert ok(joel.get(TRIP))["packing"]["partner"] == {"packed": 0, "total": 1}


def test_a_packing_item_needs_its_name_and_list(joel):
    assert joel.post(PACKING, json={"item": "Hat"}).status_code == 400
    assert joel.post(PACKING, json={"list": "shared"}).status_code == 400
    assert joel.post(PACKING, json={"item": "Hat", "list": "partner"}).status_code == 400


def test_travel_documents_are_ticked_and_can_hold_a_file(joel, tara):
    d = made(joel.post(TRIP_DOCUMENTS, json={"name": "Visa"}))
    assert (d["done"], d["file"]) == (False, None)
    f = upload(tara)
    attached = ok(tara.patch(f"{TRIP_DOCUMENTS}/{d['id']}", json={"done": True, "fileId": f["id"]}))
    assert attached["done"] is True and attached["file"]["id"] == f["id"]
    assert joel.get(f["url"]).status_code == 200
    assert ok(joel.get(TRIP))["documents"] == [attached]
    assert ok(joel.patch(f"{TRIP_DOCUMENTS}/{d['id']}", json={"fileId": None}))["file"] is None
    assert tara.get(f["url"]).status_code == 404  # a removed file is deleted
    g = upload(joel)
    d2 = made(joel.post(TRIP_DOCUMENTS, json={"name": "Insurance", "fileId": g["id"]}))
    assert joel.delete(f"{TRIP_DOCUMENTS}/{d2['id']}").status_code == 204
    assert joel.get(g["url"]).status_code == 404
    assert joel.post(TRIP_DOCUMENTS, json={"done": True}).status_code == 400


def test_coordinators_reach_no_days_packing_or_documents(joel, susan):
    day = made(joel.post(DAYS, json={"date": "2027-02-03", "title": "Travel day"}))
    p = made(joel.post(PACKING, json={"item": "Adapter", "list": "shared"}))
    f = upload(joel)
    d = made(joel.post(TRIP_DOCUMENTS, json={"name": "Visa", "fileId": f["id"]}))
    assert susan.post(DAYS, json={"date": "2027-02-03", "title": "Mine"}).status_code == 403
    assert susan.patch(f"{DAYS}/{day['id']}", json={"title": "Mine"}).status_code == 403
    assert susan.post(PACKING, json={"item": "x", "list": "shared"}).status_code == 403
    assert susan.patch(f"{PACKING}/{p['id']}", json={"packed": True}).status_code == 403
    assert susan.post(TRIP_DOCUMENTS, json={"name": "x"}).status_code == 403
    assert susan.delete(f"{TRIP_DOCUMENTS}/{d['id']}").status_code == 403
    assert susan.get(f["url"]).status_code == 404


def test_days_packing_and_documents_stay_in_their_wedding(joel, outsider):
    day = made(joel.post(DAYS, json={"date": "2027-02-03", "title": "Travel day"}))
    p = made(joel.post(PACKING, json={"item": "Adapter", "list": "shared"}))
    made(joel.post(PACKING, json={"item": "Linen shirts", "list": "mine", "packed": True}))
    f = upload(joel)
    d = made(joel.post(TRIP_DOCUMENTS, json={"name": "Visa", "fileId": f["id"]}))
    got = ok(outsider.get(TRIP))
    assert (got["days"], got["packing"]["shared"], got["packing"]["partner"], got["documents"]) == ([], [], {"packed": 0, "total": 0}, [])
    assert outsider.patch(f"{DAYS}/{day['id']}", json={"title": "x"}).status_code == 404
    assert outsider.patch(f"{PACKING}/{p['id']}", json={"packed": True}).status_code == 404
    assert outsider.patch(f"{TRIP_DOCUMENTS}/{d['id']}", json={"done": True}).status_code == 404
    assert outsider.delete(f"{TRIP_DOCUMENTS}/{d['id']}").status_code == 404
    assert outsider.get(f["url"]).status_code == 404
