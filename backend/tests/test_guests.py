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


def household(browser, name="The Kurians", side="bride", **fields):
    return made(browser.post(HOUSEHOLDS, json={"name": name, "side": side, **fields}))


def guest(browser, home, name="A guest", **fields):
    return made(browser.post(GUESTS, json={"name": name, "householdId": home["id"], **fields}))


@pytest.fixture
def thomas(api, google):
    browser = api()
    sign_in(browser, google, "thomas@example.com", "Thomas Varghese")
    return browser


@pytest.fixture
def fn(thomas):
    """The wedding and reception take RSVPs; the Manthrakodi doesn't."""
    def add(name, day, guest_event=True):
        return made(thomas.post(FUNCTIONS, json={"name": name, "date": day, "guestEvent": guest_event}))["id"]
    return {
        "wedding": add("Wedding", "2027-01-30"),
        "reception": add("Reception", "2027-01-30"),
        "manthrakodi": add("Manthrakodi", "2027-01-20", guest_event=False),
    }


@pytest.fixture
def amma(api, google, thomas, fn):
    """Bride's side coordinator, in charge of the wedding only."""
    return join(api, google, thomas, "amma@example.com", "Mary Joseph", "coordinator",
                scope={"sides": ["bride"], "functionIds": [fn["wedding"]]})


@pytest.fixture
def jerin(api, google, thomas):
    return join(api, google, thomas, "jerin@example.com", "Jerin", "helper")


@pytest.fixture
def kurians(thomas, fn):
    """A bride's-side household of two invitation lines, both invited to the wedding."""
    home = household(thomas, "The Kurians", "bride", city="Kottayam")
    a = guest(thomas, home, "Babu & Mini Kurian", headcount=2, phone="+91 98470 11111", tags=["Elder"],
              relation="Uncle", diet="Non-veg", rsvp={fn["wedding"]: "yes", fn["reception"]: "pending"})
    b = guest(thomas, home, "Anu Kurian", phone="+91 98470 22222", rsvp={fn["wedding"]: "yes"})
    return {"home": home, "a": a, "b": b}


@pytest.fixture
def menons(thomas, fn):
    home = household(thomas, "The Menons", "groom", city="Thrissur")
    g = guest(thomas, home, "Ravi Menon", headcount=3, phone="+91 94470 33333",
              rsvp={fn["wedding"]: "no", fn["reception"]: "maybe"})
    return {"home": home, "g": g}


# ── Households and guests ────────────────────────────────────────────────────

def test_a_household_counts_its_guests_and_lists_them(thomas, kurians):
    home = next(h for h in ok(thomas.get(HOUSEHOLDS)) if h["id"] == kurians["home"]["id"])
    assert home["name"] == "The Kurians"
    assert home["side"] == "bride"
    assert home["city"] == "Kottayam"
    assert home["headcount"] == 3
    assert sorted(home["guestIds"]) == sorted([kurians["a"]["id"], kurians["b"]["id"]])
    assert home["tableId"] is None


def test_a_guest_carries_every_field_and_its_household_side(thomas, kurians, fn):
    g = ok(thomas.get(f"{GUESTS}/{kurians['a']['id']}"))
    assert g["name"] == "Babu & Mini Kurian"
    assert g["householdId"] == kurians["home"]["id"]
    assert g["household"] == "The Kurians"
    assert g["side"] == "bride"
    assert g["headcount"] == 2
    assert g["relation"] == "Uncle"
    assert g["phone"] == "+91 98470 11111"
    assert g["tags"] == ["Elder"]
    assert g["diet"] == "Non-veg"
    assert g["rsvp"] == {fn["wedding"]: "yes", fn["reception"]: "pending"}
    assert g["accommodation"] == {"needed": False}
    assert g["pickup"] == {"needed": False}


def test_editing_a_guest_changes_only_what_was_sent(thomas, kurians):
    changed = ok(thomas.patch(f"{GUESTS}/{kurians['b']['id']}", json={"allergies": "Peanuts", "headcount": 2}))
    assert changed["allergies"] == "Peanuts"
    assert changed["headcount"] == 2
    assert changed["phone"] == "+91 98470 22222"


def test_a_guest_can_move_to_another_household(thomas, kurians, menons):
    moved = ok(thomas.patch(f"{GUESTS}/{kurians['b']['id']}", json={"householdId": menons["home"]["id"]}))
    assert moved["side"] == "groom"
    homes = {h["id"]: h for h in ok(thomas.get(HOUSEHOLDS))}
    assert homes[kurians["home"]["id"]]["headcount"] == 2
    assert homes[menons["home"]["id"]]["headcount"] == 4


def test_deleting_a_household_deletes_its_guests(thomas, kurians):
    assert thomas.delete(f"{HOUSEHOLDS}/{kurians['home']['id']}").status_code == 204
    assert thomas.get(f"{GUESTS}/{kurians['a']['id']}").status_code == 404
    assert ok(thomas.get(GUESTS)) == []


def test_deleting_a_guest(thomas, kurians):
    assert thomas.delete(f"{GUESTS}/{kurians['a']['id']}").status_code == 204
    assert [g["id"] for g in ok(thomas.get(GUESTS))] == [kurians["b"]["id"]]


@pytest.mark.parametrize("body", [
    {"name": "", "side": "bride"},
    {"name": "X", "side": "neighbours"},
    {"name": "X"},
])
def test_a_household_needs_a_name_and_a_known_side(thomas, body):
    assert thomas.post(HOUSEHOLDS, json=body).status_code == 400


def test_a_guest_needs_a_household_in_this_workspace(thomas, api, google):
    other = api()
    sign_in(other, google, "someone@example.com", "Someone Else")
    theirs = household(other, "Theirs")
    assert thomas.post(GUESTS, json={"name": "X", "householdId": theirs["id"]}).status_code == 400
    assert thomas.post(GUESTS, json={"name": "X"}).status_code == 400


@pytest.mark.parametrize("fields", [{"headcount": 0}, {"diet": "Keto"}])
def test_guest_fields_are_validated(thomas, kurians, fields):
    assert thomas.patch(f"{GUESTS}/{kurians['a']['id']}", json=fields).status_code == 400


# ── RSVPs ────────────────────────────────────────────────────────────────────

def test_setting_one_rsvp_leaves_the_others(thomas, kurians, fn):
    g = ok(thomas.put(f"{GUESTS}/{kurians['a']['id']}/rsvp/{fn['reception']}", json={"rsvp": "yes"}))
    assert g["rsvp"] == {fn["wedding"]: "yes", fn["reception"]: "yes"}


def test_the_rsvp_map_on_patch_is_the_whole_invitation(thomas, kurians, fn):
    """Functions left out of the map mean not invited."""
    g = ok(thomas.patch(f"{GUESTS}/{kurians['a']['id']}", json={"rsvp": {fn["reception"]: "no"}}))
    assert g["rsvp"] == {fn["reception"]: "no"}


def test_only_guest_functions_take_rsvps(thomas, kurians, fn):
    put = thomas.put(f"{GUESTS}/{kurians['a']['id']}/rsvp/{fn['manthrakodi']}", json={"rsvp": "yes"})
    assert put.status_code == 409
    assert thomas.patch(f"{GUESTS}/{kurians['a']['id']}", json={"rsvp": {fn["manthrakodi"]: "yes"}}).status_code == 400
    assert thomas.put(f"{GUESTS}/{kurians['a']['id']}/rsvp/nope", json={"rsvp": "yes"}).status_code == 404


def test_a_household_rsvp_is_its_guests_common_answer_or_mixed(thomas, kurians, fn):
    home = next(h for h in ok(thomas.get(HOUSEHOLDS)) if h["id"] == kurians["home"]["id"])
    # Both said yes to the wedding; only one is invited to the reception.
    assert home["rsvp"] == {fn["wedding"]: "yes", fn["reception"]: "mixed"}


def test_setting_a_household_rsvp_sets_every_guest(thomas, kurians, fn):
    home = ok(thomas.put(f"{HOUSEHOLDS}/{kurians['home']['id']}/rsvp/{fn['reception']}", json={"rsvp": "no"}))
    assert home["rsvp"][fn["reception"]] == "no"
    assert ok(thomas.get(f"{GUESTS}/{kurians['b']['id']}"))["rsvp"][fn["reception"]] == "no"
    assert thomas.put(f"{HOUSEHOLDS}/{kurians['home']['id']}/rsvp/{fn['manthrakodi']}", json={"rsvp": "no"}).status_code == 409


def test_deleting_a_function_drops_its_rsvps(thomas, kurians, fn):
    assert thomas.delete(f"{FUNCTIONS}/{fn['reception']}").status_code == 204
    assert ok(thomas.get(f"{GUESTS}/{kurians['a']['id']}"))["rsvp"] == {fn["wedding"]: "yes"}


# ── Lists, filters, summary and function counts ──────────────────────────────

def test_guests_filter_by_side_function_rsvp_tag_and_search(thomas, kurians, menons, fn):
    def ids(**params):
        return sorted(g["id"] for g in ok(thomas.get(GUESTS, params=params)))
    a, b, ravi = kurians["a"]["id"], kurians["b"]["id"], menons["g"]["id"]
    assert ids(side="groom") == [ravi]
    assert ids(functionId=fn["reception"]) == sorted([a, ravi])
    assert ids(rsvp="no") == [ravi]
    assert ids(tag="Elder") == [a]
    assert ids(q="kottayam") == sorted([a, b])
    assert ids(q="uncle") == [a]
    assert ids(q="menons") == [ravi]


def test_the_summary_counts_heads_by_answer_side_and_function(thomas, kurians, menons, fn):
    """Kurians: 2 + 1 heads, yes to the wedding. Menons: 3 heads, no to the
    wedding, maybe to the reception, so still pending overall."""
    s = ok(thomas.get(f"{GUESTS}/summary"))
    assert s["invited"] == 6
    assert s["confirmed"] == 3
    assert s["declined"] == 0
    assert s["pending"] == 3
    assert s["bySide"] == {"bride": 3, "groom": 3, "friends": 0}
    assert s["outOfTown"] == 0
    assert s["byFunction"][fn["wedding"]] == {"invited": 6, "yes": 3, "no": 3, "maybe": 0, "pending": 0}
    assert s["byFunction"][fn["reception"]] == {"invited": 5, "yes": 0, "no": 0, "maybe": 3, "pending": 2}


def test_a_guest_who_declines_everything_counts_as_declined(thomas, menons, fn):
    ok(thomas.patch(f"{GUESTS}/{menons['g']['id']}", json={"rsvp": {fn["wedding"]: "no", fn["reception"]: "no"}}))
    s = ok(thomas.get(f"{GUESTS}/summary"))
    assert (s["declined"], s["pending"], s["confirmed"]) == (3, 0, 0)


def test_functions_count_invited_and_confirmed_heads(thomas, kurians, menons, fn):
    functions = {f["id"]: f for f in ok(thomas.get(FUNCTIONS))}
    assert (functions[fn["wedding"]]["invited"], functions[fn["wedding"]]["confirmed"]) == (6, 3)
    assert (functions[fn["reception"]]["invited"], functions[fn["reception"]]["confirmed"]) == (5, 0)
    assert functions[fn["manthrakodi"]]["invited"] == 0


# ── Who sees what ────────────────────────────────────────────────────────────

def test_a_coordinator_sees_only_their_sides(amma, kurians, menons):
    assert [h["name"] for h in ok(amma.get(HOUSEHOLDS))] == ["The Kurians"]
    assert sorted(g["id"] for g in ok(amma.get(GUESTS))) == sorted([kurians["a"]["id"], kurians["b"]["id"]])
    assert amma.get(f"{GUESTS}/{menons['g']['id']}").status_code == 404


def test_a_filter_never_widens_a_coordinators_scope(amma, kurians, menons):
    assert ok(amma.get(GUESTS, params={"side": "groom"})) == []
    assert ok(amma.get(HOUSEHOLDS, params={"side": "groom"})) == []


def test_a_coordinator_edits_their_sides_only(amma, kurians, menons, fn):
    assert ok(amma.patch(f"{GUESTS}/{kurians['a']['id']}", json={"notes": "Needs a chair"}))["notes"] == "Needs a chair"
    mine = household(amma, "The Josephs", "bride")
    guest(amma, mine, "Joseph")
    assert amma.post(HOUSEHOLDS, json={"name": "Not mine", "side": "groom"}).status_code == 403
    assert amma.patch(f"{GUESTS}/{menons['g']['id']}", json={"notes": "x"}).status_code == 404
    assert amma.delete(f"{HOUSEHOLDS}/{menons['home']['id']}").status_code == 404
    assert amma.put(f"{GUESTS}/{menons['g']['id']}/rsvp/{fn['wedding']}", json={"rsvp": "yes"}).status_code == 404


def test_a_coordinator_cant_move_a_guest_or_household_off_their_sides(amma, kurians, menons):
    assert amma.patch(f"{GUESTS}/{kurians['a']['id']}", json={"householdId": menons["home"]["id"]}).status_code == 400
    assert amma.patch(f"{HOUSEHOLDS}/{kurians['home']['id']}", json={"side": "groom"}).status_code == 403
    assert ok(amma.get(f"{GUESTS}/{kurians['a']['id']}"))["side"] == "bride"


def test_a_coordinators_summary_and_function_counts_cover_their_sides(amma, kurians, menons, fn):
    s = ok(amma.get(f"{GUESTS}/summary"))
    assert (s["invited"], s["confirmed"]) == (3, 3)
    assert s["bySide"] == {"bride": 3, "groom": 0, "friends": 0}
    wedding = next(f for f in ok(amma.get(FUNCTIONS)) if f["id"] == fn["wedding"])
    assert (wedding["invited"], wedding["confirmed"]) == (3, 3)


def test_a_coordinator_gets_the_names_and_dates_of_other_guest_functions(amma, thomas, kurians, fn):
    """To label RSVP columns: name and date only, no editing, no non-guest functions."""
    ok(thomas.patch(f"{FUNCTIONS}/{fn['reception']}", json={"venue": "Hotel Aida", "notes": "Band at 8"}))
    listed = {f["id"]: f for f in ok(amma.get(FUNCTIONS))}
    assert set(listed) == {fn["wedding"], fn["reception"]}
    reception = listed[fn["reception"]]
    assert (reception["name"], reception["date"], reception["guestEvent"]) == ("Reception", "2027-01-30", True)
    assert reception["venue"] is None and reception["notes"] is None
    assert reception["invited"] == 2  # Babu & Mini, over Amma's side only
    assert amma.patch(f"{FUNCTIONS}/{fn['reception']}", json={"name": "Mine now"}).status_code == 404
    assert amma.get(f"{FUNCTIONS}/{fn['reception']}/run-sheet").status_code == 404


def test_helpers_and_outsiders_get_no_guests(jerin, api, google, thomas, kurians):
    for path in (HOUSEHOLDS, GUESTS, f"{GUESTS}/summary"):
        assert jerin.get(path).status_code == 403
    other = api()
    sign_in(other, google, "someone@example.com", "Someone Else")
    assert ok(other.get(GUESTS)) == []
    assert other.get(f"{GUESTS}/{kurians['a']['id']}").status_code == 404
    assert other.delete(f"{HOUSEHOLDS}/{kurians['home']['id']}").status_code == 404


# ── CSV import ───────────────────────────────────────────────────────────────

IMPORT = f"{GUESTS}/import"
CSV = """Name,Household,Side,Phone,City,Tags,Headcount,Pet
Babu  &  mini KURIAN,The Kurians,bride,98470-11111,Kottayam,,2,cat
Tessa Kuriakose,The Kuriakoses,bride,+91 94470 55555,Kottayam,VIP;Elder,1,
Binu Thomas,,friends,,Thrissur,,,
Bad Row,,cousins,,,,,
Anu Kurian,The Kurians,bride,,Kottayam,,,
"""


def start(browser, text=CSV):
    return browser.post(IMPORT, content=text.encode(), headers={"Content-Type": "text/csv"})


def test_an_import_parses_rows_and_flags_duplicates_and_missing_phones_without_saving(thomas, kurians):
    job = made(start(thomas))
    rows = {r["guest"]["name"]: r for r in job["rows"]}
    assert set(rows) == {"Babu  &  mini KURIAN", "Tessa Kuriakose", "Binu Thomas", "Anu Kurian"}
    # Same name ignoring case and spaces, same phone digits: a duplicate.
    assert rows["Babu  &  mini KURIAN"]["duplicateOf"] == kurians["a"]["id"]
    assert rows["Babu  &  mini KURIAN"]["guest"]["headcount"] == 2
    # A missing phone on either side still counts as a match on the name.
    assert rows["Anu Kurian"]["duplicateOf"] == kurians["b"]["id"]
    assert rows["Tessa Kuriakose"]["duplicateOf"] is None
    assert rows["Tessa Kuriakose"]["guest"]["tags"] == ["VIP", "Elder"]
    assert rows["Tessa Kuriakose"]["householdName"] == "The Kuriakoses"
    assert rows["Binu Thomas"]["missingPhone"] is True
    assert rows["Tessa Kuriakose"]["missingPhone"] is False
    assert (job["newCount"], job["duplicateCount"], job["missingPhoneCount"]) == (2, 2, 2)
    assert [e["row"] for e in job["errors"]] == [5]
    assert len(ok(thomas.get(GUESTS))) == 2  # nothing saved yet
    assert ok(thomas.get(f"{IMPORT}/{job['id']}"))["id"] == job["id"]


def test_a_different_phone_is_not_a_duplicate(thomas, kurians):
    job = made(start(thomas, "name,phone\nBabu & Mini Kurian,+91 90000 00000\n"))
    assert job["rows"][0]["duplicateOf"] is None


def test_committing_creates_merges_and_skips_as_reviewed(thomas, kurians):
    job = made(start(thomas))
    row = {r["guest"]["name"]: r["row"] for r in job["rows"]}
    result = ok(thomas.post(f"{IMPORT}/{job['id']}/commit", json={"decisions": [
        {"row": row["Tessa Kuriakose"], "action": "create"},
        {"row": row["Binu Thomas"], "action": "create"},
        {"row": row["Babu  &  mini KURIAN"], "action": "merge"},
        {"row": row["Anu Kurian"], "action": "skip"},
    ]}))
    assert result == {"created": 2, "merged": 1, "skipped": 1}
    everyone = {g["name"]: g for g in ok(thomas.get(GUESTS))}
    assert everyone["Tessa Kuriakose"]["household"] == "The Kuriakoses"
    assert everyone["Tessa Kuriakose"]["side"] == "bride"
    assert everyone["Binu Thomas"]["side"] == "friends"
    assert everyone["Binu Thomas"]["household"] == "Binu Thomas"  # no household: one of their own
    merged = everyone["Babu & Mini Kurian"]
    assert merged["id"] == kurians["a"]["id"]
    assert merged["phone"] == "98470-11111" and merged["relation"] == "Uncle"
    assert len(everyone) == 4


def test_an_imported_household_joins_an_existing_one_by_name_and_side(thomas, kurians):
    job = made(start(thomas, "name,household,side\nSaly Kurian,the kurians,bride\n"))
    ok(thomas.post(f"{IMPORT}/{job['id']}/commit", json={"decisions": [{"row": 2, "action": "create"}]}))
    home = next(h for h in ok(thomas.get(HOUSEHOLDS)) if h["id"] == kurians["home"]["id"])
    assert len(home["guestIds"]) == 3


def test_a_commit_is_checked_and_happens_once(thomas, kurians):
    job = made(start(thomas))
    commit = f"{IMPORT}/{job['id']}/commit"
    assert thomas.post(commit, json={"decisions": [{"row": 5, "action": "create"}]}).status_code == 400  # an error row
    tessa = next(r["row"] for r in job["rows"] if r["guest"]["name"] == "Tessa Kuriakose")
    assert thomas.post(commit, json={"decisions": [{"row": tessa, "action": "merge"}]}).status_code == 400  # nothing to merge
    ok(thomas.post(commit, json={"decisions": []}))
    assert thomas.post(commit, json={"decisions": []}).status_code == 409


def test_a_discarded_import_is_gone(thomas):
    job = made(start(thomas))
    assert thomas.delete(f"{IMPORT}/{job['id']}").status_code == 204
    assert thomas.get(f"{IMPORT}/{job['id']}").status_code == 404


@pytest.mark.parametrize("text", ["", "phone,city\n123,Kochi\n", "name\n" + "x\n" * 2001])
def test_an_import_needs_a_name_column_and_a_sane_size(thomas, text):
    assert start(thomas, text).status_code == 400


def test_an_import_is_its_creators_alone(thomas, amma, kurians):
    job = made(start(thomas))
    assert amma.get(f"{IMPORT}/{job['id']}").status_code == 404
    assert amma.post(f"{IMPORT}/{job['id']}/commit", json={"decisions": []}).status_code == 404


def test_a_coordinators_import_keeps_to_their_sides(amma, menons):
    job = made(start(amma, "name,side,phone\nRavi Menon,groom,+91 94470 33333\nLeela,bride,\nNo Side,,\nRavi Menon,bride,+91 94470 33333\n"))
    assert [r["guest"]["name"] for r in job["rows"]] == ["Leela", "Ravi Menon"]
    assert sorted(e["row"] for e in job["errors"]) == [2, 4]
    # The Menons' Ravi is on the groom's side, out of Amma's sight: never offered as a duplicate.
    assert all(r["duplicateOf"] is None for r in job["rows"])


def test_helpers_cant_import(jerin):
    assert start(jerin).status_code == 403


def test_a_merge_fills_only_what_the_row_says_and_adds_tags(thomas, kurians):
    """No headcount in the row: the couple stays at 2. Tags are added, not replaced."""
    job = made(start(thomas, "name,phone,tags\nBabu & Mini Kurian,+91 98470 11111,VIP\n"))
    ok(thomas.post(f"{IMPORT}/{job['id']}/commit", json={"decisions": [{"row": 2, "action": "merge"}]}))
    merged = ok(thomas.get(f"{GUESTS}/{kurians['a']['id']}"))
    assert merged["headcount"] == 2
    assert merged["tags"] == ["Elder", "VIP"]


def test_the_same_person_twice_in_one_file_is_flagged(thomas):
    job = made(start(thomas, "name,phone,side\nTessa,+91 94470 55555,bride\ntessa,94470-55555,bride\nTessa,+91 90000 00000,bride\n"))
    assert [r["row"] for r in job["rows"]] == [2, 4]
    assert job["errors"] == [{"row": 3, "message": "The same guest as row 2"}]
    assert [r["side"] for r in job["rows"]] == ["bride", "bride"]


def test_a_commit_checks_the_coordinators_sides_again(thomas, amma):
    """Amma's scope shrinks after she uploads: her bride's-side rows can't be saved."""
    job = made(start(amma, "name,side\nLeela,bride\n"))
    me = next(m for m in ok(thomas.get("/api/v1/members")) if m["name"] == "Mary Joseph")
    ok(thomas.patch(f"/api/v1/members/{me['id']}", json={"scope": {"sides": ["friends"], "functionIds": []}}))
    assert amma.post(f"{IMPORT}/{job['id']}/commit", json={"decisions": [{"row": 2, "action": "create"}]}).status_code == 403
    assert ok(thomas.get(GUESTS, params={"q": "Leela"})) == []


def test_a_coordinator_gets_one_other_guest_function_as_a_label_too(amma, thomas, fn):
    ok(thomas.patch(f"{FUNCTIONS}/{fn['reception']}", json={"venue": "Hotel Aida"}))
    label = ok(amma.get(f"{FUNCTIONS}/{fn['reception']}"))
    assert label["name"] == "Reception" and label["venue"] is None
    assert amma.get(f"{FUNCTIONS}/{fn['manthrakodi']}").status_code == 404
