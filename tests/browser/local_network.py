"""Restrict a Playwright context to the disposable test stack."""

import os
from urllib.parse import urlsplit


def chromium_options():
    binary = os.environ.get("BROWSER_EXECUTABLE")
    return {"executable_path": binary} if binary else {}


def isolate(context, ports):
    def handle(route):
        url = urlsplit(route.request.url)
        if url.scheme != "http" or url.hostname != "127.0.0.1" or url.port not in ports:
            route.abort()
        elif url.path.startswith("/api/"):
            route.fulfill(status=503, json={"error": "Источник недоступен"})
        else:
            route.continue_()

    context.route("**/*", handle)
