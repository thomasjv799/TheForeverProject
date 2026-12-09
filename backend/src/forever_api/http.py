"""Outbound HTTP for a plain Python process (home server, local runs).

Workers can't open sockets from Python, so worker.py passes JS fetch instead;
both satisfy config.FetchJson.
"""

import asyncio
import json
import urllib.error
import urllib.request
from collections.abc import Mapping
from typing import Any


async def urllib_fetch_json(
    method: str, url: str, headers: Mapping[str, str], body: str | None
) -> tuple[int, Any]:
    def call() -> tuple[int, Any]:
        data = body.encode() if body is not None else None
        req = urllib.request.Request(url, data=data, method=method, headers=dict(headers))
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                return resp.status, json.loads(resp.read() or b"null")
        except urllib.error.HTTPError as e:
            try:
                return e.code, json.loads(e.read() or b"null")
            except ValueError:
                return e.code, None

    return await asyncio.to_thread(call)
