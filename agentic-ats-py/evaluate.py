"""Reproducible offline benchmark. Human labels never default to template labels."""

import argparse
import csv
import itertools
import json
import math
import statistics
import time
from pathlib import Path

from engine import LAT, ROOT, ingest, np, registry, rerank, retrieve

SEED = 42
METHODS = ["bm25", "dense", "hybrid", "rerank"]
WEIGHTS = dict(required=35, experience=25, preferred=15, semantic=15, qualifications=10)


def metric(order, grades):
    def dcg(g):
        return sum((2**x - 1) / math.log2(i + 2) for i, x in enumerate(g[:10]))

    rel = [grades[k] for k in order]
    ideal = dcg(sorted(grades.values(), reverse=True))
    return dict(
        ndcg=dcg(rel) / ideal if ideal else 0,
        recall=sum(x > 0 for x in rel[:50])
        / max(1, sum(x > 0 for x in grades.values())),
        mrr=next((1 / i for i, x in enumerate(rel, 1) if x > 0), 0),
    )


def interval(v):
    rng = np.random.default_rng(SEED)
    lo, hi = np.percentile(rng.choice(v, (4000, len(v))).mean(axis=1), [2.5, 97.5])
    return dict(mean=float(np.mean(v)), lower=float(lo), upper=float(hi))


def paired(diff):
    rng = np.random.default_rng(SEED)
    signs = (
        itertools.product([-1, 1], repeat=len(diff))
        if len(diff) <= 14
        else rng.choice([-1, 1], (10000, len(diff)))
    )
    hits = [abs(sum(np.array(s) * diff)) + 1e-12 >= abs(sum(diff)) for s in signs]
    return float(np.mean(hits))


def read_labels(path):
    with open(path, encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
        labels = {(r["query"], r["resume"]): int(r["grade"]) for r in rows}
        if len(rows) != len(labels) or not set(labels.values()) <= {0, 1, 2, 3}:
            raise ValueError("Expected unique 0-3 judgments")
        return labels


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--jobs", type=Path)
    parser.add_argument("--labels", type=Path, nargs=2)
    args = parser.parse_args()
    manifest = json.loads((ROOT / "samples/manifest.json").read_text())
    rows = []
    f1 = []
    errors = []
    slices = {}
    for m in manifest:
        file = ROOT / "samples/documents" / Path(m["file"]).name
        try:
            doc = ingest(file.read_bytes(), file.suffix[1:])
            rows.append(dict(id=m["id"], original_name=file.name, document=doc))
            gold = set(m["expected_skills"])
            pred = set(f["key"] for f in doc["fields"]) - {"date", "years", "context"}
            value = 2 * len(pred & gold) / (len(pred) + len(gold))
            if pred != gold:
                errors.append(
                    dict(
                        id=m["id"],
                        extra=sorted(pred - gold),
                        missing=sorted(gold - pred),
                    )
                )
        except Exception as e:
            value = 0
            errors.append(dict(id=m["id"], failure=type(e).__name__))
        f1.append(value)
        slices.setdefault("scan" if m["scanned"] else m["format"], []).append(value)
    print("Parsed", len(rows), "of", len(manifest), errors[:3], flush=True)
    if len(rows) != len(manifest):
        raise RuntimeError("All benchmark documents must parse")
    jobs = (
        json.loads(args.jobs.read_text())
        if args.jobs
        else {
            m["role"]: dict(
                title=m["role"],
                description="Work with " + " and ".join(m["expected_skills"]),
                requirements=dict(
                    required=m["expected_skills"],
                    preferred=[],
                    qualifications=[],
                    certifications=[],
                    experience=0,
                    responsibilities=[],
                ),
                weights=WEIGHTS,
            )
            for m in manifest
        }
    )
    ranks = {}
    for q, job in jobs.items():
        t = time.perf_counter()
        orders = retrieve(job, rows)
        result = rerank(job, rows, orders["hybrid"])
        ranks[q] = {k: [rows[i]["id"] for i in ids] for k, ids in orders.items()}
        ranks[q]["rerank"] = [r["id"] for r in result]
        LAT["ranking"].append((time.perf_counter() - t) * 1000)
    pool = {
        (q, id)
        for q, methods in ranks.items()
        for ids in methods.values()
        for id in ids[:50]
    }
    out = ROOT / "private" if args.jobs or args.labels else ROOT / "benchmark"
    out.mkdir(exist_ok=True)
    with (out / "pool.csv").open("w", newline="", encoding="utf-8") as file:
        w = csv.writer(file)
        w.writerow(["query", "resume", "grade"])
        for q, id in sorted(pool):
            w.writerow([q, id, ""])
    agreement = None
    if args.labels:
        if args.labels[0].resolve() == args.labels[1].resolve():
            raise ValueError("Use independent files")
        a, b = map(read_labels, args.labels)
        if set(a) != pool or set(b) != pool:
            raise ValueError("Incomplete pool")
        agreement = sum(a[k] == b[k] for k in pool) / len(pool)
        labels = {k: (a[k] + b[k]) / 2 for k in pool}
    elif args.jobs:
        print("Complete two independent copies of private/pool.csv before scoring.")
        return
    else:
        labels = {(q, m["id"]): int(m["role"] == q) for q in jobs for m in manifest}
    scores = {
        q: {
            k: metric(ids, {id: labels[q, id] for id in ids})
            for k, ids in methods.items()
        }
        for q, methods in ranks.items()
    }
    summary = {
        k: {
            metric: interval([s[k][metric] for s in scores.values()])
            for metric in ("recall", "ndcg", "mrr")
        }
        for k in METHODS
    }
    diff = np.array([s["rerank"]["ndcg"] - s["bm25"]["ndcg"] for s in scores.values()])
    base = summary["bm25"]["ndcg"]["mean"]
    uplift = float(100 * diff.mean() / base) if base else None
    p = paired(diff)
    latency = {
        k: dict(
            count=len(v), p50_ms=float(np.median(v)), p95_ms=float(np.percentile(v, 95))
        )
        for k, v in LAT.items()
        if v
    }
    data = dict(
        parsing=dict(
            documents=len(rows),
            failure_rate=0,
            macro_f1=statistics.mean(f1),
            slice_f1={k: statistics.mean(v) for k, v in slices.items()},
            errors=errors,
            limitations=["English templates only. OCR confidence is not calibrated."],
        ),
        retrieval=dict(
            queries=list(jobs),
            scores=scores,
            agreement=agreement,
            summary=summary,
            relative_ndcg_improvement_percent=uplift,
            delta=interval(diff),
            significance=dict(p_value=p, seed=SEED),
            target_met=bool(
                args.jobs and args.labels and uplift and uplift >= 10 and p < 0.05
            ),
            limitations=[
                "All 50 documents enter the pool. Recall@50 is therefore trivial.",
                "Small template sets cannot establish real-world fairness or generalization.",
            ],
        ),
        performance=dict(
            latency=latency,
            api_cost_per_1000=0,
            notes="CPU inference. Ranking excludes parsing, HTTP and persistence. Evaluation uses exact normalized dot products.",
        ),
        models=registry(),
    )
    (out / "results.json").write_text(json.dumps(data, indent=2), encoding="utf8")
    print("F1", statistics.mean(f1), "uplift", uplift, "p", p, "latency", latency)


if __name__ == "__main__":
    main()
