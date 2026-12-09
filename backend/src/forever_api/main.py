"""Entry point for a plain ASGI server (the future home server, or local runs):

    DATABASE_URL=postgresql://... APP_VERSION=... uvicorn forever_api.main:app

Configuration comes only from the environment (see config.py).
"""

import os

from forever_api.app import create_app
from forever_api.config import from_environ

_settings = from_environ(os.environ)
app = create_app(lambda _request: _settings)
