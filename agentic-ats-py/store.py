"""Postgres records isolated from the JavaScript application."""

import hashlib
import os
import secrets
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

import psycopg
from dotenv import load_dotenv
from psycopg.types.json import Jsonb

load_dotenv(Path(__file__).with_name(".env"))
URL = os.environ["DATABASE_URL"]


def now():
    return datetime.now(timezone.utc).isoformat()


def uid():
    return str(uuid.uuid4())


def digest(data):
    return hashlib.sha256(data).hexdigest()


def password(value, salt):
    return hashlib.scrypt(value.encode(), salt=salt.encode(), n=16384, r=8, p=1).hex()


def connect():
    return psycopg.connect(URL, connect_timeout=5)


def setup():
    with connect() as db:
        db.execute("""CREATE SCHEMA IF NOT EXISTS ats_py;
  CREATE TABLE IF NOT EXISTS ats_py.accounts(email text primary key, ws uuid not null, id uuid unique not null, role text not null, salt text not null, hash text not null);
  CREATE TABLE IF NOT EXISTS ats_py.sessions(token text primary key, account uuid references ats_py.accounts(id) on delete cascade,csrf text not null,expires double precision);
  CREATE TABLE IF NOT EXISTS ats_py.records(ws uuid not null, kind text not null,id uuid not null,data jsonb not null,raw bytea,primary key(ws,kind,id));
  CREATE INDEX IF NOT EXISTS ats_py_ws_kind ON ats_py.records(ws,kind);""")
        email = os.environ["SEED_EMAIL"].lower()
        if not db.execute(
            "SELECT 1 FROM ats_py.accounts WHERE email=%s", (email,)
        ).fetchone():
            create_user(db, email, os.environ["SEED_PASSWORD"], uid(), "administrator")


def create_user(db, email, pw, ws, role):
    if role not in ("administrator", "reviewer", "recruiter") or len(pw) < 12:
        raise ValueError("Invalid role or short password")
    salt = secrets.token_hex(16)
    db.execute(
        "INSERT INTO ats_py.accounts VALUES (%s,%s,%s,%s,%s,%s)",
        (email.lower(), ws, uid(), role, salt, password(pw, salt)),
    )


class Store:
    def __init__(self, db, ws, actor):
        self.db, self.ws, self.actor = db, str(ws), str(actor) if actor else None

    def one(self, kind, id, raw=False):
        try:
            uuid.UUID(id)
        except (ValueError, TypeError, AttributeError):
            return None
        r = self.db.execute(
            "SELECT "
            + ("raw" if raw else "data")
            + " FROM ats_py.records WHERE ws=%s AND kind=%s AND id=%s",
            (self.ws, kind, id),
        ).fetchone()
        return r[0] if r else None

    def all(self, kind, brief=False):
        selector = (
            "data - 'document' - 'results' - 'history' - 'snapshot' - 'state'"
            if brief
            else "data"
        )
        return [
            r[0]
            for r in self.db.execute(
                "SELECT "
                + selector
                + " FROM ats_py.records WHERE ws=%s AND kind=%s ORDER BY data->>'created_at' DESC,id",
                (self.ws, kind),
            )
        ]

    def put(self, kind, obj, raw=None):
        obj.setdefault("id", uid())
        obj.setdefault("created_at", now())
        self.db.execute(
            """INSERT INTO ats_py.records AS t VALUES(%s,%s,%s,%s,%s)
  ON CONFLICT(ws,kind,id) DO UPDATE SET data=excluded.data,raw=coalesce(excluded.raw,t.raw)""",
            (self.ws, kind, obj["id"], Jsonb(obj), raw),
        )
        return obj

    def remove(self, kind, id):
        self.db.execute(
            "DELETE FROM ats_py.records WHERE ws=%s AND kind=%s AND id=%s",
            (self.ws, kind, id),
        )

    def audit(self, action, id=None):
        self.put("audit", dict(action=action, actor_id=self.actor, entity_id=id))


@contextmanager
def workspace(ws, actor=None, write=True):
    with connect() as db:
        if write:
            db.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", ("py:" + str(ws),))
        yield Store(db, ws, actor)


if __name__ == "__main__":
    import getpass

    setup()
    with connect() as db:
        ws = db.execute(
            "SELECT ws FROM ats_py.accounts WHERE email=%s",
            (os.environ["SEED_EMAIL"].lower(),),
        ).fetchone()[0]
        create_user(
            db,
            input("Email: "),
            getpass.getpass("Password (12+ characters): "),
            ws,
            input("Role (reviewer or recruiter): "),
        )
