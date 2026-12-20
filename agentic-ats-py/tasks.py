import json
import time
from datetime import datetime, timezone

import httpx

from engine import ingest
from store import connect, digest, workspace
from workflow import Removed, execute


def plan(st, jobs, runs, candidates):
    def owned(kind, ids):
        rows = [st.one(kind, k) for k in sorted(set(ids))]
        if not all(rows):
            raise LookupError
        return rows

    j = owned("job", jobs)
    c = owned("resume", candidates)
    owned("run", runs)
    linked = [
        r
        for r in st.all("run", True)
        if r["id"] in runs
        or r["job_id"] in jobs
        or set(r["resume_ids"]).intersection(candidates)
    ]
    ids = [r["id"] for r in linked]
    approvals = [a for a in st.all("approval") if a["run_id"] in ids]
    state = [
        str(st.ws),
        str(st.actor),
        [(x["id"], x["version"]) for x in j],
        sorted(candidates),
        ids,
        [(x["id"], x["status"]) for x in approvals],
    ]
    return dict(
        jobs=len(j),
        runs=len(ids),
        resumes=len(c),
        pending=sum(a["status"] == "pending" for a in approvals),
        unscoped=0,
        token=digest(json.dumps(state).encode()),
    ), ids


def clean(st, jobs, runs, candidates):
    for a in st.all("approval"):
        if a["run_id"] in runs and a["status"] == "pending":
            st.audit("approval.withdrawn", a["id"])
            st.remove("approval", a["id"])
            continue
        if a["run_id"] in runs:
            a.update(deleted_run_id=a["run_id"], run_id=None)
        if a["candidate_id"] in candidates:
            a.update(original_name=None, reason="Erased", review_reason="Erased")
        st.put("approval", a)
    for kind, ids in [("run", runs), ("job", jobs), ("resume", candidates)]:
        for id in ids:
            st.remove(kind, id)
            st.audit(kind + ".deleted", id)
            if kind == "resume":
                st.put("erasure", dict(entity_id=id, status="done", attempts=1))
            if kind == "run":
                st.put("purge", dict(entity_id=id, status="queued"))


def expire(st, days):
    ids = [
        r["id"]
        for r in st.all("resume", True)
        if (datetime.now(timezone.utc) - datetime.fromisoformat(r["created_at"])).days
        >= days
    ]
    if ids:
        _, runs = plan(st, [], [], ids)
        clean(st, [], runs, ids)
        st.audit("retention.applied")


def work(ws, kind, id):
    with workspace(ws) as st:
        obj = st.one(kind, id)
        if not obj or obj["status"] not in ("queued", "running"):
            return
        obj.update(status="running", attempts=obj.get("attempts", 0) + 1)
        st.put(kind, obj)
        if kind == "resume":
            raw = st.one(kind, id, True)
        if kind == "run":
            rows = [st.one("resume", x) for x in obj["resume_ids"]]
    try:
        if kind == "run":
            execute(ws, obj, rows)
            return
        if kind == "purge":
            url = (
                "http://127.0.0.1:8000/api/v2/tenants/default_tenant/databases/default_database/collections/py-"
                + obj["entity_id"]
            )
            resp = httpx.delete(url, timeout=5, trust_env=False)
            if resp.status_code != 404:
                resp.raise_for_status()
            with workspace(ws) as st:
                st.remove(kind, id)
            return
        obj.update(document=ingest(raw, obj["format"]), status="ready")
    except Removed:
        return
    except Exception as e:
        with workspace(ws) as st:
            obj = st.one(kind, id)
            if not obj:
                return
            retry = obj["attempts"] < 3 and isinstance(e, httpx.HTTPError)
            obj.update(
                status="queued" if retry or kind == "purge" else "failed",
                error_code="Check Chroma and retry"
                if isinstance(e, httpx.HTTPError)
                else "Processing failed. Check the file and cached models.",
                next_try=time.time() + min(120, 3 * obj["attempts"]),
            )
            st.audit(kind + ".retry" if retry else kind + ".failed", id)
            st.put(kind, obj)
        return
    with workspace(ws) as st:
        if st.one(kind, id):
            obj.pop("error_code", None)
            st.put(kind, obj)
            st.audit(kind + ".ready", id)


def worker(stop):
    last = 0
    while not stop.is_set():
        try:
            with connect() as db:
                if not db.execute("SELECT pg_try_advisory_lock(76814533)").fetchone()[
                    0
                ]:
                    stop.wait(1)
                    continue
                if time.time() - last > 3600:
                    for ws, days in db.execute(
                        "SELECT ws,(data->>'days')::int FROM ats_py.records WHERE kind='policy'"
                    ):
                        with workspace(ws) as st:
                            expire(st, days)
                    db.execute(
                        "DELETE FROM ats_py.sessions WHERE expires<%s", (time.time(),)
                    )
                    last = time.time()
                item = db.execute(
                    """SELECT ws,kind,id FROM ats_py.records WHERE kind IN ('run','resume','purge')
     AND data->>'status' IN ('queued','running') AND coalesce((data->>'next_try')::float,0)<=%s
     ORDER BY data->>'created_at' LIMIT 1""",
                    (time.time(),),
                ).fetchone()
                if item:
                    work(str(item[0]), item[1], str(item[2]))
            if not item:
                stop.wait(1)
        except Exception:
            print("Worker temporarily unavailable. Retrying.", flush=True)
            stop.wait(4)
