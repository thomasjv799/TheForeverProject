"""Files, the documents vault and shopping (#14). A file is the uploader's
alone until an item takes it; from then on whoever may see the item may
download it, and nobody else (docs/access.md: Files, Documents, Shopping)."""

import datetime
from zoneinfo import ZoneInfo

import pytest

from conftest import sign_in
from test_guests import join, made, ok

FILES = "/api/v1/files"
DOCUMENTS = "/api/v1/documents"
SHOPPING = "/api/v1/shopping"


def ist_today():
    """Today in India: what the API dates things by."""
    return datetime.datetime.now(ZoneInfo("Asia/Kolkata")).date()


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


def upload(browser, name="photo.png", data=PNG, content_type="image/png"):
    return made(browser.post(FILES, files={"file": (name, data, content_type)}))


def member_id(browser, name):
    return next(m["id"] for m in ok(browser.get("/api/v1/members")) if m["name"] == name)


def document(browser, file_id, name="Caterer contract", folder="Contracts", visibility="shared"):
    return made(browser.post(DOCUMENTS, json={"name": name, "folder": folder, "fileId": file_id, "visibility": visibility}))


# ── Files ────────────────────────────────────────────────────────────────────

def test_an_upload_is_stored_and_its_uploader_can_download_it(joel):
    f = upload(joel)
    assert (f["name"], f["size"], f["contentType"], f["url"]) == ("photo.png", len(PNG), "image/png", f"/api/v1/files/{f['id']}")
    got = joel.get(f["url"])
    assert got.status_code == 200 and got.content == PNG
    assert got.headers["content-type"] == "image/png"
    assert got.headers["x-content-type-options"] == "nosniff"


def test_an_unattached_file_is_its_uploaders_alone(joel, tara):
    f = upload(joel)
    assert tara.get(f["url"]).status_code == 404
    assert tara.delete(f["url"]).status_code == 404
    assert joel.delete(f["url"]).status_code == 204
    assert joel.get(f["url"]).status_code == 404


def test_only_photos_and_pdfs_can_be_uploaded(joel):
    html = joel.post(FILES, files={"file": ("page.html", b"<script>alert(1)</script>", "text/html")})
    disguised = joel.post(FILES, files={"file": ("page.pdf", b"<script>alert(1)</script>", "application/pdf")})

    assert html.status_code == 415
    assert disguised.status_code == 415
    for kind, data in [("image/jpeg", b"\xff\xd8\xff\xe0" + b"0" * 16), ("image/webp", b"RIFF\x00\x00\x00\x00WEBPVP8 "),
                       ("image/heic", b"\x00\x00\x00\x18ftypheic" + b"0" * 8), ("application/pdf", b"%PDF-1.7")]:
        assert joel.post(FILES, files={"file": ("f", data, kind)}).status_code == 201, kind


def test_a_file_over_15_mb_is_refused(joel):
    big = joel.post(FILES, files={"file": ("big.pdf", b"%PDF-" + b"0" * (15 * 1024 * 1024), "application/pdf")})
    assert big.status_code == 413


def test_an_upload_needs_a_file(joel):
    assert joel.post(FILES, data={"nothing": "here"}).status_code == 400


# ── Documents ────────────────────────────────────────────────────────────────

def test_a_shared_document_is_both_partners(joel, tara):
    f = upload(joel, "contract.pdf", b"%PDF-1.7", "application/pdf")
    d = document(joel, f["id"])
    assert (d["name"], d["folder"], d["visibility"], d["file"]["id"]) == ("Caterer contract", "Contracts", "shared", f["id"])
    assert d["owner"] == member_id(joel, "Joel Maruthodi") and d["added"] == ist_today().isoformat()
    assert [x["name"] for x in ok(tara.get(DOCUMENTS))] == ["Caterer contract"]
    assert tara.get(f["url"]).content == b"%PDF-1.7"
    assert joel.delete(f["url"]).status_code == 409  # attached: delete the document instead


def test_a_private_document_and_its_file_are_its_owners_alone(joel, tara):
    f = upload(joel, "passport.pdf", b"%PDF-1.7", "application/pdf")
    d = document(joel, f["id"], "Passport", "IDs", "private")
    assert ok(tara.get(DOCUMENTS)) == []
    assert tara.get(f["url"]).status_code == 404
    assert tara.patch(f"{DOCUMENTS}/{d['id']}", json={"name": "x"}).status_code == 404
    assert tara.delete(f"{DOCUMENTS}/{d['id']}").status_code == 404


def test_only_the_owner_changes_a_shared_document(joel, tara):
    d = document(joel, upload(joel)["id"])
    assert tara.patch(f"{DOCUMENTS}/{d['id']}", json={"name": "x"}).status_code == 403
    assert ok(joel.patch(f"{DOCUMENTS}/{d['id']}", json={"name": "Final contract", "folder": "Receipts"}))["folder"] == "Receipts"
    assert [x["name"] for x in ok(joel.get(DOCUMENTS, params={"folder": "Receipts"}))] == ["Final contract"]


def test_deleting_a_document_deletes_its_file(joel):
    f = upload(joel)
    d = document(joel, f["id"])
    assert joel.delete(f"{DOCUMENTS}/{d['id']}").status_code == 204
    assert joel.get(f["url"]).status_code == 404


def test_a_document_takes_only_your_own_unattached_upload(joel, tara):
    theirs = upload(tara)
    assert joel.post(DOCUMENTS, json={"name": "x", "folder": "Other", "fileId": theirs["id"], "visibility": "shared"}).status_code == 400
    mine = upload(joel)
    document(joel, mine["id"])
    assert joel.post(DOCUMENTS, json={"name": "y", "folder": "Other", "fileId": mine["id"], "visibility": "shared"}).status_code == 409
    assert joel.post(DOCUMENTS, json={"name": "z", "folder": "Other", "visibility": "shared"}).status_code == 400


# ── Shopping ─────────────────────────────────────────────────────────────────

def test_a_shopping_item_carries_a_photo_receipt_stage_and_rental(joel, tara):
    photo, receipt = upload(joel), upload(joel, "bill.pdf", b"%PDF-1.7", "application/pdf")
    item = made(joel.post(SHOPPING, json={
        "title": "Manthrakodi saree", "list": "Outfits", "price": 85000, "stage": "ordered", "store": "Kalyan Silks",
        "photoFileId": photo["id"], "receiptFileId": receipt["id"], "receiptAmount": 85000,
        "trialDate": "2027-01-05", "rental": {"pickup": "2027-02-11", "return": "2027-02-16", "deposit": 5000},
    }))
    assert (item["photo"]["id"], item["receipt"]["file"]["id"], item["receipt"]["amount"]) == (photo["id"], receipt["id"], 85000)
    assert (item["stage"], item["trialDate"], item["rental"]) == ("ordered", "2027-01-05", {"pickup": "2027-02-11", "return": "2027-02-16", "deposit": 5000})
    assert item["createdBy"] == member_id(joel, "Joel Maruthodi")
    assert tara.get(photo["url"]).status_code == 200
    moved = ok(joel.patch(f"{SHOPPING}/{item['id']}", json={"stage": "ready", "rental": None}))
    assert (moved["stage"], moved.get("rental")) == ("ready", None)
    assert [x["title"] for x in ok(tara.get(SHOPPING, params={"stage": "ready"}))] == ["Manthrakodi saree"]


def test_replacing_a_photo_deletes_the_old_one(joel):
    old, new = upload(joel), upload(joel)
    item = made(joel.post(SHOPPING, json={"title": "Suit", "list": "Outfits", "photoFileId": old["id"]}))
    assert ok(joel.patch(f"{SHOPPING}/{item['id']}", json={"photoFileId": new["id"]}))["photo"]["id"] == new["id"]
    assert joel.get(old["url"]).status_code == 404
    assert joel.delete(f"{SHOPPING}/{item['id']}").status_code == 204
    assert joel.get(new["url"]).status_code == 404


def test_a_surprise_and_its_photo_are_hidden_until_the_day(joel, tara):
    photo = upload(joel)
    her = member_id(joel, "Tara Joel")
    tomorrow = (ist_today() + datetime.timedelta(days=1)).isoformat()
    item = made(joel.post(SHOPPING, json={"title": "Ring", "list": "Gifts", "photoFileId": photo["id"], "hiddenFrom": her, "hiddenUntil": tomorrow}))
    assert ok(tara.get(SHOPPING)) == []
    assert tara.get(photo["url"]).status_code == 404
    assert tara.patch(f"{SHOPPING}/{item['id']}", json={"stage": "ready"}).status_code == 404
    ok(joel.patch(f"{SHOPPING}/{item['id']}", json={"hiddenUntil": ist_today().isoformat()}))
    assert [x["title"] for x in ok(tara.get(SHOPPING))] == ["Ring"]
    assert tara.get(photo["url"]).status_code == 200


def test_a_shopping_item_takes_only_your_own_unattached_upload(joel, tara):
    theirs = upload(tara)
    assert joel.post(SHOPPING, json={"title": "x", "list": "Gifts", "photoFileId": theirs["id"]}).status_code == 400
    mine = upload(joel)
    made(joel.post(SHOPPING, json={"title": "a", "list": "Gifts", "photoFileId": mine["id"]}))
    assert joel.post(SHOPPING, json={"title": "b", "list": "Gifts", "receiptFileId": mine["id"]}).status_code == 409


# ── Who may do what ──────────────────────────────────────────────────────────

def test_coordinators_get_no_documents_shopping_or_their_files(joel, susan):
    f, g = upload(joel), upload(joel)
    document(joel, f["id"])
    made(joel.post(SHOPPING, json={"title": "Suit", "list": "Outfits", "photoFileId": g["id"]}))
    for path in (DOCUMENTS, SHOPPING):
        assert susan.get(path).status_code == 403
    assert susan.get(f["url"]).status_code == 404
    assert susan.get(g["url"]).status_code == 404


def test_another_wedding_reaches_none_of_it(joel, outsider):
    f, g = upload(joel), upload(joel)
    d = document(joel, f["id"])
    item = made(joel.post(SHOPPING, json={"title": "Suit", "list": "Outfits", "photoFileId": g["id"]}))
    assert ok(outsider.get(DOCUMENTS)) == [] and ok(outsider.get(SHOPPING)) == []
    for url in (f["url"], g["url"]):
        assert outsider.get(url).status_code == 404
    assert outsider.patch(f"{DOCUMENTS}/{d['id']}", json={"name": "x"}).status_code == 404
    assert outsider.patch(f"{SHOPPING}/{item['id']}", json={"title": "x"}).status_code == 404
    assert outsider.delete(f"{SHOPPING}/{item['id']}").status_code == 404


@pytest.fixture
def cousin(api, google, joel):
    return join(api, google, joel, "cousin@example.com", "Anu Cousin", "helper")


def test_helpers_get_no_documents_shopping_or_their_files(joel, cousin):
    f = upload(joel)
    document(joel, f["id"])
    assert cousin.get(DOCUMENTS).status_code == 403 and cousin.get(SHOPPING).status_code == 403
    assert cousin.get(f["url"]).status_code == 404


def test_only_partners_upload(susan, cousin):
    for browser in (susan, cousin):
        assert browser.post(FILES, files={"file": ("x.png", PNG, "image/png")}).status_code == 403


def test_a_document_is_shared_unless_said_otherwise(joel):
    f = upload(joel)
    d = made(joel.post(DOCUMENTS, json={"name": "Menu", "folder": "Other", "fileId": f["id"]}))
    assert d["visibility"] == "shared"


def test_only_who_added_an_item_makes_it_a_surprise(joel, tara):
    him, her = member_id(joel, "Joel Maruthodi"), member_id(joel, "Tara Joel")
    item = made(joel.post(SHOPPING, json={"title": "Suit", "list": "Outfits"}))
    assert tara.patch(f"{SHOPPING}/{item['id']}", json={"hiddenFrom": him}).status_code == 403
    assert joel.patch(f"{SHOPPING}/{item['id']}", json={"hiddenFrom": him}).status_code == 400
    assert joel.post(SHOPPING, json={"title": "x", "list": "Gifts", "hiddenFrom": him}).status_code == 400
    assert ok(joel.patch(f"{SHOPPING}/{item['id']}", json={"hiddenFrom": her}))["hiddenFrom"] == her
