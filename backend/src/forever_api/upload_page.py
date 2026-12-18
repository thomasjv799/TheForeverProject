"""The page behind an upload link (#20, uploads.py): a plain form that sends
one file, once, within fifteen minutes. It needs no session: the link's
secret is the permission, and the file is stored as the member who made the
link through their MCP client.
"""

import html

from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse
from starlette.datastructures import UploadFile

from forever_api import db, files, ids, uploads
from forever_api.oauth_routes import page
from forever_api.problems import Problem

router = APIRouter()

ACCEPT = ",".join(files.ALLOWED_TYPES)


def _gone() -> HTMLResponse:
    return page("Link expired", "<h1>This link has expired</h1><p>Upload links work once, for 15 minutes. "
                 "Ask the app that gave it to you for a new one.</p>", 410)


@router.get("/upload/{secret}")
async def show(secret: str, request: Request):
    if not ids.could_be_token(secret):  # no query for a made-up link (#19)
        return _gone()
    async with db.connect(request.app.state.settings_for(request).database_url) as conn:
        link = await uploads.open_link(conn, secret)
    if link is None or link.caller.via is None:
        return _gone()
    client = html.escape(link.caller.via.client_name)
    purpose = f"<p><strong>{html.escape(link.label)}</strong></p>" if link.label else ""
    return page("Upload a file", (
        f"<h1>Upload a file</h1>{purpose}<p>For {client}. JPEG, PNG, HEIC, WebP or PDF, up to 15 MB.</p>"
        f'<form method="post" enctype="multipart/form-data"><input type="file" name="file" accept="{ACCEPT}" required>'
        '<div class="actions"><button value="allow">Upload</button></div></form>'
    ))


@router.post("/upload/{secret}")
async def receive(secret: str, request: Request):
    if not ids.could_be_token(secret):
        return _gone()
    settings = request.app.state.settings_for(request)
    if settings.files is None:
        return page("Can't upload", "<h1>Can't upload</h1><p>File storage isn't set up on this server.</p>", 503)
    form = await request.form(max_part_size=files.MAX_BYTES + 1)
    upload = form.get("file")
    if not isinstance(upload, UploadFile):
        return page("Pick a file", "<h1>Pick a file</h1><p>Go back and choose a file to upload.</p>", 400)
    data = await upload.read()
    async with db.connect(settings.database_url) as conn:
        try:
            done = await uploads.use_link(conn, settings.files, secret, upload.filename or "file", upload.content_type or "", data)
        except Problem as e:
            return page("Can't upload", f"<h1>Can't upload this file</h1><p>{html.escape(e.title)}. Go back and try another.</p>", e.status)
    if done is None:
        return _gone()
    name = html.escape(done.file["name"])
    if done.attach_error is not None:
        return page("Uploaded", f"<h1>Uploaded, not added</h1><p>{name} is stored, but couldn't be added to what it was for: "
                                f"{html.escape(done.attach_error)}. Add it in the app within 24 hours, or it is deleted.</p>")
    as_ = f" as {html.escape(done.label[0].lower() + done.label[1:])}" if done.label else ""
    return page("Uploaded", f"<h1>Uploaded</h1><p>{name} is stored{as_}. You can close this page and go back to the app.</p>")
