"""The pages behind the links in alert emails (#64): confirm an address, and
unsubscribe it. Neither needs a session: the link's token is the permission.

Mail scanners open links by themselves, so opening one only shows a button;
pressing it is what counts. Unsubscribing also takes the POST a mail app sends
by itself for its own Unsubscribe button (RFC 8058).

They live under /api, which reaches the Worker already (wrangler.jsonc).
"""

import html

from fastapi import APIRouter, Request

from forever_api import alert_recipients, db, ids
from forever_api.oauth_routes import page
from forever_api.ratelimit import ALERT_PAGES

router = APIRouter()


def _button(label: str) -> str:
    return f'<form method="post"><div class="actions"><button value="allow">{label}</button></div></form>'


def _address(email: str) -> str:
    return f'<strong style="overflow-wrap:anywhere">{html.escape(email)}</strong>'


def _gone():
    """The same for a link that is made up, too old or used."""
    return page("Link expired", "<h1>This link doesn't work any more</h1><p>It works once, for 7 days, and only the newest one does. "
                "If you've confirmed already, there's nothing more to do. If not, ask the person who added you to send another.</p>", 410)


def _stopped():
    """The same for a link that is made up or used, and once it has worked. Always
    200: a mail app that asks twice shouldn't be told it failed."""
    return page("Unsubscribed", "<h1>You're unsubscribed</h1><p>This link isn't sending you anything now. If alerts still come, "
                "use the unsubscribe link in the newest one.</p>")


@router.get(ALERT_PAGES + "confirm/{token}")
async def show_confirm(token: str, request: Request):
    if not ids.could_be_token(token):  # no query for a made-up link (#19)
        return _gone()
    async with db.connect(request.app.state.settings_for(request).database_url) as conn:
        found = await alert_recipients.asked(conn, token)
    if found is None:
        return _gone()
    whose, email = found
    return page("Get these emails?", f"<h1>Get {html.escape(whose)}'s email alerts?</h1><p>At most one email a day to {_address(email)}, at around "
                f"8 AM in India, when a date in their wedding plan is coming up. Every one has a link to stop them.</p>{_button('Yes, send them to me')}"
                "<p style=\"margin-top:20px\">If you don't want them, just close this page.</p>")


@router.post(ALERT_PAGES + "confirm/{token}")
async def confirm(token: str, request: Request):
    if not ids.could_be_token(token):
        return _gone()
    async with db.connect(request.app.state.settings_for(request).database_url) as conn:
        found = await alert_recipients.confirm(conn, token)
    if found is None:
        return _gone()
    whose, email = found
    return page("Confirmed", f"<h1>That's confirmed</h1><p>{html.escape(whose)}'s alerts now come to {_address(email)} when a date is coming up. "
                "Every one has a link to stop them.</p>")


@router.get(ALERT_PAGES + "unsubscribe/{token}")
async def show_unsubscribe(token: str, request: Request):
    if not ids.could_be_token(token):
        return _stopped()
    async with db.connect(request.app.state.settings_for(request).database_url) as conn:
        found = await alert_recipients.subscribed(conn, token)
    if found is None:
        return _stopped()
    whose, email = found
    return page("Unsubscribe", f"<h1>Stop these emails?</h1><p>{html.escape(whose)}'s alerts will no longer come to {_address(email)}.</p>{_button('Unsubscribe')}")


@router.post(ALERT_PAGES + "unsubscribe/{token}")
async def unsubscribe(token: str, request: Request):
    if ids.could_be_token(token):
        async with db.connect(request.app.state.settings_for(request).database_url) as conn:
            await alert_recipients.unsubscribe(conn, token)
    return _stopped()
