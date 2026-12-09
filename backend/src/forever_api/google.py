"""Google sign-in: the consent URL, and turning a callback code into a
verified identity. Outbound calls go through Settings.fetch_json."""

import base64
import hashlib
import secrets
from dataclasses import dataclass
from urllib.parse import urlencode

from forever_api.config import FetchJson, GoogleConfig

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"


@dataclass(frozen=True)
class GoogleIdentity:
    sub: str
    email: str
    name: str
    avatar_url: str | None


class SignInFailed(Exception):
    pass


def new_pkce_verifier() -> str:
    return secrets.token_urlsafe(48)


def pkce_challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode()).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


def consent_url(google: GoogleConfig, state: str, verifier: str) -> str:
    query = urlencode({
        "client_id": google.client_id,
        "redirect_uri": google.redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "code_challenge": pkce_challenge(verifier),
        "code_challenge_method": "S256",
        "prompt": "select_account",
    })
    return f"{AUTH_URL}?{query}"


async def identify(google: GoogleConfig, fetch_json: FetchJson, code: str, verifier: str) -> GoogleIdentity:
    """Exchange the code and read the account. Raises SignInFailed unless
    Google vouches for the email."""
    status, token = await fetch_json(
        "POST",
        TOKEN_URL,
        {"Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json"},
        urlencode({
            "code": code,
            "client_id": google.client_id,
            "client_secret": google.client_secret,
            "redirect_uri": google.redirect_uri,
            "grant_type": "authorization_code",
            "code_verifier": verifier,
        }),
    )
    if status != 200 or not isinstance(token, dict) or not isinstance(token.get("access_token"), str):
        raise SignInFailed("Google refused the sign-in code")

    status, info = await fetch_json(
        "GET", USERINFO_URL, {"Authorization": f"Bearer {token['access_token']}", "Accept": "application/json"}, None
    )
    if status != 200 or not isinstance(info, dict):
        raise SignInFailed("Google didn't return the account")
    sub, email = info.get("sub"), info.get("email")
    if not isinstance(sub, str) or not sub or not isinstance(email, str) or not email:
        raise SignInFailed("Google didn't return the account")
    if info.get("email_verified") is not True:
        raise SignInFailed("This Google account's email isn't verified")
    name = info.get("name")
    picture = info.get("picture")
    return GoogleIdentity(
        sub=sub,
        email=email.lower(),
        name=name if isinstance(name, str) and name.strip() else email.split("@")[0],
        avatar_url=picture if isinstance(picture, str) else None,
    )
