"""Guest logistics (#12): hotels and rooms, pickups, reception seating with
table capacity enforced, and day-of check-in with the live headcount; and who
may do what (docs/access.md: Hotels, pickups, seating; Seating; Check-in)."""

import pytest

from conftest import sign_in
from test_guests import FUNCTIONS, GUESTS, HOUSEHOLDS, guest, household, join, made, ok

HOTELS = "/api/v1/hotels"
PICKUPS = "/api/v1/pickups"
TABLES = "/api/v1/tables"
CHECKIN = "/api/v1/checkin"


@pytest.fixture
def joel(api, google):
    browser = api()
    sign_in(browser, google, "joel@example.com", "Joel Maruthodi")
    return browser


@pytest.fixture
def fn(joel):
    def add(name, guest_event=True):
        return made(joel.post(FUNCTIONS, json={"name": name, "date": "2027-02-13", "guestEvent": guest_event}))["id"]
    return {"reception": add("Reception"), "manthrakodi": add("Manthrakodi", guest_event=False)}


@pytest.fixture
def susan(api, google, joel):
    return join(api, google, joel, "susan@example.com", "Mary Karott", "coordinator", scope={"sides": ["bride"]})


@pytest.fixture
def nevin(api, google, joel):
    return join(api, google, joel, "nevin@example.com", "Nevin", "helper")


@pytest.fixture
def kunnels(joel, fn):
    """Bride's side: 3 heads, all coming to the reception."""
    home = household(joel, "The Kunnels", "bride")
    a = guest(joel, home, "Babu & Mini Kunnel", headcount=2, rsvp={fn["reception"]: "yes"})
    b = guest(joel, home, "Anu Kunnel", rsvp={fn["reception"]: "yes"})
    return {"home": home, "a": a, "b": b}


@pytest.fixture
def menons(joel, fn):
    """Groom's side: 4 heads coming, 1 maybe."""
    home = household(joel, "The Menons", "groom")
    g = guest(joel, home, "Ravi Menon", headcount=4, rsvp={fn["reception"]: "yes"})
    m = guest(joel, home, "Meera Menon", rsvp={fn["reception"]: "maybe"})
    return {"home": home, "g": g, "m": m}


@pytest.fixture
def aida(joel):
    return made(joel.post(HOTELS, json={"name": "Hotel Aida", "totalRooms": 10, "rooms": ["101", "102", "103"], "distance": "2 km"}))


def table(browser, number, capacity, **fields):
    return made(browser.post(TABLES, json={"number": number, "capacity": capacity, **fields}))


def seat(browser, home, tbl):
    return browser.put(f"{HOUSEHOLDS}/{home['id']}/seat", json={"tableId": tbl["id"] if tbl else None})


# ── Hotels and rooms ─────────────────────────────────────────────────────────

def test_a_guest_who_needs_a_room_gets_one_and_the_hotel_counts_it(joel, kunnels, aida):
    g = ok(joel.patch(f"{GUESTS}/{kunnels['a']['id']}", json={"accommodation": {
        "needed": True, "hotelId": aida["id"], "room": "101", "checkIn": "2027-02-11", "checkOut": "2027-02-14"}}))
    assert g["accommodation"] == {"needed": True, "hotelId": aida["id"], "room": "101", "checkIn": "2027-02-11", "checkOut": "2027-02-14"}
    hotel = next(h for h in ok(joel.get(HOTELS)) if h["id"] == aida["id"])
    assert (hotel["occupied"], hotel["totalRooms"], hotel["rooms"], hotel["distance"]) == (1, 10, ["101", "102", "103"], "2 km")


def test_a_room_can_be_needed_before_it_is_assigned(joel, kunnels):
    g = ok(joel.patch(f"{GUESTS}/{kunnels['b']['id']}", json={"accommodation": {"needed": True}}))
    assert g["accommodation"] == {"needed": True}
    assert ok(joel.patch(f"{GUESTS}/{kunnels['b']['id']}", json={"accommodation": {"needed": False}}))["accommodation"] == {"needed": False}


def test_guests_who_need_a_room_count_as_out_of_town(joel, kunnels):
    ok(joel.patch(f"{GUESTS}/{kunnels['a']['id']}", json={"accommodation": {"needed": True}}))
    assert ok(joel.get(f"{GUESTS}/summary"))["outOfTown"] == 2


@pytest.mark.parametrize("accommodation", [
    {"needed": True, "hotelId": "nope"},
    {"needed": True, "hotelId": "HOTEL", "room": "999"},
    {"needed": True, "checkIn": "2027-02-14", "checkOut": "2027-02-11"},
    {"needed": True, "room": "101"},
])
def test_a_room_is_validated(joel, kunnels, aida, accommodation):
    accommodation = {k: aida["id"] if v == "HOTEL" else v for k, v in accommodation.items()}
    assert joel.patch(f"{GUESTS}/{kunnels['a']['id']}", json={"accommodation": accommodation}).status_code == 400


def test_editing_and_deleting_a_hotel_frees_its_rooms(joel, kunnels, aida):
    ok(joel.patch(f"{GUESTS}/{kunnels['a']['id']}", json={"accommodation": {"needed": True, "hotelId": aida["id"], "room": "101"}}))
    assert ok(joel.patch(f"{HOTELS}/{aida['id']}", json={"distance": "3 km"}))["distance"] == "3 km"
    assert joel.delete(f"{HOTELS}/{aida['id']}").status_code == 204
    assert ok(joel.get(f"{GUESTS}/{kunnels['a']['id']}"))["accommodation"] == {"needed": True}


# ── Pickups ──────────────────────────────────────────────────────────────────

def test_pickups_list_guests_who_need_one_by_date_and_time(joel, kunnels, menons):
    ok(joel.patch(f"{GUESTS}/{menons['g']['id']}", json={"pickup": {"needed": True, "mode": "flight", "number": "6E 512", "date": "2027-02-12", "time": "03:10", "at": "COK"}}))
    ok(joel.patch(f"{GUESTS}/{kunnels['a']['id']}", json={"pickup": {"needed": True, "mode": "train", "date": "2027-02-11"}}))
    listed = ok(joel.get(PICKUPS))
    assert [p["guestName"] for p in listed] == ["Babu & Mini Kunnel", "Ravi Menon"]
    assert listed[1]["pickup"] == {"needed": True, "mode": "flight", "number": "6E 512", "date": "2027-02-12", "time": "03:10", "at": "COK"}
    assert listed[1]["status"] == "unassigned"


def test_a_car_and_driver_are_assigned_and_kept_when_the_flight_changes(joel, menons):
    ok(joel.patch(f"{GUESTS}/{menons['g']['id']}", json={"pickup": {"needed": True, "mode": "flight", "number": "6E 512"}}))
    p = ok(joel.patch(f"{PICKUPS}/{menons['g']['id']}", json={"car": "Innova", "driver": "Ramesh", "status": "assigned"}))
    assert (p["car"], p["driver"], p["status"]) == ("Innova", "Ramesh", "assigned")
    ok(joel.patch(f"{GUESTS}/{menons['g']['id']}", json={"pickup": {"needed": True, "mode": "flight", "number": "AI 933"}}))
    p = ok(joel.get(PICKUPS))[0]
    assert (p["pickup"]["number"], p["car"], p["status"]) == ("AI 933", "Innova", "assigned")


def test_a_guest_without_a_pickup_cant_be_assigned_a_car(joel, kunnels):
    assert joel.patch(f"{PICKUPS}/{kunnels['b']['id']}", json={"car": "Innova"}).status_code == 409


@pytest.mark.parametrize("pickup", [{"needed": True}, {"needed": True, "mode": "boat"}, {"needed": True, "mode": "car", "time": "3pm"}])
def test_a_pickup_is_validated(joel, kunnels, pickup):
    assert joel.patch(f"{GUESTS}/{kunnels['a']['id']}", json={"pickup": pickup}).status_code == 400


# ── Seating ──────────────────────────────────────────────────────────────────

def test_seating_a_household_fills_the_table(joel, kunnels):
    t = table(joel, 1, 8, label="Bride's family")
    seated = ok(seat(joel, kunnels["home"], t))
    assert (seated["seated"], seated["householdIds"], seated["label"]) == (3, [kunnels["home"]["id"]], "Bride's family")
    home = next(h for h in ok(joel.get(HOUSEHOLDS)) if h["id"] == kunnels["home"]["id"])
    assert home["tableId"] == t["id"]


def test_a_household_that_would_overflow_the_table_is_refused(joel, kunnels, menons):
    """A table of 7 with the Kunnels' 3 seated: the Menons' 5 would make 8."""
    t = table(joel, 1, 7)
    ok(seat(joel, kunnels["home"], t))
    refused = seat(joel, menons["home"], t)
    assert refused.status_code == 409
    assert {k: refused.json()[k] for k in ("capacity", "seated", "needed")} == {"capacity": 7, "seated": 3, "needed": 5}
    assert ok(joel.get(TABLES))[0]["householdIds"] == [kunnels["home"]["id"]]


def test_moving_a_household_frees_its_old_seats_and_unseating_gives_204(joel, kunnels):
    one, two = table(joel, 1, 3), table(joel, 2, 3)
    ok(seat(joel, kunnels["home"], one))
    ok(seat(joel, kunnels["home"], two))  # 3 seats at table 2; table 1 is empty again
    assert {t["number"]: t["seated"] for t in ok(joel.get(TABLES))} == {1: 0, 2: 3}
    assert seat(joel, kunnels["home"], None).status_code == 204
    assert {t["number"]: t["seated"] for t in ok(joel.get(TABLES))} == {1: 0, 2: 0}


def test_a_table_cant_shrink_below_who_is_seated_and_deleting_it_unseats(joel, kunnels):
    t = table(joel, 1, 8)
    ok(seat(joel, kunnels["home"], t))
    assert joel.patch(f"{TABLES}/{t['id']}", json={"capacity": 2}).status_code == 409
    assert ok(joel.patch(f"{TABLES}/{t['id']}", json={"capacity": 3}))["capacity"] == 3
    assert joel.delete(f"{TABLES}/{t['id']}").status_code == 204
    assert next(h for h in ok(joel.get(HOUSEHOLDS)) if h["id"] == kunnels["home"]["id"])["tableId"] is None


def test_table_numbers_are_unique(joel):
    table(joel, 1, 8)
    assert joel.post(TABLES, json={"number": 1, "capacity": 8}).status_code == 409
    assert joel.post(TABLES, json={"number": 0, "capacity": 8}).status_code == 400


# ── Check-in ─────────────────────────────────────────────────────────────────

def test_check_in_lists_households_coming_and_counts_heads_as_they_arrive(joel, kunnels, menons, fn):
    status = ok(joel.get(f"{CHECKIN}/{fn['reception']}"))
    assert (status["expected"], status["arrived"]) == (7, 0)
    assert {h["name"]: h["headcount"] for h in status["households"]} == {"The Kunnels": 3, "The Menons": 4}
    status = ok(joel.put(f"{CHECKIN}/{fn['reception']}/households/{kunnels['home']['id']}", json={"arrived": True}))
    assert status["arrived"] == 3
    status = ok(joel.put(f"{CHECKIN}/{fn['reception']}/households/{menons['home']['id']}", json={"arrived": True, "headcount": 5}))
    assert status["arrived"] == 8
    menon = next(h for h in status["households"] if h["name"] == "The Menons")
    assert (menon["arrived"], menon["arrivedHeadcount"]) == (True, 5)
    status = ok(joel.put(f"{CHECKIN}/{fn['reception']}/households/{kunnels['home']['id']}", json={"arrived": False}))
    assert status["arrived"] == 5


def test_check_in_is_for_guest_functions(joel, kunnels, fn):
    assert joel.get(f"{CHECKIN}/{fn['manthrakodi']}").status_code == 404
    assert joel.get(f"{CHECKIN}/nope").status_code == 404


# ── Who may do what ──────────────────────────────────────────────────────────

def test_a_coordinator_handles_their_sides_rooms_seats_and_arrivals(susan, joel, kunnels, menons, aida, fn):
    ok(susan.patch(f"{GUESTS}/{kunnels['a']['id']}", json={"accommodation": {"needed": True, "hotelId": aida["id"], "room": "102"}}))
    t = table(joel, 1, 10)
    ok(seat(susan, kunnels["home"], t))
    assert seat(susan, menons["home"], t).status_code == 404
    status = ok(susan.put(f"{CHECKIN}/{fn['reception']}/households/{kunnels['home']['id']}", json={"arrived": True}))
    # The live headcount is the whole function's, for the caterer; the list is her side's.
    assert (status["expected"], status["arrived"]) == (7, 3)
    assert [h["name"] for h in status["households"]] == ["The Kunnels"]
    assert susan.put(f"{CHECKIN}/{fn['reception']}/households/{menons['home']['id']}", json={"arrived": True}).status_code == 404


def test_a_coordinator_reads_hotels_and_tables_but_doesnt_change_them(susan, joel, aida):
    t = table(joel, 1, 10)
    assert [h["name"] for h in ok(susan.get(HOTELS))] == ["Hotel Aida"]
    assert [x["number"] for x in ok(susan.get(TABLES))] == [1]
    assert susan.post(HOTELS, json={"name": "Mine"}).status_code == 403
    assert susan.patch(f"{HOTELS}/{aida['id']}", json={"name": "Mine"}).status_code == 403
    assert susan.post(TABLES, json={"number": 2, "capacity": 4}).status_code == 403
    assert susan.delete(f"{TABLES}/{t['id']}").status_code == 403


def test_a_coordinator_sees_only_their_sides_pickups(susan, joel, kunnels, menons):
    for g in (kunnels["a"], menons["g"]):
        ok(joel.patch(f"{GUESTS}/{g['id']}", json={"pickup": {"needed": True, "mode": "car"}}))
    assert [p["guestName"] for p in ok(susan.get(PICKUPS))] == ["Babu & Mini Kunnel"]
    assert susan.patch(f"{PICKUPS}/{menons['g']['id']}", json={"car": "Innova"}).status_code == 404


def test_helpers_and_outsiders_get_no_logistics(nevin, api, google, joel, kunnels, aida, fn):
    for path in (HOTELS, PICKUPS, TABLES, f"{CHECKIN}/{fn['reception']}"):
        assert nevin.get(path).status_code == 403
    other = api()
    sign_in(other, google, "someone@example.com", "Someone Else")
    assert ok(other.get(HOTELS)) == []
    assert other.patch(f"{HOTELS}/{aida['id']}", json={"name": "x"}).status_code == 404
    assert other.get(f"{CHECKIN}/{fn['reception']}").status_code == 404
    t = table(joel, 1, 10)
    assert other.put(f"{HOUSEHOLDS}/{kunnels['home']['id']}/seat", json={"tableId": t["id"]}).status_code == 404
    mine = household(other, "Mine")
    assert other.put(f"{HOUSEHOLDS}/{mine['id']}/seat", json={"tableId": t["id"]}).status_code == 400


def test_seating_a_household_again_at_its_own_full_table_is_fine(joel, kunnels):
    t = table(joel, 1, 3)
    ok(seat(joel, kunnels["home"], t))
    assert ok(seat(joel, kunnels["home"], t))["seated"] == 3


def test_another_weddings_tables_and_hotels_are_out_of_reach(api, google, joel, aida):
    t = table(joel, 1, 10)
    other = api()
    sign_in(other, google, "someone@example.com", "Someone Else")
    assert ok(other.get(TABLES)) == []
    assert other.patch(f"{TABLES}/{t['id']}", json={"capacity": 20}).status_code == 404
    assert other.delete(f"{TABLES}/{t['id']}").status_code == 404
    mine = guest(other, household(other, "Mine"), "Someone's aunt")
    assert other.patch(f"{GUESTS}/{mine['id']}", json={"accommodation": {"needed": True, "hotelId": aida["id"]}}).status_code == 400


def test_a_coordinator_sees_a_tables_real_fill_but_only_their_households_at_it(susan, joel, kunnels, menons):
    t = table(joel, 1, 10)
    ok(seat(joel, kunnels["home"], t))
    ok(seat(joel, menons["home"], t))
    seen = ok(susan.get(TABLES))[0]
    assert (seen["seated"], seen["householdIds"]) == (8, [kunnels["home"]["id"]])


def test_a_seated_household_cant_grow_past_its_table(joel, kunnels):
    t = table(joel, 1, 4)
    ok(seat(joel, kunnels["home"], t))  # 3 of 4
    assert joel.patch(f"{GUESTS}/{kunnels['b']['id']}", json={"headcount": 3}).status_code == 409
    assert joel.post(GUESTS, json={"name": "Extra", "householdId": kunnels["home"]["id"], "headcount": 2}).status_code == 409
    assert ok(joel.patch(f"{GUESTS}/{kunnels['b']['id']}", json={"headcount": 2}))["headcount"] == 2


def test_only_a_household_expected_at_the_function_can_arrive(joel, kunnels, fn):
    nobody = household(joel, "The Strangers", "friends")
    guest(joel, nobody, "Stranger")
    assert joel.put(f"{CHECKIN}/{fn['reception']}/households/{nobody['id']}", json={"arrived": True}).status_code == 409
