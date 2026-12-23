"""Functions and The wedding (#33): the couple mark one Function as The
wedding, the countdown's date follows it, and a Function's date may be "not
fixed yet"."""

import pytest

from conftest import sign_in

WORKSPACE = "/api/v1/workspace"
FUNCTIONS = "/api/v1/functions"


def made(response):
    assert response.status_code == 201, response.text
    return response.json()


def ok(response):
    assert response.status_code == 200, response.text
    return response.json()


@pytest.fixture
def joel(api, google):
    browser = api()
    sign_in(browser, google, "joel@example.com", "Joel Maruthodi")
    return browser


def join(api, google, partner, email, name, role, **extra):
    assert partner.post("/api/v1/invites", json={"email": email, "role": role, **extra}).status_code == 201
    browser = api()
    sign_in(browser, google, email, name)
    return browser


def test_a_new_workspace_has_no_wedding_and_no_countdown(joel):
    body = ok(joel.get(WORKSPACE))
    assert body["weddingFunctionId"] is None
    assert body["weddingDateTime"] is None
    assert "church" not in body and "receptionVenue" not in body


def test_marking_a_function_as_the_wedding_sets_the_countdown(joel):
    ceremony = made(joel.post(FUNCTIONS, json={"name": "Hindu wedding", "date": "2027-02-14", "time": "09:30"}))

    body = ok(joel.patch(WORKSPACE, json={"weddingFunctionId": ceremony["id"]}))

    assert body["weddingFunctionId"] == ceremony["id"]
    assert body["weddingDateTime"] == "2027-02-14T09:30:00+05:30"
    assert ok(joel.get(WORKSPACE))["weddingDateTime"] == "2027-02-14T09:30:00+05:30"


def test_partners_can_change_and_unmark_the_wedding(api, google, joel):
    tara = join(api, google, joel, "tara@example.com", "Tara Illickal", "partner")
    registered = made(joel.post(FUNCTIONS, json={"name": "Registered marriage", "date": "2027-01-10", "time": "11:00"}))
    reception = made(joel.post(FUNCTIONS, json={"name": "Reception", "date": "2027-01-12", "time": "19:00"}))
    ok(joel.patch(WORKSPACE, json={"weddingFunctionId": reception["id"]}))

    body = ok(tara.patch(WORKSPACE, json={"weddingFunctionId": registered["id"]}))
    assert body["weddingFunctionId"] == registered["id"]
    assert body["weddingDateTime"] == "2027-01-10T11:00:00+05:30"

    body = ok(joel.patch(WORKSPACE, json={"weddingFunctionId": None}))
    assert body["weddingFunctionId"] is None
    assert body["weddingDateTime"] is None


def test_other_fields_keep_the_wedding_when_left_out(joel):
    ceremony = made(joel.post(FUNCTIONS, json={"name": "Nikah", "date": "2027-03-01", "time": "16:00"}))
    ok(joel.patch(WORKSPACE, json={"weddingFunctionId": ceremony["id"]}))

    body = ok(joel.patch(WORKSPACE, json={"place": "Kozhikode"}))

    assert body["weddingFunctionId"] == ceremony["id"]
    assert body["place"] == "Kozhikode"


def test_the_countdown_follows_the_weddings_date_and_time(joel):
    ceremony = made(joel.post(FUNCTIONS, json={"name": "Church wedding", "date": "2027-02-13", "time": "11:00"}))
    ok(joel.patch(WORKSPACE, json={"weddingFunctionId": ceremony["id"]}))

    ok(joel.patch(f"{FUNCTIONS}/{ceremony['id']}", json={"date": "2027-02-06", "time": "10:00"}))
    assert ok(joel.get(WORKSPACE))["weddingDateTime"] == "2027-02-06T10:00:00+05:30"

    ok(joel.patch(f"{FUNCTIONS}/{ceremony['id']}", json={"time": None}))  # time not fixed yet: from midnight
    assert ok(joel.get(WORKSPACE))["weddingDateTime"] == "2027-02-06T00:00:00+05:30"


def test_an_undated_wedding_has_no_countdown(joel):
    ceremony = made(joel.post(FUNCTIONS, json={"name": "Hindu wedding"}))
    assert ceremony["date"] is None and ceremony["time"] is None
    assert ceremony["status"] == "upcoming"

    body = ok(joel.patch(WORKSPACE, json={"weddingFunctionId": ceremony["id"]}))

    assert body["weddingFunctionId"] == ceremony["id"]
    assert body["weddingDateTime"] is None


def test_a_dated_function_can_go_back_to_not_fixed_yet(joel):
    party = made(joel.post(FUNCTIONS, json={"name": "Party", "date": "2027-04-01", "time": "20:00"}))

    body = ok(joel.patch(f"{FUNCTIONS}/{party['id']}", json={"date": None, "time": None}))

    assert body["date"] is None and body["time"] is None
    listed = {f["id"]: f for f in ok(joel.get(FUNCTIONS))}
    assert listed[party["id"]]["date"] is None


def test_undated_functions_list_last_and_stay_off_the_calendar(joel):
    later = made(joel.post(FUNCTIONS, json={"name": "Mehendi"}))
    dated = made(joel.post(FUNCTIONS, json={"name": "Sangeet", "date": "2027-02-11"}))

    assert [f["id"] for f in ok(joel.get(FUNCTIONS))] == [dated["id"], later["id"]]
    calendar = ok(joel.get("/api/v1/calendar", params={"from": "2027-01-01", "to": "2027-12-31"}))
    assert [e["id"] for e in calendar if e["kind"] == "function"] == [dated["id"]]


def test_deleting_the_wedding_unmarks_it(joel):
    ceremony = made(joel.post(FUNCTIONS, json={"name": "Church wedding", "date": "2027-02-13"}))
    ok(joel.patch(WORKSPACE, json={"weddingFunctionId": ceremony["id"]}))

    assert joel.delete(f"{FUNCTIONS}/{ceremony['id']}").status_code == 204

    body = ok(joel.get(WORKSPACE))
    assert body["weddingFunctionId"] is None
    assert body["weddingDateTime"] is None


def test_only_this_workspaces_functions_can_be_the_wedding(api, google, joel):
    stranger = api()
    sign_in(stranger, google, "someone@example.com", "Someone Else")
    theirs = made(stranger.post(FUNCTIONS, json={"name": "Their wedding", "date": "2027-05-05"}))

    for wedding_id in [theirs["id"], "no-such-function"]:
        response = joel.patch(WORKSPACE, json={"weddingFunctionId": wedding_id})
        assert response.status_code == 400, response.text
        assert response.json()["type"] == "/problems/validation"
    assert ok(stranger.get(WORKSPACE))["weddingFunctionId"] is None


def test_coordinators_and_helpers_cannot_mark_the_wedding(api, google, joel):
    ceremony = made(joel.post(FUNCTIONS, json={"name": "Church wedding", "date": "2027-02-13"}))
    susan = join(api, google, joel, "susan@example.com", "Susan", "coordinator", scope={"sides": ["bride"]})
    nevin = join(api, google, joel, "nevin@example.com", "Nevin", "helper")

    for member in (susan, nevin):
        assert member.patch(WORKSPACE, json={"weddingFunctionId": ceremony["id"]}).status_code == 403
        assert ok(member.get(WORKSPACE))["weddingFunctionId"] is None


def test_the_church_reception_venue_and_wedding_time_are_no_longer_workspace_fields(joel):
    for body in [{"church": "St. Mary's"}, {"receptionVenue": "Le Meridien"},
                 {"weddingDateTime": "2027-01-24T10:30:00+05:30"}]:
        response = joel.patch(WORKSPACE, json=body)
        assert response.status_code == 400, body
        assert response.json()["type"] == "/problems/validation"
