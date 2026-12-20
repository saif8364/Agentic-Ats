"""Run against a local test workspace on the running app."""

import os
import secrets
import subprocess

from store import connect, create_user, uid

ws = uid()
email = ws + "@example.test"
pw = secrets.token_urlsafe(24)
with connect() as db:
    create_user(db, email, pw, ws, "administrator")
try:
    subprocess.run(
        ["node", "smoke.mjs"],
        env={**os.environ, "TEST_USER": email, "TEST_SECRET": pw},
        check=True,
    )
finally:
    with connect() as db:
        db.execute("DELETE FROM ats_py.records WHERE ws=%s", (ws,))
        db.execute("DELETE FROM ats_py.accounts WHERE ws=%s", (ws,))
