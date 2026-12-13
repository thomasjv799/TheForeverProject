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
def thomas(api, google):
    browser = api()
    sign_in(browser, google, "thomas@example.com", "Thomas Varghese")
    return browser


@pytest.fixture
def fn(thomas):
    def add(name, guest_event=True):
        return made(thomas.post(FUNCTIONS, json={"name": name, "date": "2027-01-30", "guestEvent": guest_event}))["id"]
    return {"reception": add("Reception"), "manthrakodi": add("Manthrakodi", guest_event=False)}


@pytest.fixture
def amma(api, google, thomas):
    return join(api, google, thomas, "amma@example.com", "Mary Joseph", "coordinator", scope={"sides": ["bride"]})


@pytest.fixture
def jerin(api, google, thomas):
    return join(api, google, thomas, "jerin@example.com", "Jerin", "helper")


@pytest.fixture
def kurians(thomas, fn):
    """Bride's side: 3 heads, all coming to the reception."""
    home = household(thomas, "The Kurians", "bride")
    a = guest(thomas, home, "Babu & Mini Kurian", headcount=2, rsvp={fn["reception"]: "yes"})
    b = guest(thomas, home, "Anu Kurian", rsvp={fn["reception"]: "yes"})
    return {"home": home, "a": a, "b": b}


@pytest.fixture
def menons(thomas, fn):
    """Groom's side: 4 heads coming, 1 maybe."""
    home = household(thomas, "The Menons", "groom")
    g = guest(thomas, home, "Ravi Menon", headcount=4, rsvp={fn["reception"]: "yes"})
    m = guest(thomas, home, "Meera Menon", rsvp={fn["reception"]: "maybe"})
    return {"home": home, "g": g, "m": m}


@pytest.fixture
def aida(thomas):
    return made(thomas.post(HOTELS, json={"name": "Hotel Aida", "totalRooms": 10, "rooms": ["101", "102", "103"], "distance": "2 km"}))


def table(browser, number, capacity, **fields):
    return made(browser.post(TABLES, json={"number": number, "capacity": capacity, **fields}))


def seat(browser, home, tbl):
    return browser.put(f"{HOUSEHOLDS}/{home['id']}/seat", json={"tableId": tbl["id"] if tbl else None})


# ── Hotels and rooms ─────────────────────────────────────────────────────────

def test_a_guest_who_needs_a_room_gets_one_and_the_hotel_counts_it(thomas, kurians, aida):
    g = ok(thomas.patch(f"{GUESTS}/{kurians['a']['id']}", json={"accommodation": {
        "needed": True, "hotelId": aida["id"], "room": "101", "checkIn": "2027-01-28", "checkOut": "2027-01-31"}}))
    assert g["accommodation"] == {"needed": True, "hotelId": aida["id"], "room": "101", "checkIn": "2027-01-28", "checkOut": "2027-01-31"}
    hotel = next(h for h in ok(thomas.get(HOTELS)) if h["id"] == aida["id"])
    assert (hotel["occupied"], hotel["totalRooms"], hotel["rooms"], hotel["distance"]) == (1, 10, ["101", "102", "103"], "2 km")


def test_a_room_can_be_needed_before_it_is_assigned(thomas, kurians):
    g = ok(thomas.patch(f"{GUESTS}/{kurians['b']['id']}", json={"accommodation": {"needed": True}}))
    assert g["accommodation"] == {"needed": True}
    assert ok(thomas.patch(f"{GUESTS}/{kurians['b']['id']}", json={"accommodation": {"needed": False}}))["accommodation"] == {"needed": False}


def test_guests_who_need_a_room_count_as_out_of_town(thomas, kurians):
    ok(thomas.patch(f"{GUESTS}/{kurians['a']['id']}", json={"accommodation": {"needed": True}}))
    assert ok(thomas.get(f"{GUESTS}/summary"))["outOfTown"] == 2


@pytest.mark.parametrize("accommodation", [
    {"needed": True, "hotelId": "nope"},
    {"needed": True, "hotelId": "HOTEL", "room": "999"},
    {"needed": True, "checkIn": "2027-01-31", "checkOut": "2027-01-28"},
    {"needed": True, "room": "101"},
])
def test_a_room_is_validated(thomas, kurians, aida, accommodation):
    accommodation = {k: aida["id"] if v == "HOTEL" else v for k, v in accommodation.items()}
    assert thomas.patch(f"{GUESTS}/{kurians['a']['id']}", json={"accommodation": accommodation}).status_code == 400


def test_editing_and_deleting_a_hotel_frees_its_rooms(thomas, kurians, aida):
    ok(thomas.patch(f"{GUESTS}/{kurians['a']['id']}", json={"accommodation": {"needed": True, "hotelId": aida["id"], "room": "101"}}))
    assert ok(thomas.patch(f"{HOTELS}/{aida['id']}", json={"distance": "3 km"}))["distance"] == "3 km"
    assert thomas.delete(f"{HOTELS}/{aida['id']}").status_code == 204
    assert ok(thomas.get(f"{GUESTS}/{kurians['a']['id']}"))["accommodation"] == {"needed": True}


# ── Pickups ──────────────────────────────────────────────────────────────────

def test_pickups_list_guests_who_need_one_by_date_and_time(thomas, kurians, menons):
    ok(thomas.patch(f"{GUESTS}/{menons['g']['id']}", json={"pickup": {"needed": True, "mode": "flight", "number": "6E 512", "date": "2027-01-29", "time": "03:10", "at": "COK"}}))
    ok(thomas.patch(f"{GUESTS}/{kurians['a']['id']}", json={"pickup": {"needed": True, "mode": "train", "date": "2027-01-28"}}))
    listed = ok(thomas.get(PICKUPS))
    assert [p["guestName"] for p in listed] == ["Babu & Mini Kurian", "Ravi Menon"]
    assert listed[1]["pickup"] == {"needed": True, "mode": "flight", "number": "6E 512", "date": "2027-01-29", "time": "03:10", "at": "COK"}
    assert listed[1]["status"] == "unassigned"


def test_a_car_and_driver_are_assigned_and_kept_when_the_flight_changes(thomas, menons):
    ok(thomas.patch(f"{GUESTS}/{menons['g']['id']}", json={"pickup": {"needed": True, "mode": "flight", "number": "6E 512"}}))
    p = ok(thomas.patch(f"{PICKUPS}/{menons['g']['id']}", json={"car": "Innova", "driver": "Ramesh", "status": "assigned"}))
    assert (p["car"], p["driver"], p["status"]) == ("Innova", "Ramesh", "assigned")
    ok(thomas.patch(f"{GUESTS}/{menons['g']['id']}", json={"pickup": {"needed": True, "mode": "flight", "number": "AI 933"}}))
    p = ok(thomas.get(PICKUPS))[0]
    assert (p["pickup"]["number"], p["car"], p["status"]) == ("AI 933", "Innova", "assigned")


def test_a_guest_without_a_pickup_cant_be_assigned_a_car(thomas, kurians):
    assert thomas.patch(f"{PICKUPS}/{kurians['b']['id']}", json={"car": "Innova"}).status_code == 409


@pytest.mark.parametrize("pickup", [{"needed": True}, {"needed": True, "mode": "boat"}, {"needed": True, "mode": "car", "time": "3pm"}])
def test_a_pickup_is_validated(thomas, kurians, pickup):
    assert thomas.patch(f"{GUESTS}/{kurians['a']['id']}", json={"pickup": pickup}).status_code == 400


# ── Seating ──────────────────────────────────────────────────────────────────

def test_seating_a_household_fills_the_table(thomas, kurians):
    t = table(thomas, 1, 8, label="Bride's family")
    seated = ok(seat(thomas, kurians["home"], t))
    assert (seated["seated"], seated["householdIds"], seated["label"]) == (3, [kurians["home"]["id"]], "Bride's family")
    home = next(h for h in ok(thomas.get(HOUSEHOLDS)) if h["id"] == kurians["home"]["id"])
    assert home["tableId"] == t["id"]


def test_a_household_that_would_overflow_the_table_is_refused(thomas, kurians, menons):
    """A table of 7 with the Kurians' 3 seated: the Menons' 5 would make 8."""
    t = table(thomas, 1, 7)
    ok(seat(thomas, kurians["home"], t))
    refused = seat(thomas, menons["home"], t)
    assert refused.status_code == 409
    assert {k: refused.json()[k] for k in ("capacity", "seated", "needed")} == {"capacity": 7, "seated": 3, "needed": 5}
    assert ok(thomas.get(TABLES))[0]["householdIds"] == [kurians["home"]["id"]]


def test_moving_a_household_frees_its_old_seats_and_unseating_gives_204(thomas, kurians):
    one, two = table(thomas, 1, 3), table(thomas, 2, 3)
    ok(seat(thomas, kurians["home"], one))
    ok(seat(thomas, kurians["home"], two))  # 3 seats at table 2; table 1 is empty again
    assert {t["number"]: t["seated"] for t in ok(thomas.get(TABLES))} == {1: 0, 2: 3}
    assert seat(thomas, kurians["home"], None).status_code == 204
    assert {t["number"]: t["seated"] for t in ok(thomas.get(TABLES))} == {1: 0, 2: 0}


def test_a_table_cant_shrink_below_who_is_seated_and_deleting_it_unseats(thomas, kurians):
    t = table(thomas, 1, 8)
    ok(seat(thomas, kurians["home"], t))
    assert thomas.patch(f"{TABLES}/{t['id']}", json={"capacity": 2}).status_code == 409
    assert ok(thomas.patch(f"{TABLES}/{t['id']}", json={"capacity": 3}))["capacity"] == 3
    assert thomas.delete(f"{TABLES}/{t['id']}").status_code == 204
    assert next(h for h in ok(thomas.get(HOUSEHOLDS)) if h["id"] == kurians["home"]["id"])["tableId"] is None


def test_table_numbers_are_unique(thomas):
    table(thomas, 1, 8)
    assert thomas.post(TABLES, json={"number": 1, "capacity": 8}).status_code == 409
    assert thomas.post(TABLES, json={"number": 0, "capacity": 8}).status_code == 400


# ── Check-in ─────────────────────────────────────────────────────────────────

def test_check_in_lists_households_coming_and_counts_heads_as_they_arrive(thomas, kurians, menons, fn):
    status = ok(thomas.get(f"{CHECKIN}/{fn['reception']}"))
    assert (status["expected"], status["arrived"]) == (7, 0)
    assert {h["name"]: h["headcount"] for h in status["households"]} == {"The Kurians": 3, "The Menons": 4}
    status = ok(thomas.put(f"{CHECKIN}/{fn['reception']}/households/{kurians['home']['id']}", json={"arrived": True}))
    assert status["arrived"] == 3
    status = ok(thomas.put(f"{CHECKIN}/{fn['reception']}/households/{menons['home']['id']}", json={"arrived": True, "headcount": 5}))
    assert status["arrived"] == 8
    menon = next(h for h in status["households"] if h["name"] == "The Menons")
    assert (menon["arrived"], menon["arrivedHeadcount"]) == (True, 5)
    status = ok(thomas.put(f"{CHECKIN}/{fn['reception']}/households/{kurians['home']['id']}", json={"arrived": False}))
    assert status["arrived"] == 5


def test_check_in_is_for_guest_functions(thomas, kurians, fn):
    assert thomas.get(f"{CHECKIN}/{fn['manthrakodi']}").status_code == 404
    assert thomas.get(f"{CHECKIN}/nope").status_code == 404


# ── Who may do what ──────────────────────────────────────────────────────────

def test_a_coordinator_handles_their_sides_rooms_seats_and_arrivals(amma, thomas, kurians, menons, aida, fn):
    ok(amma.patch(f"{GUESTS}/{kurians['a']['id']}", json={"accommodation": {"needed": True, "hotelId": aida["id"], "room": "102"}}))
    t = table(thomas, 1, 10)
    ok(seat(amma, kurians["home"], t))
    assert seat(amma, menons["home"], t).status_code == 404
    status = ok(amma.put(f"{CHECKIN}/{fn['reception']}/households/{kurians['home']['id']}", json={"arrived": True}))
    # The live headcount is the whole function's, for the caterer; the list is her side's.
    assert (status["expected"], status["arrived"]) == (7, 3)
    assert [h["name"] for h in status["households"]] == ["The Kurians"]
    assert amma.put(f"{CHECKIN}/{fn['reception']}/households/{menons['home']['id']}", json={"arrived": True}).status_code == 404


def test_a_coordinator_reads_hotels_and_tables_but_doesnt_change_them(amma, thomas, aida):
    t = table(thomas, 1, 10)
    assert [h["name"] for h in ok(amma.get(HOTELS))] == ["Hotel Aida"]
    assert [x["number"] for x in ok(amma.get(TABLES))] == [1]
    assert amma.post(HOTELS, json={"name": "Mine"}).status_code == 403
    assert amma.patch(f"{HOTELS}/{aida['id']}", json={"name": "Mine"}).status_code == 403
    assert amma.post(TABLES, json={"number": 2, "capacity": 4}).status_code == 403
    assert amma.delete(f"{TABLES}/{t['id']}").status_code == 403


def test_a_coordinator_sees_only_their_sides_pickups(amma, thomas, kurians, menons):
    for g in (kurians["a"], menons["g"]):
        ok(thomas.patch(f"{GUESTS}/{g['id']}", json={"pickup": {"needed": True, "mode": "car"}}))
    assert [p["guestName"] for p in ok(amma.get(PICKUPS))] == ["Babu & Mini Kurian"]
    assert amma.patch(f"{PICKUPS}/{menons['g']['id']}", json={"car": "Innova"}).status_code == 404


def test_helpers_and_outsiders_get_no_logistics(jerin, api, google, thomas, kurians, aida, fn):
    for path in (HOTELS, PICKUPS, TABLES, f"{CHECKIN}/{fn['reception']}"):
        assert jerin.get(path).status_code == 403
    other = api()
    sign_in(other, google, "someone@example.com", "Someone Else")
    assert ok(other.get(HOTELS)) == []
    assert other.patch(f"{HOTELS}/{aida['id']}", json={"name": "x"}).status_code == 404
    assert other.get(f"{CHECKIN}/{fn['reception']}").status_code == 404
    t = table(thomas, 1, 10)
    assert other.put(f"{HOUSEHOLDS}/{kurians['home']['id']}/seat", json={"tableId": t["id"]}).status_code == 404
    mine = household(other, "Mine")
    assert other.put(f"{HOUSEHOLDS}/{mine['id']}/seat", json={"tableId": t["id"]}).status_code == 400


def test_seating_a_household_again_at_its_own_full_table_is_fine(thomas, kurians):
    t = table(thomas, 1, 3)
    ok(seat(thomas, kurians["home"], t))
    assert ok(seat(thomas, kurians["home"], t))["seated"] == 3


def test_another_weddings_tables_and_hotels_are_out_of_reach(api, google, thomas, aida):
    t = table(thomas, 1, 10)
    other = api()
    sign_in(other, google, "someone@example.com", "Someone Else")
    assert ok(other.get(TABLES)) == []
    assert other.patch(f"{TABLES}/{t['id']}", json={"capacity": 20}).status_code == 404
    assert other.delete(f"{TABLES}/{t['id']}").status_code == 404
    mine = guest(other, household(other, "Mine"), "Someone's aunt")
    assert other.patch(f"{GUESTS}/{mine['id']}", json={"accommodation": {"needed": True, "hotelId": aida["id"]}}).status_code == 400


def test_a_coordinator_sees_a_tables_real_fill_but_only_their_households_at_it(amma, thomas, kurians, menons):
    t = table(thomas, 1, 10)
    ok(seat(thomas, kurians["home"], t))
    ok(seat(thomas, menons["home"], t))
    seen = ok(amma.get(TABLES))[0]
    assert (seen["seated"], seen["householdIds"]) == (8, [kurians["home"]["id"]])


def test_a_seated_household_cant_grow_past_its_table(thomas, kurians):
    t = table(thomas, 1, 4)
    ok(seat(thomas, kurians["home"], t))  # 3 of 4
    assert thomas.patch(f"{GUESTS}/{kurians['b']['id']}", json={"headcount": 3}).status_code == 409
    assert thomas.post(GUESTS, json={"name": "Extra", "householdId": kurians["home"]["id"], "headcount": 2}).status_code == 409
    assert ok(thomas.patch(f"{GUESTS}/{kurians['b']['id']}", json={"headcount": 2}))["headcount"] == 2


def test_only_a_household_expected_at_the_function_can_arrive(thomas, kurians, fn):
    nobody = household(thomas, "The Strangers", "friends")
    guest(thomas, nobody, "Stranger")
    assert thomas.put(f"{CHECKIN}/{fn['reception']}/households/{nobody['id']}", json={"arrived": True}).status_code == 409
