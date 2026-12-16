"""Structured log lines (#19). One JSON object per line, so Workers Logs (and
`wrangler tail`) can filter on its fields. Never log bodies, cookies or
headers beyond the ones named here: they carry sessions and private notes.
"""

import json
import logging
import traceback

from fastapi import Request

logger = logging.getLogger("forever_api")


def event(name: str, level: int = logging.INFO, **fields: object) -> None:
    logger.log(level, json.dumps({"event": name, **fields}, default=str))


def failure(name: str, exc: BaseException, **fields: object) -> None:
    """Something failed: its error and traceback, at ERROR."""
    event(name, logging.ERROR, **fields, error=f"{type(exc).__name__}: {exc}",
          traceback="".join(traceback.format_exception(exc)))


def unhandled_error(request: Request, exc: BaseException) -> None:
    """An error no route expected: where it happened and its traceback."""
    failure("unhandled_error", exc, method=request.method, path=request.url.path, ray=request.headers.get("cf-ray"))
