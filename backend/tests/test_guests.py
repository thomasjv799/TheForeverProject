"""Guests and RSVPs (#11): households, guests, RSVPs per guest function, the
summary, CSV import with review, and who sees what (docs/access.md:
Households, guests, RSVPs; Guest summary). A coordinator sees only the
households on their sides; filters never widen that."""

import pytest

from conftest import sign_in

HOUSEHOLDS = "/api/v1/households"
GUESTS = "/api/v1/guests"
FUNCTIONS = "/api/v1/functions"


def join(api, google, partner, email, name, role, **extra):
    created = partner.post("/api/v1/invites", json={"email": email, "role": role, **extra})
    assert created.status_code == 201, created.text
    browser = api()
    sign_in(browser, google, email, name)
    return browser


def made(response):
    assert response.status_code == 201, response.text
    return response.json()


def ok(response):
    assert response.status_code == 200, response.text
    return response.json()


def household(browser, name="The Kunnels", side="bride", **fields):
    return made(browser.post(HOUSEHOLDS, json={"name": name, "side": side, **fields}))


def guest(browser, home, name="A guest", **fields):
    return made(browser.post(GUESTS, json={"name": name, "householdId": home["id"], **fields}))


@pytest.fixture
def joel(api, google):
    browser = api()
    sign_in(browser, google, "joel@example.com", "Joel Maruthodi")
    return browser


@pytest.fixture
def fn(joel):
    """The wedding and reception take RSVPs; the Manthrakodi doesn't."""
    def add(name, day, guest_event=True):
        return made(joel.post(FUNCTIONS, json={"name": name, "date": day, "guestEvent": guest_event}))["id"]
    return {
        "wedding": add("Wedding", "2027-02-13"),
        "reception": add("Reception", "2027-02-13"),
        "manthrakodi": add("Manthrakodi", "2027-01-20", guest_event=False),
    }


@pytest.fixture
def susan(api, google, joel, fn):
    """Bride's side coordinator, in charge of the wedding only."""
    return join(api, google, joel, "susan@example.com", "Mary Karott", "coordinator",
                scope={"sides": ["bride"], "functionIds": [fn["wedding"]]})


@pytest.fixture
def nevin(api, google, joel):
    return join(api, google, joel, "nevin@example.com", "Nevin", "helper")


@pytest.fixture
def kunnels(joel, fn):
    """A bride's-side household of two invitation lines, both invited to the wedding."""
    home = household(joel, "The Kunnels", "bride", city="Palakkad")
    a = guest(joel, home, "Babu & Mini Kunnel", headcount=2, phone="+91 98470 11111", tags=["Elder"],
              relation="Uncle", diet="Non-veg", rsvp={fn["wedding"]: "yes", fn["reception"]: "pending"})
    b = guest(joel, home, "Anu Kunnel", phone="+91 98470 22222", rsvp={fn["wedding"]: "yes"})
    return {"home": home, "a": a, "b": b}


@pytest.fixture
def menons(joel, fn):
    home = household(joel, "The Menons", "groom", city="Thrissur")
    g = guest(joel, home, "Ravi Menon", headcount=3, phone="+91 94470 33333",
              rsvp={fn["wedding"]: "no", fn["reception"]: "maybe"})
    return {"home": home, "g": g}


# ── Households and guests ────────────────────────────────────────────────────

def test_a_household_counts_its_guests_and_lists_them(joel, kunnels):
    home = next(h for h in ok(joel.get(HOUSEHOLDS)) if h["id"] == kunnels["home"]["id"])
    assert home["name"] == "The Kunnels"
    assert home["side"] == "bride"
    assert home["city"] == "Palakkad"
    assert home["headcount"] == 3
    assert sorted(home["guestIds"]) == sorted([kunnels["a"]["id"], kunnels["b"]["id"]])
    assert home["tableId"] is None


def test_a_guest_carries_every_field_and_its_household_side(joel, kunnels, fn):
    g = ok(joel.get(f"{GUESTS}/{kunnels['a']['id']}"))
    assert g["name"] == "Babu & Mini Kunnel"
    assert g["householdId"] == kunnels["home"]["id"]
    assert g["household"] == "The Kunnels"
    assert g["side"] == "bride"
    assert g["headcount"] == 2
    assert g["relation"] == "Uncle"
    assert g["phone"] == "+91 98470 11111"
    assert g["tags"] == ["Elder"]
    assert g["diet"] == "Non-veg"
    assert g["rsvp"] == {fn["wedding"]: "yes", fn["reception"]: "pending"}
    assert g["accommodation"] == {"needed": False}
    assert g["pickup"] == {"needed": False}


def test_editing_a_guest_changes_only_what_was_sent(joel, kunnels):
    changed = ok(joel.patch(f"{GUESTS}/{kunnels['b']['id']}", json={"allergies": "Peanuts", "headcount": 2}))
    assert changed["allergies"] == "Peanuts"
    assert changed["headcount"] == 2
    assert changed["phone"] == "+91 98470 22222"


def test_a_guest_can_move_to_another_household(joel, kunnels, menons):
    moved = ok(joel.patch(f"{GUESTS}/{kunnels['b']['id']}", json={"householdId": menons["home"]["id"]}))
    assert moved["side"] == "groom"
    homes = {h["id"]: h for h in ok(joel.get(HOUSEHOLDS))}
    assert homes[kunnels["home"]["id"]]["headcount"] == 2
    assert homes[menons["home"]["id"]]["headcount"] == 4


def test_deleting_a_household_deletes_its_guests(joel, kunnels):
    assert joel.delete(f"{HOUSEHOLDS}/{kunnels['home']['id']}").status_code == 204
    assert joel.get(f"{GUESTS}/{kunnels['a']['id']}").status_code == 404
    assert ok(joel.get(GUESTS)) == []


def test_deleting_a_guest(joel, kunnels):
    assert joel.delete(f"{GUESTS}/{kunnels['a']['id']}").status_code == 204
    assert [g["id"] for g in ok(joel.get(GUESTS))] == [kunnels["b"]["id"]]


@pytest.mark.parametrize("body", [
    {"name": "", "side": "bride"},
    {"name": "X", "side": "neighbours"},
    {"name": "X"},
])
def test_a_household_needs_a_name_and_a_known_side(joel, body):
    assert joel.post(HOUSEHOLDS, json=body).status_code == 400


def test_a_guest_needs_a_household_in_this_workspace(joel, api, google):
    other = api()
    sign_in(other, google, "someone@example.com", "Someone Else")
    theirs = household(other, "Theirs")
    assert joel.post(GUESTS, json={"name": "X", "householdId": theirs["id"]}).status_code == 400
    assert joel.post(GUESTS, json={"name": "X"}).status_code == 400


@pytest.mark.parametrize("fields", [{"headcount": 0}, {"diet": "Keto"}])
def test_guest_fields_are_validated(joel, kunnels, fields):
    assert joel.patch(f"{GUESTS}/{kunnels['a']['id']}", json=fields).status_code == 400


# ── RSVPs ────────────────────────────────────────────────────────────────────

def test_setting_one_rsvp_leaves_the_others(joel, kunnels, fn):
    g = ok(joel.put(f"{GUESTS}/{kunnels['a']['id']}/rsvp/{fn['reception']}", json={"rsvp": "yes"}))
    assert g["rsvp"] == {fn["wedding"]: "yes", fn["reception"]: "yes"}


def test_the_rsvp_map_on_patch_is_the_whole_invitation(joel, kunnels, fn):
    """Functions left out of the map mean not invited."""
    g = ok(joel.patch(f"{GUESTS}/{kunnels['a']['id']}", json={"rsvp": {fn["reception"]: "no"}}))
    assert g["rsvp"] == {fn["reception"]: "no"}


def test_only_guest_functions_take_rsvps(joel, kunnels, fn):
    put = joel.put(f"{GUESTS}/{kunnels['a']['id']}/rsvp/{fn['manthrakodi']}", json={"rsvp": "yes"})
    assert put.status_code == 409
    assert joel.patch(f"{GUESTS}/{kunnels['a']['id']}", json={"rsvp": {fn["manthrakodi"]: "yes"}}).status_code == 400
    assert joel.put(f"{GUESTS}/{kunnels['a']['id']}/rsvp/nope", json={"rsvp": "yes"}).status_code == 404


def test_a_household_rsvp_is_its_guests_common_answer_or_mixed(joel, kunnels, fn):
    home = next(h for h in ok(joel.get(HOUSEHOLDS)) if h["id"] == kunnels["home"]["id"])
    # Both said yes to the wedding; only one is invited to the reception.
    assert home["rsvp"] == {fn["wedding"]: "yes", fn["reception"]: "mixed"}


def test_setting_a_household_rsvp_sets_every_guest(joel, kunnels, fn):
    home = ok(joel.put(f"{HOUSEHOLDS}/{kunnels['home']['id']}/rsvp/{fn['reception']}", json={"rsvp": "no"}))
    assert home["rsvp"][fn["reception"]] == "no"
    assert ok(joel.get(f"{GUESTS}/{kunnels['b']['id']}"))["rsvp"][fn["reception"]] == "no"
    assert joel.put(f"{HOUSEHOLDS}/{kunnels['home']['id']}/rsvp/{fn['manthrakodi']}", json={"rsvp": "no"}).status_code == 409


def test_deleting_a_function_drops_its_rsvps(joel, kunnels, fn):
    assert joel.delete(f"{FUNCTIONS}/{fn['reception']}").status_code == 204
    assert ok(joel.get(f"{GUESTS}/{kunnels['a']['id']}"))["rsvp"] == {fn["wedding"]: "yes"}


# ── Lists, filters, summary and function counts ──────────────────────────────

def test_guests_filter_by_side_function_rsvp_tag_and_search(joel, kunnels, menons, fn):
    def ids(**params):
        return sorted(g["id"] for g in ok(joel.get(GUESTS, params=params)))
    a, b, ravi = kunnels["a"]["id"], kunnels["b"]["id"], menons["g"]["id"]
    assert ids(side="groom") == [ravi]
    assert ids(functionId=fn["reception"]) == sorted([a, ravi])
    assert ids(rsvp="no") == [ravi]
    assert ids(tag="Elder") == [a]
    assert ids(q="palakkad") == sorted([a, b])
    assert ids(q="uncle") == [a]
    assert ids(q="menons") == [ravi]


def test_the_summary_counts_heads_by_answer_side_and_function(joel, kunnels, menons, fn):
    """Kunnels: 2 + 1 heads, yes to the wedding. Menons: 3 heads, no to the
    wedding, maybe to the reception, so still pending overall."""
    s = ok(joel.get(f"{GUESTS}/summary"))
    assert s["invited"] == 6
    assert s["confirmed"] == 3
    assert s["declined"] == 0
    assert s["pending"] == 3
    assert s["bySide"] == {"bride": 3, "groom": 3, "friends": 0}
    assert s["outOfTown"] == 0
    assert s["byFunction"][fn["wedding"]] == {"invited": 6, "yes": 3, "no": 3, "maybe": 0, "pending": 0}
    assert s["byFunction"][fn["reception"]] == {"invited": 5, "yes": 0, "no": 0, "maybe": 3, "pending": 2}


def test_a_guest_who_declines_everything_counts_as_declined(joel, menons, fn):
    ok(joel.patch(f"{GUESTS}/{menons['g']['id']}", json={"rsvp": {fn["wedding"]: "no", fn["reception"]: "no"}}))
    s = ok(joel.get(f"{GUESTS}/summary"))
    assert (s["declined"], s["pending"], s["confirmed"]) == (3, 0, 0)


def test_functions_count_invited_and_confirmed_heads(joel, kunnels, menons, fn):
    functions = {f["id"]: f for f in ok(joel.get(FUNCTIONS))}
    assert (functions[fn["wedding"]]["invited"], functions[fn["wedding"]]["confirmed"]) == (6, 3)
    assert (functions[fn["reception"]]["invited"], functions[fn["reception"]]["confirmed"]) == (5, 0)
    assert functions[fn["manthrakodi"]]["invited"] == 0


# ── Who sees what ────────────────────────────────────────────────────────────

def test_a_coordinator_sees_only_their_sides(susan, kunnels, menons):
    assert [h["name"] for h in ok(susan.get(HOUSEHOLDS))] == ["The Kunnels"]
    assert sorted(g["id"] for g in ok(susan.get(GUESTS))) == sorted([kunnels["a"]["id"], kunnels["b"]["id"]])
    assert susan.get(f"{GUESTS}/{menons['g']['id']}").status_code == 404


def test_a_filter_never_widens_a_coordinators_scope(susan, kunnels, menons):
    assert ok(susan.get(GUESTS, params={"side": "groom"})) == []
    assert ok(susan.get(HOUSEHOLDS, params={"side": "groom"})) == []


def test_a_coordinator_edits_their_sides_only(susan, kunnels, menons, fn):
    assert ok(susan.patch(f"{GUESTS}/{kunnels['a']['id']}", json={"notes": "Needs a chair"}))["notes"] == "Needs a chair"
    mine = household(susan, "The Josephs", "bride")
    guest(susan, mine, "Karott")
    assert susan.post(HOUSEHOLDS, json={"name": "Not mine", "side": "groom"}).status_code == 403
    assert susan.patch(f"{GUESTS}/{menons['g']['id']}", json={"notes": "x"}).status_code == 404
    assert susan.delete(f"{HOUSEHOLDS}/{menons['home']['id']}").status_code == 404
    assert susan.put(f"{GUESTS}/{menons['g']['id']}/rsvp/{fn['wedding']}", json={"rsvp": "yes"}).status_code == 404


def test_a_coordinator_cant_move_a_guest_or_household_off_their_sides(susan, kunnels, menons):
    assert susan.patch(f"{GUESTS}/{kunnels['a']['id']}", json={"householdId": menons["home"]["id"]}).status_code == 400
    assert susan.patch(f"{HOUSEHOLDS}/{kunnels['home']['id']}", json={"side": "groom"}).status_code == 403
    assert ok(susan.get(f"{GUESTS}/{kunnels['a']['id']}"))["side"] == "bride"


def test_a_coordinators_summary_and_function_counts_cover_their_sides(susan, kunnels, menons, fn):
    s = ok(susan.get(f"{GUESTS}/summary"))
    assert (s["invited"], s["confirmed"]) == (3, 3)
    assert s["bySide"] == {"bride": 3, "groom": 0, "friends": 0}
    wedding = next(f for f in ok(susan.get(FUNCTIONS)) if f["id"] == fn["wedding"])
    assert (wedding["invited"], wedding["confirmed"]) == (3, 3)


def test_a_coordinator_gets_the_names_and_dates_of_other_guest_functions(susan, joel, kunnels, fn):
    """To label RSVP columns: name and date only, no editing, no non-guest functions."""
    ok(joel.patch(f"{FUNCTIONS}/{fn['reception']}", json={"venue": "Hotel Aida", "notes": "Band at 8"}))
    listed = {f["id"]: f for f in ok(susan.get(FUNCTIONS))}
    assert set(listed) == {fn["wedding"], fn["reception"]}
    reception = listed[fn["reception"]]
    assert (reception["name"], reception["date"], reception["guestEvent"]) == ("Reception", "2027-02-13", True)
    assert reception["venue"] is None and reception["notes"] is None
    assert reception["invited"] == 2  # Babu & Mini, over Susan's side only
    assert susan.patch(f"{FUNCTIONS}/{fn['reception']}", json={"name": "Mine now"}).status_code == 404
    assert susan.get(f"{FUNCTIONS}/{fn['reception']}/run-sheet").status_code == 404


def test_helpers_and_outsiders_get_no_guests(nevin, api, google, joel, kunnels):
    for path in (HOUSEHOLDS, GUESTS, f"{GUESTS}/summary"):
        assert nevin.get(path).status_code == 403
    other = api()
    sign_in(other, google, "someone@example.com", "Someone Else")
    assert ok(other.get(GUESTS)) == []
    assert other.get(f"{GUESTS}/{kunnels['a']['id']}").status_code == 404
    assert other.delete(f"{HOUSEHOLDS}/{kunnels['home']['id']}").status_code == 404


# ── CSV import ───────────────────────────────────────────────────────────────

IMPORT = f"{GUESTS}/import"
CSV = """Name,Household,Side,Phone,City,Tags,Headcount,Pet
Babu  &  mini KUNNEL,The Kunnels,bride,98470-11111,Palakkad,,2,cat
Tessa Kuriakose,The Kuriakoses,bride,+91 94470 55555,Palakkad,VIP;Elder,1,
Binu Vadakkan,,friends,,Thrissur,,,
Bad Row,,cousins,,,,,
Anu Kunnel,The Kunnels,bride,,Palakkad,,,
"""


def start(browser, text=CSV):
    return browser.post(IMPORT, content=text.encode(), headers={"Content-Type": "text/csv"})


def test_an_import_parses_rows_and_flags_duplicates_and_missing_phones_without_saving(joel, kunnels):
    job = made(start(joel))
    rows = {r["guest"]["name"]: r for r in job["rows"]}
    assert set(rows) == {"Babu  &  mini KUNNEL", "Tessa Kuriakose", "Binu Vadakkan", "Anu Kunnel"}
    # Same name ignoring case and spaces, same phone digits: a duplicate.
    assert rows["Babu  &  mini KUNNEL"]["duplicateOf"] == kunnels["a"]["id"]
    assert rows["Babu  &  mini KUNNEL"]["guest"]["headcount"] == 2
    # A missing phone on either side still counts as a match on the name.
    assert rows["Anu Kunnel"]["duplicateOf"] == kunnels["b"]["id"]
    assert rows["Tessa Kuriakose"]["duplicateOf"] is None
    assert rows["Tessa Kuriakose"]["guest"]["tags"] == ["VIP", "Elder"]
    assert rows["Tessa Kuriakose"]["householdName"] == "The Kuriakoses"
    assert rows["Binu Vadakkan"]["missingPhone"] is True
    assert rows["Tessa Kuriakose"]["missingPhone"] is False
    assert (job["newCount"], job["duplicateCount"], job["missingPhoneCount"]) == (2, 2, 2)
    assert [e["row"] for e in job["errors"]] == [5]
    assert len(ok(joel.get(GUESTS))) == 2  # nothing saved yet
    assert ok(joel.get(f"{IMPORT}/{job['id']}"))["id"] == job["id"]


def test_a_different_phone_is_not_a_duplicate(joel, kunnels):
    job = made(start(joel, "name,phone\nBabu & Mini Kunnel,+91 90000 00000\n"))
    assert job["rows"][0]["duplicateOf"] is None


def test_committing_creates_merges_and_skips_as_reviewed(joel, kunnels):
    job = made(start(joel))
    row = {r["guest"]["name"]: r["row"] for r in job["rows"]}
    result = ok(joel.post(f"{IMPORT}/{job['id']}/commit", json={"decisions": [
        {"row": row["Tessa Kuriakose"], "action": "create"},
        {"row": row["Binu Vadakkan"], "action": "create"},
        {"row": row["Babu  &  mini KUNNEL"], "action": "merge"},
        {"row": row["Anu Kunnel"], "action": "skip"},
    ]}))
    assert result == {"created": 2, "merged": 1, "skipped": 1}
    everyone = {g["name"]: g for g in ok(joel.get(GUESTS))}
    assert everyone["Tessa Kuriakose"]["household"] == "The Kuriakoses"
    assert everyone["Tessa Kuriakose"]["side"] == "bride"
    assert everyone["Binu Vadakkan"]["side"] == "friends"
    assert everyone["Binu Vadakkan"]["household"] == "Binu Vadakkan"  # no household: one of their own
    merged = everyone["Babu & Mini Kunnel"]
    assert merged["id"] == kunnels["a"]["id"]
    assert merged["phone"] == "98470-11111" and merged["relation"] == "Uncle"
    assert len(everyone) == 4


def test_an_imported_household_joins_an_existing_one_by_name_and_side(joel, kunnels):
    job = made(start(joel, "name,household,side\nSaly Kunnel,the kunnels,bride\n"))
    ok(joel.post(f"{IMPORT}/{job['id']}/commit", json={"decisions": [{"row": 2, "action": "create"}]}))
    home = next(h for h in ok(joel.get(HOUSEHOLDS)) if h["id"] == kunnels["home"]["id"])
    assert len(home["guestIds"]) == 3


def test_a_commit_is_checked_and_happens_once(joel, kunnels):
    job = made(start(joel))
    commit = f"{IMPORT}/{job['id']}/commit"
    assert joel.post(commit, json={"decisions": [{"row": 5, "action": "create"}]}).status_code == 400  # an error row
    tessa = next(r["row"] for r in job["rows"] if r["guest"]["name"] == "Tessa Kuriakose")
    assert joel.post(commit, json={"decisions": [{"row": tessa, "action": "merge"}]}).status_code == 400  # nothing to merge
    ok(joel.post(commit, json={"decisions": []}))
    assert joel.post(commit, json={"decisions": []}).status_code == 409


def test_a_discarded_import_is_gone(joel):
    job = made(start(joel))
    assert joel.delete(f"{IMPORT}/{job['id']}").status_code == 204
    assert joel.get(f"{IMPORT}/{job['id']}").status_code == 404


@pytest.mark.parametrize("text", ["", "phone,city\n123,Kochi\n", "name\n" + "x\n" * 2001])
def test_an_import_needs_a_name_column_and_a_sane_size(joel, text):
    assert start(joel, text).status_code == 400


def test_an_import_is_its_creators_alone(joel, susan, kunnels):
    job = made(start(joel))
    assert susan.get(f"{IMPORT}/{job['id']}").status_code == 404
    assert susan.post(f"{IMPORT}/{job['id']}/commit", json={"decisions": []}).status_code == 404


def test_a_coordinators_import_keeps_to_their_sides(susan, menons):
    job = made(start(susan, "name,side,phone\nRavi Menon,groom,+91 94470 33333\nLeela,bride,\nNo Side,,\nRavi Menon,bride,+91 94470 33333\n"))
    assert [r["guest"]["name"] for r in job["rows"]] == ["Leela", "Ravi Menon"]
    assert sorted(e["row"] for e in job["errors"]) == [2, 4]
    # The Menons' Ravi is on the groom's side, out of Susan's sight: never offered as a duplicate.
    assert all(r["duplicateOf"] is None for r in job["rows"])


def test_helpers_cant_import(nevin):
    assert start(nevin).status_code == 403


def test_a_merge_fills_only_what_the_row_says_and_adds_tags(joel, kunnels):
    """No headcount in the row: the couple stays at 2. Tags are added, not replaced."""
    job = made(start(joel, "name,phone,tags\nBabu & Mini Kunnel,+91 98470 11111,VIP\n"))
    ok(joel.post(f"{IMPORT}/{job['id']}/commit", json={"decisions": [{"row": 2, "action": "merge"}]}))
    merged = ok(joel.get(f"{GUESTS}/{kunnels['a']['id']}"))
    assert merged["headcount"] == 2
    assert merged["tags"] == ["Elder", "VIP"]


def test_the_same_person_twice_in_one_file_is_flagged(joel):
    job = made(start(joel, "name,phone,side\nTessa,+91 94470 55555,bride\ntessa,94470-55555,bride\nTessa,+91 90000 00000,bride\n"))
    assert [r["row"] for r in job["rows"]] == [2, 4]
    assert job["errors"] == [{"row": 3, "message": "The same guest as row 2"}]
    assert [r["side"] for r in job["rows"]] == ["bride", "bride"]


def test_a_commit_checks_the_coordinators_sides_again(joel, susan):
    """Susan's scope shrinks after she uploads: her bride's-side rows can't be saved."""
    job = made(start(susan, "name,side\nLeela,bride\n"))
    me = next(m for m in ok(joel.get("/api/v1/members")) if m["name"] == "Mary Karott")
    ok(joel.patch(f"/api/v1/members/{me['id']}", json={"scope": {"sides": ["friends"], "functionIds": []}}))
    assert susan.post(f"{IMPORT}/{job['id']}/commit", json={"decisions": [{"row": 2, "action": "create"}]}).status_code == 403
    assert ok(joel.get(GUESTS, params={"q": "Leela"})) == []


def test_a_coordinator_gets_one_other_guest_function_as_a_label_too(susan, joel, fn):
    ok(joel.patch(f"{FUNCTIONS}/{fn['reception']}", json={"venue": "Hotel Aida"}))
    label = ok(susan.get(f"{FUNCTIONS}/{fn['reception']}"))
    assert label["name"] == "Reception" and label["venue"] is None
    assert susan.get(f"{FUNCTIONS}/{fn['manthrakodi']}").status_code == 404
