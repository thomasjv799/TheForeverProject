"""The privacy policy (#19), which Google's OAuth consent screen links to.
Static text: no session, no database query. The home page is Variant A,
served as static assets beside the Worker (#29, ADR 0005), so its "Home" link
goes to the app.
"""

from fastapi import APIRouter

from forever_api.oauth_routes import page

router = APIRouter()

CONTACT = "thomasjvarghese49@gmail.com"
UPDATED = "23 December 2026"

_PRIVACY = (
    "<h1>Privacy policy</h1>"
    f"<p>Last updated {UPDATED}.</p>"
    "<p>The Forever Project is a private wedding-planning workspace run by Thomas J Varghese for one couple's wedding. "
    "This page says what it stores, why, and who else handles it.</p>"

    "<h2>Signing in with Google</h2>"
    "<p>When you sign in, Google shares your name, email address and profile picture with us. We use them to know "
    "who you are and to show your name to the people you plan with. We don't receive your Google password or "
    "access to your Gmail, Drive or contacts.</p>"

    "<h2>What we store</h2>"
    "<ul>"
    "<li>Your account: name, email, profile picture link, and your role in the workspace.</li>"
    "<li>What you and the people you plan with enter: guests and their contact details and RSVPs, events, vendors, "
    "budget, tasks, documents, uploaded files, and private notes in My space.</li>"
    "<li>If you use email alerts: how many days ahead you want them, and which ones we sent, so none is sent twice. If a partner adds other people to their alerts: the name and email address they gave for each, and whether that person confirmed or unsubscribed.</li>"
    "<li>A record of changes (who changed what, and when), shown to the workspace.</li>"
    "<li>If a partner links Slack for the daily check-in: their Slack account and workspace ids, and the hour they chose. "
    "Their messages to the bot aren't stored here, only what they log from them.</li>"
    "<li>One sign-in cookie, which keeps you signed in for up to 30 days. No advertising or analytics cookies.</li>"
    "</ul>"
    "<p>In My space each partner decides, item by item, whether the other partner can see a goal, habit or grooming item. "
    "Private items show the other partner only as progress, a journal is never shown to anyone but its writer, and nobody but the couple sees any of My space.</p>"

    "<h2>Who handles it</h2>"
    "<ul>"
    "<li>Cloudflare runs the app and stores uploaded files and backups.</li>"
    "<li>Neon hosts the database, in Singapore.</li>"
    "<li>Google provides sign-in.</li>"
    "<li>Slack, only for a partner who links their account: it carries the check-in's direct messages and keeps them as it "
    "keeps any other, under its own policy.</li>"
    "<li>OpenRouter, only for a partner who links Slack: it passes what they write to the bot to a language model, which turns it "
    "into a log. It gets the message, the names of their challenge rules, that day's water and the water target, and nothing "
    "else. We ask it to use only model providers that don't collect the data. Unlinking Slack stops this.</li>"
    "<li>Resend delivers email alerts, only if you turn them on. It receives your email address and what each alert "
    "says: the names, dates and amounts of the tasks, payments, events and shopping coming up. Nothing from My space "
    "is ever in one, and you can turn them off at any time in Members &amp; settings.</li>"
    "<li>Other people a partner adds to their alerts get the same dates, except shopping kept as a surprise. We email them to ask, "
    "at most three times and saying only who added them, and send no alerts unless they confirm. We keep a scrambled form of an address that hasn't confirmed, to hold to that limit. Resend receives their name and address for this. Every alert "
    "to them has an unsubscribe link that works without an account. To be taken off entirely, ask that partner, or write to us.</li>"
    "</ul>"
    "<p>We don't sell your data, show ads, or share it with anyone else. Apps you connect yourself (for example "
    "an AI assistant, or a calendar subscribed to your private feed link) see what you allow them to.</p>"

    "<h2>How long we keep it</h2>"
    "<p>Data stays until it's deleted in the app or the workspace is closed. Nightly backups are kept for 30 days. "
    "Error logs record the page and error, never your cookies or what you typed, and Cloudflare deletes them "
    "after a few days.</p>"

    "<h2>Your choices</h2>"
    "<p>You can edit or delete what you added in the app. To have your account and data removed, or to ask "
    f'anything about this policy, email <a href="mailto:{CONTACT}">{CONTACT}</a>.</p>'
    '<p><a href="/">Home</a></p>'
)


@router.get("/privacy")
async def privacy():
    return page("Privacy policy", _PRIVACY)
