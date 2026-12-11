"""Generate a short-lived anon JWT used only by the disposable local stack."""

import base64
import hashlib
import hmac
import json
import os
import time


def segment(raw):
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


body = ".".join(
    segment(json.dumps(part).encode())
    for part in (
        {"alg": "HS256", "typ": "JWT"},
        {"role": "anon", "iss": "supabase", "exp": int(time.time()) + 600},
    )
)
signature = hmac.new(
    os.environ["TEST_JWT_SECRET"].encode(), body.encode(), hashlib.sha256
)
print(body + "." + segment(signature.digest()))
