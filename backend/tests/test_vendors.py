"""Vendors (#13): vendors with their status, functions and payments, balances
computed by the server, and the summary of booked vendors by category. Only
partners see vendors (docs/access.md: Vendors and vendor payments)."""

import pytest

from conftest import sign_in
from test_guests import FUNCTIONS, join, made, ok

VENDORS = "/api/v1/vendors"
PAYMENTS = "/api/v1/vendor-payments"


@pytest.fixture
def thomas(api, google):
    browser = api()
    sign_in(browser, google, "thomas@example.com", "Thomas Varghese")
    return browser


@pytest.fixture
def wedding(thomas):
    return made(thomas.post(FUNCTIONS, json={"name": "Wedding", "date": "2027-01-30", "guestEvent": True}))["id"]


def vendor(browser, name, category, **fields):
    return made(browser.post(VENDORS, json={"name": name, "category": category, **fields}))


def pay(browser, v, amount, due, paid_on=None, instalment="Advance"):
    return made(browser.post(f"{VENDORS}/{v['id']}/payments", json={"instalment": instalment, "amount": amount, "due": due, "paidOn": paid_on}))


def test_a_new_vendor_starts_researching_with_nothing_paid(thomas, wedding):
    v = vendor(thomas, "Lens & Light", "Photography", quote=180000, rating=4, phone="+91 98470 00000",
               functionIds=[wedding], nextStep="Call for a second quote")
    assert (v["status"], v["quote"], v["paid"], v["balance"], v["payments"]) == ("researching", 180000, 0, 180000, [])
    assert (v["functionIds"], v["nextStep"], v["rating"]) == ([wedding], "Call for a second quote", 4)
    assert ok(thomas.get(f"{VENDORS}/{v['id']}"))["name"] == "Lens & Light"


def test_a_vendor_moves_through_its_statuses_and_can_be_filtered(thomas):
    v = vendor(thomas, "Lens & Light", "Photography")
    vendor(thomas, "Spice Route", "Catering")
    for status in ("contacted", "quote", "booked"):
        assert ok(thomas.patch(f"{VENDORS}/{v['id']}", json={"status": status}))["status"] == status
    assert [x["name"] for x in ok(thomas.get(VENDORS, params={"status": "booked"}))] == ["Lens & Light"]
    assert [x["name"] for x in ok(thomas.get(VENDORS, params={"category": "Catering"}))] == ["Spice Route"]
    assert thomas.patch(f"{VENDORS}/{v['id']}", json={"status": "maybe"}).status_code == 400


def test_payments_make_the_paid_amount_and_balance(thomas):
    v = vendor(thomas, "Lens & Light", "Photography", quote=180000)
    advance = pay(thomas, v, 50000, "2026-12-01", paid_on="2026-11-28")
    due = pay(thomas, v, 130000, "2027-01-25", instalment="Balance")
    assert (advance["vendorId"], advance["vendor"], due["paidOn"]) == (v["id"], "Lens & Light", None)
    got = ok(thomas.get(f"{VENDORS}/{v['id']}"))
    assert (got["paid"], got["balance"]) == (50000, 130000)
    assert [p["instalment"] for p in got["payments"]] == ["Advance", "Balance"]
    ok(thomas.patch(f"{PAYMENTS}/{due['id']}", json={"paidOn": "2027-01-24"}))
    assert ok(thomas.get(f"{VENDORS}/{v['id']}"))["balance"] == 0
    assert thomas.delete(f"{PAYMENTS}/{advance['id']}").status_code == 204
    assert ok(thomas.get(f"{VENDORS}/{v['id']}"))["paid"] == 130000


def test_the_summary_is_booked_vendors_by_category(thomas):
    lens = vendor(thomas, "Lens & Light", "Photography", quote=180000, status="booked")
    pay(thomas, lens, 50000, "2026-12-01", paid_on="2026-11-28")
    vendor(thomas, "Frame Story", "Photography", quote=150000, status="quote")  # not booked
    spice = vendor(thomas, "Spice Route", "Catering", quote=600000, status="booked")
    pay(thomas, spice, 100000, "2027-01-10")  # due, not paid
    summary = ok(thomas.get(f"{VENDORS}/summary"))
    assert summary["categories"] == [
        {"category": "Catering", "booked": 600000, "paid": 0, "balance": 600000},
        {"category": "Photography", "booked": 180000, "paid": 50000, "balance": 130000},
    ]
    assert summary["totals"] == {"booked": 780000, "paid": 50000, "balance": 730000}


def test_deleting_a_vendor_takes_its_payments(thomas):
    v = vendor(thomas, "Lens & Light", "Photography", quote=1000)
    p = pay(thomas, v, 500, "2026-12-01")
    assert thomas.delete(f"{VENDORS}/{v['id']}").status_code == 204
    assert thomas.get(f"{VENDORS}/{v['id']}").status_code == 404
    assert thomas.patch(f"{PAYMENTS}/{p['id']}", json={"amount": 1}).status_code == 404


@pytest.mark.parametrize("body", [
    {"name": "x", "category": "y", "rating": 6},
    {"name": "x", "category": "y", "quote": -1},
    {"name": "x", "category": "y", "functionIds": ["nope"]},
    {"name": "x"},
])
def test_a_vendor_is_validated(thomas, body):
    assert thomas.post(VENDORS, json=body).status_code == 400


def test_a_payment_is_validated(thomas):
    v = vendor(thomas, "Lens & Light", "Photography")
    assert thomas.post(f"{VENDORS}/{v['id']}/payments", json={"amount": 10}).status_code == 400
    assert thomas.post(f"{VENDORS}/{v['id']}/payments", json={"amount": -1, "due": "2027-01-01"}).status_code == 400
    assert thomas.post(f"{VENDORS}/nope/payments", json={"amount": 1, "due": "2027-01-01"}).status_code == 404


def test_only_partners_see_vendors(api, google, thomas):
    v = vendor(thomas, "Lens & Light", "Photography")
    p = pay(thomas, v, 500, "2026-12-01")
    amma = join(api, google, thomas, "amma@example.com", "Mary Joseph", "coordinator", scope={"sides": ["bride"]})
    jerin = join(api, google, thomas, "jerin@example.com", "Jerin", "helper")
    for member in (amma, jerin):
        assert member.get(VENDORS).status_code == 403
        assert member.get(f"{VENDORS}/summary").status_code == 403
        assert member.get(f"{VENDORS}/{v['id']}").status_code == 403
        assert member.post(VENDORS, json={"name": "x", "category": "y"}).status_code == 403
        assert member.patch(f"{PAYMENTS}/{p['id']}", json={"amount": 1}).status_code == 403
    other = api()
    sign_in(other, google, "someone@example.com", "Someone Else")
    assert ok(other.get(VENDORS)) == []
    assert ok(other.get(f"{VENDORS}/summary"))["totals"] == {"booked": 0, "paid": 0, "balance": 0}
    assert other.get(f"{VENDORS}/{v['id']}").status_code == 404
    assert other.patch(f"{VENDORS}/{v['id']}", json={"status": "booked"}).status_code == 404
    assert other.post(f"{VENDORS}/{v['id']}/payments", json={"amount": 1, "due": "2027-01-01"}).status_code == 404
    assert other.patch(f"{PAYMENTS}/{p['id']}", json={"amount": 1}).status_code == 404
    assert other.delete(f"{PAYMENTS}/{p['id']}").status_code == 404
    assert other.delete(f"{VENDORS}/{v['id']}").status_code == 404


def test_another_weddings_bookings_and_functions_stay_out(api, google, thomas, wedding):
    vendor(thomas, "Lens & Light", "Photography", quote=180000, status="booked")
    other = api()
    sign_in(other, google, "someone@example.com", "Someone Else")
    assert ok(other.get(f"{VENDORS}/summary")) == {"categories": [], "totals": {"booked": 0, "paid": 0, "balance": 0}}
    assert other.post(VENDORS, json={"name": "x", "category": "y", "functionIds": [wedding]}).status_code == 400
