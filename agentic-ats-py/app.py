"""Local FastAPI entry point. One application process includes a durable worker."""

import io
import json
import os
import secrets
import threading
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from typing import Annotated, Literal
from urllib.parse import quote

from docx import Document
from fastapi import (
    APIRouter,
    Depends,
    FastAPI,
    HTTPException,
    Request,
    Response,
    UploadFile,
)
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.security import APIKeyCookie
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from engine import ATTACK, ROOT, RULE, SENSITIVE, extract, registry
from store import connect, digest, now, password, setup, uid, workspace
from tasks import clean, plan, worker

COOKIE = "meridian_python"
PORT = int(os.getenv("PY_PORT", "8100"))


@asynccontextmanager
async def lifespan(app):
    setup()
    stop = threading.Event()
    thread = threading.Thread(target=worker, args=(stop,), daemon=True)
    thread.start()
    yield
    stop.set()
    thread.join(5)


app = FastAPI(title="Meridian ATS · Python", version="1.0", lifespan=lifespan)
api = APIRouter(prefix="/api/v1")
limits = defaultdict(deque)


def error(code, msg):
    return JSONResponse({"error": {"message": msg}}, status_code=code)


@app.exception_handler(HTTPException)
async def fail(req, exc):
    return error(exc.status_code, exc.detail)


@app.exception_handler(RequestValidationError)
async def invalid(req, exc):
    return error(422, "Check the submitted fields and try again.")


@app.middleware("http")
async def guard(req: Request, call_next):
    if req.url.path.startswith("/api/"):
        if req.method not in ("GET", "HEAD") and req.headers.get("origin") not in {
            f"http://localhost:{PORT}",
            f"http://127.0.0.1:{PORT}",
        }:
            return error(403, f"Open http://127.0.0.1:{PORT} and sign in.")
        if int(req.headers.get("content-length", "0")) > 60000000:
            return error(413, "Upload up to 60 MB per batch.")
        login = req.url.path.endswith("/auth/login")
        bucket = limits[(req.client.host, login)]
        while bucket and bucket[0] < time.monotonic() - 60:
            bucket.popleft()
        if len(bucket) >= (12 if login else 400):
            return error(429, "Please wait one minute.")
        bucket.append(time.monotonic())
    res = await call_next(req)
    res.headers["Cache-Control"] = "no-store"
    res.headers["X-Content-Type-Options"] = "nosniff"
    res.headers["X-Frame-Options"] = "DENY"
    if req.url.path not in ("/docs", "/redoc"):
        res.headers["Content-Security-Policy"] = (
            "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
        )
    return res


def need(ok, message="Item unavailable", status=404):
    if not ok:
        raise HTTPException(status, message)
    return ok


def key(s):
    return digest(s.encode())


cookie = APIKeyCookie(name=COOKIE, auto_error=False)


def current(req: Request, token: str = Depends(cookie)):
    with connect() as db:
        r = db.execute(
            "SELECT a.ws,a.id,a.role,a.email,s.csrf FROM ats_py.sessions s JOIN ats_py.accounts a ON a.id=s.account WHERE token=%s AND expires>%s",
            (key(token or ""), time.time()),
        ).fetchone()
    need(r, "Sign in to continue.", 401)
    if req.method != "GET":
        need(
            secrets.compare_digest(
                req.headers.get("x-csrf-token", "").encode(), r[4].encode()
            ),
            "Refresh and sign in again.",
            403,
        )
    return dict(ws=str(r[0]), id=str(r[1]), role=r[2], email=r[3], csrf=r[4])


def session(req: Request, user=Depends(current)):
    with workspace(user["ws"], user["id"], req.method != "GET") as st:
        st.user = user
        yield st


DB = Annotated[object, Depends(session)]


def role(st, *allowed):
    need(st.user["role"] in allowed, "Insufficient permissions.", 403)


def write(st):
    role(st, "administrator", "recruiter")


def view(user):
    return dict(
        user={k: user[k] for k in ("id", "email", "role")}, csrfToken=user["csrf"]
    )


class Form(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Login(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=256)


@api.post("/auth/login")
def login(info: Login, response: Response):
    with connect() as db:
        email = info.email.strip().lower()
        r = db.execute(
            "SELECT id,ws,role,salt,hash FROM ats_py.accounts WHERE email=%s", (email,)
        ).fetchone()
        value = password(info.password, r[3] if r else "unknown")
        need(
            r and secrets.compare_digest(value, r[4]),
            "Incorrect email or password.",
            401,
        )
        token, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
        db.execute(
            "INSERT INTO ats_py.sessions VALUES (%s,%s,%s,%s)",
            (key(token), r[0], csrf, time.time() + 28800),
        )
        with workspace(r[1], r[0]) as st:
            st.audit("auth.login")
    response.set_cookie(COOKIE, token, max_age=28800, httponly=True, samesite="strict")
    return view(dict(id=str(r[0]), role=r[2], email=email, csrf=csrf))


@api.get("/auth/me")
def me(user=Depends(current)):
    return view(user)


@api.post("/auth/logout")
def logout(req: Request, response: Response, st: DB):
    st.db.execute(
        "DELETE FROM ats_py.sessions WHERE token=%s", (key(req.cookies[COOKIE]),)
    )
    response.delete_cookie(COOKIE)
    st.audit("auth.logout")
    return {"ok": True}


def brief(obj):
    return {
        k: v
        for k, v in obj.items()
        if k
        not in (
            "history",
            "results",
            "state",
            "document",
            "snapshot",
            "hash",
            "resume_ids",
        )
    }


def listing(st, kind, limit, offset):
    return dict(items=[brief(r) for r in st.all(kind, True)[offset : offset + limit]])


@api.get("/dashboard")
def dashboard(st: DB):
    return dict(
        jobs=sum(not j["archived"] for j in st.all("job")),
        candidates=len(st.all("resume", True)),
        runs=len(st.all("run", True)),
        approvals=sum(a["status"] == "pending" for a in st.all("approval")),
    )


Term = Annotated[str, Field(min_length=1, max_length=200)]


class Requirements(Form):
    required: list[Term] = []
    preferred: list[Term] = []
    qualifications: list[Term] = []
    certifications: list[Term] = []
    responsibilities: list[Term] = []
    experience: float = Field(default=0, ge=0, le=60)
    ambiguous: list[str] = []


class Job(Form):
    title: Term
    description: str = Field(min_length=20, max_length=20000)
    requirements: Requirements = Requirements()
    weights: dict[str, int] = {
        "required": 35,
        "experience": 25,
        "preferred": 15,
        "semantic": 15,
        "qualifications": 10,
    }
    reviewed: bool = False
    version: int | None = None


class Version(Form):
    version: int


class Draft(Form):
    description: str = Field(min_length=20, max_length=20000)


@api.post("/criteria/draft")
def criteria(data: Draft, st: DB):
    write(st)
    return extract(data.description)


def save(st, body, old=None):
    write(st)
    w = body.weights
    need(
        set(w) == set(Job.model_fields["weights"].default)
        and sum(w.values()) == 100
        and min(w.values()) >= 0,
        "Weights must total 100%.",
        422,
    )
    r = body.requirements
    need(
        all(len(v) <= 50 for v in r.model_dump().values() if isinstance(v, list)),
        "Too many criteria.",
        422,
    )
    need(
        w["semantic"]
        or w["experience"] * r.experience
        or w["required"] * len(r.required)
        or w["preferred"] * len(r.preferred)
        or w["qualifications"] * len(r.qualifications + r.certifications),
        "Assign weight to at least one active criterion.",
        422,
    )
    if body.reviewed:
        text = (
            body.title
            + " "
            + body.description
            + " "
            + " ".join(
                r.required
                + r.preferred
                + r.qualifications
                + r.certifications
                + r.responsibilities
            )
        )
        need(
            not SENSITIVE.search(text) and not ATTACK.search(text),
            "Review sensitive criteria or embedded instructions.",
            422,
        )
    j = old or dict(archived=False, version=0)
    if old:
        need(body.version == j["version"], "Job changed. Refresh.", 409)
    j.update(body.model_dump(exclude={"version"}))
    j["version"] += 1
    st.put("job", j)
    st.audit("job.saved", j["id"])
    return j


@api.get("/jobs")
def jobs(st: DB, limit: int = 100, offset: int = 0):
    return listing(st, "job", limit, offset)


@api.post("/jobs", status_code=201)
def create_job(j: Job, st: DB):
    return save(st, j)


@api.get("/jobs/{id}")
def job(id: str, st: DB):
    return need(st.one("job", id))


@api.patch("/jobs/{id}")
def update_job(id: str, j: Job, st: DB):
    return save(st, j, job(id, st))


@api.delete("/jobs/{id}")
def archive(id: str, st: DB):
    write(st)
    j = job(id, st)
    j.update(archived=True, version=j["version"] + 1)
    st.audit("job.archived", id)
    return st.put("job", j)


@api.post("/jobs/{id}/extract")
def draft(id: str, body: Version, st: DB):
    write(st)
    j = job(id, st)
    need(j["version"] == body.version, "Refresh the job.", 409)
    j.update(
        reviewed=False,
        version=j["version"] + 1,
        requirements=extract(j["description"]),
        extraction_status="completed",
        extraction_model=RULE,
    )
    st.audit("job.extracted", id)
    return st.put("job", j)


@api.post("/resumes/upload", status_code=202)
def upload(resumes: list[UploadFile], st: DB):
    write(st)
    need(0 < len(resumes) <= 10, "Select 1 to 10 files.", 422)
    known = {r["hash"]: r for r in st.all("resume", True)}
    items = []
    for f in resumes:
        name = (f.filename or "").replace("\\", "/").split("/")[-1][:255]
        fmt = name.split(".")[-1].lower()
        raw = f.file.read(10000001)
        if len(raw) > 10000000 or not (
            (fmt == "pdf" and raw.startswith(b"%PDF-"))
            or (fmt == "docx" and raw.startswith(b"PK"))
        ):
            items.append(dict(status="failed"))
            continue
        h = digest(raw)
        if h in known:
            items.append(dict(id=known[h]["id"], status="duplicate"))
            continue
        id = uid()
        r = dict(
            id=id,
            candidate_id=id,
            format=fmt,
            original_name=name,
            status="queued",
            hash=h,
        )
        known[h] = st.put("resume", r, raw)
        st.audit("resume.uploaded", id)
        items.append(brief(r))
    return dict(items=items)


@api.get("/resumes")
def resumes(st: DB, limit: int = 100, offset: int = 0):
    return listing(st, "resume", limit, offset)


@api.get("/resumes/{id}")
def resume(id: str, st: DB):
    r = need(st.one("resume", id))
    d = r.get("document", {})
    return dict(**brief(r), document={k: v for k, v in d.items() if k != "vector"})


def download(raw, name):
    return Response(
        raw,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": "attachment; filename*=UTF-8''"
            + quote(name, safe="")
        },
    )


@api.get("/resumes/{id}/file")
def original(id: str, st: DB):
    r = need(st.one("resume", id))
    st.audit("resume.downloaded", id)
    return download(st.one("resume", id, True), r["original_name"])


class Selection(Version):
    resume_ids: list[str] = Field(min_length=1, max_length=500)


@api.post("/jobs/{id}/runs", status_code=202)
def rank(id: str, data: Selection, st: DB):
    write(st)
    j = job(id, st)
    need(
        j["reviewed"] and not j["archived"] and j["version"] == data.version,
        "Review this job and refresh.",
        409,
    )
    ids = list(dict.fromkeys(data.resume_ids))
    need(
        all((st.one("resume", i) or {}).get("status") == "ready" for i in ids),
        "Select processed resumes.",
        409,
    )
    run = st.put(
        "run",
        dict(
            status="queued",
            stage="planner",
            attempts=0,
            job_id=id,
            job_title=j["title"],
            resume_ids=ids,
            snapshot=j,
            history=[],
            state={},
            done=[],
            results=[],
        ),
    )
    st.audit("ranking.queued", run["id"])
    return brief(run)


def retry(st, kind, id):
    write(st)
    r = need(st.one(kind, id))
    need(
        r["status"] == "failed" and r["attempts"] < 3,
        "Retry limit reached or processing is active.",
        409,
    )
    r.update(status="queued", next_try=0, error_code=None)
    st.audit(kind + ".retried", id)
    return brief(st.put(kind, r))


@api.post("/resumes/{id}/retry", status_code=202)
def retry_resume(id: str, st: DB):
    return retry(st, "resume", id)


@api.post("/runs/{id}/retry", status_code=202)
def retry_run(id: str, st: DB):
    return retry(st, "run", id)


@api.get("/runs")
def runs(st: DB, limit: int = 100, offset: int = 0):
    return listing(st, "run", limit, offset)


@api.get("/runs/{id}")
def run(id: str, st: DB):
    return brief(need(st.one("run", id)))


@api.get("/runs/{id}/traces")
def traces(id: str, st: DB):
    return dict(items=need(st.one("run", id))["history"])


@api.get("/runs/{id}/rankings")
def rankings(id: str, st: DB):
    return dict(items=need(st.one("run", id))["results"])


def ranked(st, id, candidate):
    return need(
        next((r for r in rankings(id, st)["items"] if r["id"] == candidate), None)
    )


@api.get("/runs/{id}/rankings/{candidate}/report")
def report(id: str, candidate: str, st: DB):
    r = ranked(st, id, candidate)
    doc = Document()
    doc.add_heading(run(id, st)["job_title"], 0)
    doc.add_paragraph(f"{r['filename']} · Rank {r['rank']} · {r['score']} / 100")
    doc.add_paragraph(r["uncertainty"])
    for k, v in r["scores"].items():
        doc.add_paragraph(
            f"{k.title()}   {v * 100:.1f}/100   Weight {r['weights'][k]}%"
        )
    doc.add_heading("Evidence to verify", 1)
    for e in r["evidence"]:
        pos = (
            "Page " + str(e["page"])
            if e.get("page")
            else "Paragraph " + str(e["paragraph"])
        )
        doc.add_paragraph(f"{e['criterion']} · {pos} · {e['section']} · {e['text']}")
    doc.add_paragraph(
        "Missing evidence for "
        + (", ".join(r["missing_must_have"]) or "no mandatory criteria")
    )
    doc.add_paragraph(
        "Models used · "
        + ", ".join(k + " " + v for k, v in r["model_versions"].items())
    )
    data = io.BytesIO()
    doc.save(data)
    st.audit("report.downloaded", candidate)
    return download(data.getvalue(), r["filename"] + "-match.docx")


class Reason(Form):
    reason: str = Field(min_length=5, max_length=2000)


class Proposal(Reason):
    run_id: str
    candidate_id: str
    action: Literal["shortlist", "reject", "offer"]


@api.get("/approvals")
def approvals(st: DB, limit: int = 100, offset: int = 0):
    return listing(st, "approval", limit, offset)


@api.post("/approvals", status_code=201)
def propose(data: Proposal, st: DB):
    write(st)
    r = ranked(st, data.run_id, data.candidate_id)
    a = st.put(
        "approval",
        dict(
            **data.model_dump(),
            status="pending",
            original_name=r["filename"],
            proposed_by=st.actor,
        ),
    )
    st.audit("approval.proposed", a["id"])
    return a


@api.post("/approvals/{id}/{decision}")
def review(id: str, decision: Literal["approve", "decline"], data: Reason, st: DB):
    role(st, "administrator", "reviewer")
    a = need(st.one("approval", id))
    need(a["status"] == "pending", "Already reviewed.", 409)
    ranked(st, a["run_id"], a["candidate_id"])
    a.update(
        status=decision + "d",
        reviewed_by=st.actor,
        review_reason=data.reason,
        reviewed_at=now(),
    )
    st.audit("approval." + a["status"], id)
    return st.put("approval", a)


@api.get("/audit-logs")
def logs(st: DB, limit: int = 100, offset: int = 0):
    role(st, "administrator", "reviewer")
    return listing(st, "audit", limit, offset)


@api.get("/privacy/tasks")
def tasks(st: DB):
    role(st, "administrator", "reviewer")
    res = listing(st, "erasure", 100, 0)
    res["days"] = (st.one("policy", st.ws) or {}).get("days")
    res["can_edit"] = st.user["role"] == "administrator"
    res["pending"] = len(st.all("purge"))
    return res


class Policy(Form):
    days: int = Field(ge=1, le=3650)


@api.put("/privacy/retention")
def retention(data: Policy, st: DB):
    role(st, "administrator")
    st.audit("retention.updated")
    return st.put("policy", dict(id=st.ws, days=data.days))


class Cleanup(Form):
    jobs: list[str] = Field(default=[], max_length=1000)
    candidates: list[str] = Field(default=[], max_length=1000)
    runs: list[str] = Field(default=[], max_length=1000)


class Confirm(Cleanup):
    token: str


def preview(st, data):
    write(st)
    need(data.jobs or data.runs or data.candidates, "Select items.", 422)
    try:
        return plan(st, data.jobs, data.runs, data.candidates)
    except LookupError:
        raise HTTPException(404, "Refresh the selection.")


@api.post("/cleanup/preview")
def inspect(data: Cleanup, st: DB):
    return preview(st, data)[0]


@api.post("/cleanup")
def delete(data: Confirm, st: DB):
    counts, ids = preview(st, data)
    need(counts["token"] == data.token, "The selection changed. Check again.", 409)
    clean(st, data.jobs, ids, data.candidates)
    return counts


@api.get("/models")
def models(st: DB):
    cards = registry()
    results = ROOT / "benchmark/results.json"
    measured = (
        json.loads(results.read_text(encoding="utf8"))["performance"]["latency"]
        if results.exists()
        else {}
    )
    for c in cards:
        c["measurement"] = "process"
        if c["p95_latency_ms"] is None and c["id"] in measured:
            c.update(
                measurement="synthetic benchmark",
                p95_latency_ms=measured[c["id"]]["p95_ms"],
                measured_latency_ms=round(measured[c["id"]]["p95_ms"], 2),
            )
    return dict(models=cards, items=cards)


@api.get("/evaluations/latest")
def results(st: DB):
    f = ROOT / "benchmark/results.json"
    need(f.exists(), "Run evaluate.py to create benchmark results.")
    return json.loads(f.read_text(encoding="utf8"))


@app.get("/api/health")
def health():
    with connect() as db:
        db.execute("SELECT 1")
    return dict(status="ok")


app.include_router(api)
app.mount("/", StaticFiles(directory=ROOT / "static", html=True))
if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=PORT, access_log=False)
