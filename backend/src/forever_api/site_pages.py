"""The home page and privacy policy (#19). Google won't publish the OAuth
consent screen without both, and prod serves the API only, so the Worker
serves them. Static text: no session, no database query.
"""

from fastapi import APIRouter

from forever_api.oauth_routes import page

router = APIRouter()

CONTACT = "thomasjvarghese49@gmail.com"
UPDATED = "21 December 2026"

_HOME = (
    "<h1>The Forever Project</h1>"
    "<p>A private wedding-planning workspace for one couple. <strong>Our space</strong> holds what the two of you "
    "plan together: guests and RSVPs, events, vendors, budget, tasks, documents and the honeymoon. "
    "<strong>My space</strong> is private to each partner; the other sees only progress, never the details.</p>"
    "<p>It's invite-only. Signing in with Google shows you nothing until the couple invites you.</p>"
    '<p><a href="/privacy">Privacy policy</a> · <a href="mailto:' + CONTACT + '">Contact</a></p>'
)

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
    "<li>A record of changes (who changed what, and when), shown to the workspace.</li>"
    "<li>One sign-in cookie, which keeps you signed in for up to 30 days. No advertising or analytics cookies.</li>"
    "</ul>"
    "<p>What's in one partner's My space is never shown to the other; they see only progress.</p>"

    "<h2>Who handles it</h2>"
    "<ul>"
    "<li>Cloudflare runs the app and stores uploaded files and backups.</li>"
    "<li>Neon hosts the database, in Singapore.</li>"
    "<li>Google provides sign-in.</li>"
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


@router.get("/")
async def home():
    return page("The Forever Project", _HOME)


@router.get("/privacy")
async def privacy():
    return page("Privacy policy", _PRIVACY)
