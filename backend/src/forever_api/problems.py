"""RFC 9457 problem responses, as docs/openapi.yaml requires for errors."""

from collections.abc import Mapping

from fastapi.responses import JSONResponse


def problem(
    status: int, type_: str, title: str, headers: Mapping[str, str] | None = None, **extra: object
) -> JSONResponse:
    body = {"type": type_, "title": title, "status": status, **extra}
    return JSONResponse(
        body, status_code=status, headers=headers, media_type="application/problem+json"
    )


class Problem(Exception):
    """Raise anywhere in a request to answer with a problem response."""

    def __init__(self, status: int, type_: str, title: str, **extra: object) -> None:
        super().__init__(title)
        self.status = status
        self.type = type_
        self.title = title
        self.extra = extra  # problem-specific members, e.g. CapacityProblem's

    def response(self) -> JSONResponse:
        return problem(self.status, self.type, self.title, None, **self.extra)


def unauthenticated() -> Problem:
    return Problem(401, "/problems/unauthenticated", "Sign in to continue")


def invite_only() -> Problem:
    """Signed in, but in no workspace: not invited, and not allowed to create one (#31)."""
    return Problem(403, "/problems/invite-only", "This is invite-only. Ask your partner to invite you.")


def forbidden() -> Problem:
    return Problem(403, "/problems/forbidden", "Your role can't do this")


def not_found() -> Problem:
    return Problem(404, "/problems/not-found", "No such item")
