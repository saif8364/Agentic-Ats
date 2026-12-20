from time import perf_counter
from typing import TypedDict

from langgraph.graph import END, START, StateGraph

from engine import ATTACK, SENSITIVE, extract, registry, rerank, retrieve
from store import now, workspace


class State(TypedDict, total=False):
    ids: list
    draft: dict
    retrieval: dict
    results: list
    flags: list
    plan: list


def planner(s, job, rows, collection):
    return {"plan": list(TOOLS), "ids": [r["id"] for r in rows]}


def extractor(s, job, rows, collection):
    return {"draft": extract(job["description"])}


def compliance(s, job, rows, collection):
    if SENSITIVE.search(job["description"]) or ATTACK.search(job["description"]):
        raise ValueError("unsafe job")
    return {"flags": [r["id"] for r in rows if r["document"]["flags"]]}


def retriever(s, job, rows, collection):
    return {"retrieval": retrieve(job, rows, collection)}


def ranker(s, job, rows, collection):
    return {"results": rerank(job, rows, s["retrieval"]["hybrid"])}


def critic(s, job, rows, collection):
    originals = {r["id"]: r["document"]["sections"] for r in rows}
    versions = {m["id"]: m["version"] for m in registry()}
    for item in s["results"]:
        for ev in item["evidence"]:
            if not any(
                all(ev.get(k) == p.get(k) for k in ("text", "page", "paragraph", "box"))
                and not p["excluded"]
                for p in originals[item["id"]]
            ):
                raise ValueError("invalid span")
        for term in job["requirements"]["required"]:
            if term not in item["missing_must_have"] and not any(
                e["criterion"] == term for e in item["evidence"]
            ):
                raise ValueError("unsupported requirement")
        item["model_versions"] = {k: versions[k] for k in item["model_ids"]}
    return {"results": s["results"]}


TOOLS = {
    "planner": ("plan", planner),
    "extractor": ("criteria", extractor),
    "compliance": ("privacy-screen", compliance),
    "retriever": ("bm25+dense+rrf", retriever),
    "ranker": ("cross-encoder+rubric", ranker),
    "critic": ("span-verifier", critic),
}


class Removed(Exception):
    pass


def execute(ws, run, rows):
    rid = run["id"]
    job = run["snapshot"]
    collection = "py-" + rid
    graph = StateGraph(State)
    names = list(TOOLS)

    def make_node(name):
        tool, fn = TOOLS[name]

        def node(state):
            if name in run["done"]:
                return {}
            if len(run["history"]) >= 12:
                raise RuntimeError("cap")
            start = perf_counter()
            ok = False
            try:
                update = fn(state, job, rows, collection)
                ok = True
            finally:
                with workspace(ws) as st:
                    if not st.one("run", rid):
                        raise Removed()
                    run["history"].append(
                        dict(
                            agent=name,
                            tool=tool,
                            status="done" if ok else "failed",
                            duration_ms=round((perf_counter() - start) * 1000, 2),
                            at=now(),
                            attempt=run["attempts"],
                        )
                    )
                    if ok:
                        run["state"].update(update)
                        run["done"].append(name)
                        run["stage"] = (
                            names[len(run["done"])]
                            if len(run["done"]) < len(names)
                            else "human_review"
                        )
                    st.put("run", run)
            return update

        return node

    previous = START
    for name in names:
        graph.add_node(name, make_node(name))
        graph.add_edge(previous, name)
        previous = name
    graph.add_edge(previous, END)
    result = graph.compile().invoke(run["state"], {"recursion_limit": 9})
    with workspace(ws) as st:
        if not st.one("run", rid):
            raise Removed()
        run.update(
            results=result["results"],
            status="human_review",
            stage="human_review",
            state={},
        )
        st.put("run", run)
        st.audit("ranking.published", rid)
