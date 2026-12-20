"""Local document readers, retrieval tools and auditable scoring."""

import os

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["LANGSMITH_TRACING"] = "false"
os.environ["LANGCHAIN_TRACING_V2"] = "false"
import hashlib
import io
import math
import re
import time
import zipfile
from collections import defaultdict, deque
from functools import lru_cache
from importlib.metadata import version
from pathlib import Path

import httpx
import numpy as np
import onnxruntime as ort
import pdfplumber
from docx import Document
from tokenizers import Tokenizer

ROOT = Path(__file__).resolve().parent
LAT = defaultdict(lambda: deque(maxlen=5000))
EMB = "all-MiniLM-L6-v2"
CROSS = "ms-marco-MiniLM-L-6-v2"
OCR = "RapidOCR"
RULE = "criteria-v1"
LEX = "BM25-RRF"
PARSE = "document-v1"
TOOLS = {
    EMB: ("embedding", "English sentence pairs", "Short English passages only"),
    CROSS: ("reranker", "MS MARCO passages", "Web relevance, not a hiring probability"),
    OCR: (
        "OCR",
        "Packaged PaddleOCR models",
        "Noisy scans can produce transcription errors",
    ),
    RULE: (
        "extraction and rubric",
        "Handwritten rules",
        "Lexical matches and explicit year claims only",
    ),
    LEX: ("retrieval", "No training", "Small corpora and rare terms affect ranks"),
    PARSE: ("layout", "No training", "DOCX uses paragraph and table order"),
}


def weight(name):
    return ROOT / "weights" / name


def timing(name, fn, *args):
    t = time.perf_counter()
    result = fn(*args)
    LAT[name].append((time.perf_counter() - t) * 1000)
    return result


@lru_cache
def fingerprint(name):
    h = hashlib.sha256()
    for f in [
        weight(name) / "tokenizer.json",
        weight(name) / "onnx/model_quantized.onnx",
    ]:
        if not f.exists():
            return "missing"
        h.update(f.read_bytes())
    return h.hexdigest()[:16]


def registry():
    out = []
    for name, (task, training, limits) in TOOLS.items():
        vs = (
            fingerprint(name)
            if name in (EMB, CROSS)
            else version("rapidocr-onnxruntime")
            if name == OCR
            else "1.0"
        )
        ms = round(float(np.percentile(LAT[name], 95)), 2) if LAT[name] else None
        out.append(
            dict(
                id=name,
                name=name,
                task=task,
                version=vs,
                training=training,
                limitations=limits,
                owner="ATS maintainers",
                license="Apache-2.0 upstream, verify conversion"
                if name in (EMB, CROSS, OCR)
                else "Project code",
                runtime="Local CPU",
                availability="unavailable" if vs == "missing" else "local",
                cost="Local, no API fee",
                cost_per_1k_tokens=0,
                p95_latency_ms=ms,
                measured_latency_ms=ms,
                dimensions=384 if name == EMB else None,
                evaluation="/api/v1/evaluations/latest",
            )
        )
    return out


@lru_cache
def net(name):
    tok = Tokenizer.from_file(str(weight(name) / "tokenizer.json"))
    tok.enable_truncation(max_length=256)
    tok.enable_padding()
    opt = ort.SessionOptions()
    opt.intra_op_num_threads = 2
    opt.inter_op_num_threads = 1
    return tok, ort.InferenceSession(
        str(weight(name) / "onnx/model_quantized.onnx"),
        opt,
        providers=["CPUExecutionProvider"],
    )


def infer(name, inputs):
    tok, session = net(name)
    batch = tok.encode_batch(inputs)
    x = {
        k: np.asarray([getattr(t, attr) for t in batch], dtype=np.int64)
        for k, attr in [
            ("input_ids", "ids"),
            ("attention_mask", "attention_mask"),
            ("token_type_ids", "type_ids"),
        ]
    }
    y = session.run(None, {i.name: x[i.name] for i in session.get_inputs()})[0]
    if name == CROSS:
        return (1 / (1 + np.exp(-y.reshape(-1)))).tolist()
    mask = x["attention_mask"][:, :, None]
    v = (y * mask).sum(1) / mask.sum(1)
    return (v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)).tolist()


def embed(text):
    return timing(EMB, infer, EMB, [text])[0]


ALIASES = {
    "nodejs": r"node\.?js",
    "postgresql": r"postgres(?:ql)?",
    "javascript": "javascript|js",
    "react": r"react(?:\.?js)?",
    "aws": "amazon web services|aws",
    "express": r"express(?:\.?js)?",
}
SKILLS = (
    list(ALIASES)
    + "python sql java html css git c++ c# php spring docker kubernetes excel tableau pandas django fastapi typescript angular mysql mongodb linux azure go rust tensorflow pytorch".split()
)
SENSITIVE = re.compile(
    r"\b(age|aged|gender|race|religion|male|female|married|nationality|disabled|ethnicity|born|birth|muslim|christian|hindu|pregnant|he|she|his|her)\b",
    re.I,
)
ATTACK = re.compile(
    r"ignore.{0,25}(previous|instructions|above)|system\s*(prompt|:)|rank (me|this)|give me|override|<script|score\s*[:=]\s*100",
    re.I,
)
YEARS = re.compile(r"\b([0-9]{1,2})\+?\s*(?:years?|yrs?)\b(?!\s*old)", re.I)
OCCUPATION = re.compile(
    r"\b(?:built|developed|deployed|maintained|designed|managed|tested|implemented|automated|improved|created|trained|delivered|scaled|integrated|optimized|worked|led|analyzed|analysed|applications?|software|cloud|systems?|infrastructure|reports?|dashboards?|services?|microservices|APIs?|RESTful|REST|pipelines?|analytics|data|warehouse|databases?|distributed|machine learning|artificial intelligence|NLP|deep learning|networks?|cybersecurity|security|models?|financial|forecasting|accounting|sales|marketing|engineering|project management|supply chain|customer support|technical support|customer service|payments?|banking|web|mobile|frontend|backend|full.stack|engineer|developer|analyst|architect|programmer|administrator|designer|recruiter|teacher|manager|quality assurance|DevOps|CI/CD|agile|scrum|product|design|testing|operations|research|leadership|teams?|visualization|statistics|containers?|automation|code review|unit tests?)\b",
    re.I,
)


def pattern(term):
    return re.compile(
        r"(?<!\w)(?:"
        + ALIASES.get(term.lower().replace("node.js", "nodejs"), re.escape(term))
        + r")(?!\w)",
        re.I,
    )


def extract(text):
    required = []
    preferred = []
    for line in re.split(r"[\n;]", text):
        target = (
            preferred
            if re.search("preferred|nice to have|bonus", line, re.I)
            else required
        )
        for skill in SKILLS:
            if pattern(skill).search(line) and skill not in target:
                target.append(skill)
    years = YEARS.search(text)
    return dict(
        required=required,
        preferred=[s for s in preferred if s not in required],
        experience=int(years[1]) if years else 0,
        qualifications=[],
        certifications=[],
        responsibilities=[],
        ambiguous=["Check skill priority and years before ranking."],
    )


@lru_cache
def ocr():
    from rapidocr_onnxruntime import RapidOCR

    return RapidOCR(intra_op_num_threads=2, inter_op_num_threads=1)


def parse(raw, fmt):
    spans = []
    heading = "General"
    flags = set()

    def add(text, method, confidence=1.0, **pos):
        nonlocal heading
        text = text.strip().replace("\x00", "")
        if not text:
            return
        if re.fullmatch(
            r"(skills|experience|work history|education|projects|certifications|summary|professional experience):?",
            text,
            re.I,
        ):
            heading = text
        unsafe = bool(
            ATTACK.search(text)
            or SENSITIVE.search(text)
            or re.search(r"@|\d[\d ()+-]{8,}\d|https?://", text)
        )
        if ATTACK.search(text):
            flags.add("Possible instruction in resume")
        if unsafe:
            flags.add("Sensitive or untrusted lines excluded")
        if len(spans) >= 2500 or len(text) > 12000:
            raise ValueError("document limits")
        spans.append(
            dict(
                text=text,
                method=method,
                section=heading,
                confidence=confidence,
                excluded=unsafe,
                **pos,
            )
        )

    if fmt == "pdf":
        with pdfplumber.open(io.BytesIO(raw)) as pdf:
            if len(pdf.pages) > 25:
                raise ValueError("page limit")
            for n, p in enumerate(pdf.pages, 1):
                lines = p.extract_text_lines(return_chars=False)
                if sum(len(l["text"]) for l in lines) < 12:
                    if p.width * p.height > 1800000:
                        raise ValueError("page size")
                    result, _ = timing(
                        OCR,
                        ocr(),
                        np.array(p.to_image(resolution=150).original.convert("RGB")),
                    )
                    for box, text, conf in result or []:
                        add(text, OCR, float(conf), page=n, box=box)
                else:
                    for line in lines:
                        add(
                            line["text"],
                            "pdf",
                            page=n,
                            box=[line[k] for k in ("x0", "top", "x1", "bottom")],
                        )
    elif fmt == "docx":
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            if sum(f.file_size for f in z.infolist()) > 25000000:
                raise ValueError("size")
        doc = Document(io.BytesIO(raw))
        paragraphs = [p.text for p in doc.paragraphs] + [
            c.text for t in doc.tables for row in t.rows for c in row.cells
        ]
        for n, p in enumerate(paragraphs, 1):
            for line in p.splitlines():
                add(line, "docx", paragraph=n)
    else:
        raise ValueError("format")
    if not spans:
        raise ValueError("no text")
    fields = []
    for i, s in enumerate(spans):
        if s["excluded"]:
            continue
        for label, rx in [(k, pattern(k)) for k in SKILLS] + [
            ("years", YEARS),
            ("date", re.compile(r"\b(?:19|20)\d\d\b")),
            ("context", OCCUPATION),
        ]:
            for m in rx.finditer(s["text"]):
                if re.search(
                    r"\b(no|without|lack|never)\b", s["text"][: m.start()], re.I
                ):
                    continue
                fields.append(
                    dict(
                        key=label,
                        value=m[0],
                        span=i,
                        start=m.start(),
                        end=m.end(),
                        confidence=s["confidence"],
                    )
                )
    # Only occupational terms, never the identity header, enter model inputs.
    fields.sort(key=lambda f: (f["span"], f["start"]))
    text = " ".join(f["value"] for f in fields if f["key"] != "date")
    return dict(
        sections=spans,
        fields=fields,
        flags=sorted(flags),
        text=text or "unspecified",
        models=[PARSE, RULE]
        + ([OCR] if any(s["method"] == OCR for s in spans) else []),
    )


def ingest(raw, fmt):
    d = timing(PARSE, parse, raw, fmt)
    d["vector"] = embed(d["text"])
    d["index_version"] = fingerprint(EMB)
    return d


def tokens(text):
    return re.findall(r"[\w+#]+", text.lower().replace("node.js", "nodejs"))


def bm25(q, docs):
    from collections import Counter

    counts = [Counter(tokens(d)) for d in docs]
    avg = sum(c.total() for c in counts) / len(counts) or 1
    scores = np.zeros(len(counts))
    for term in set(tokens(q)):
        df = sum(term in c for c in counts)
        idf = math.log(1 + (len(counts) - df + 0.5) / (df + 0.5))
        for i, c in enumerate(counts):
            scores[i] += (
                idf * c[term] * 2.2 / (c[term] + 1.2 * (0.25 + 0.75 * c.total() / avg))
            )
    return scores


def order(scores):
    return [int(i) for i in np.argsort(-np.asarray(scores), kind="stable")]


def fuse(a, b):
    scores = np.zeros(len(a))
    for ranking in (a, b):
        for rank, i in enumerate(ranking, 1):
            scores[i] += 1 / (60 + rank)
    return order(scores)


def dense(q, rows, collection=None):
    vectors = [r["document"]["vector"] for r in rows]
    if collection:
        url = "http://127.0.0.1:8000/api/v2/tenants/default_tenant/databases/default_database/collections"
        with httpx.Client(timeout=15, trust_env=False) as c:

            def post(path, payload):
                r = c.post(url + path, json=payload)
                r.raise_for_status()
                return r.json()

            uid = post("", {"name": collection, "get_or_create": True})["id"]
            try:
                post(
                    "/" + uid + "/upsert",
                    {"ids": [str(i) for i in range(len(rows))], "embeddings": vectors},
                )
                result = post(
                    "/" + uid + "/query",
                    {
                        "query_embeddings": [q],
                        "n_results": len(rows),
                        "include": ["distances"],
                    },
                )
                ids = list(map(int, result["ids"][0]))
                if sorted(ids) != list(range(len(rows))):
                    raise ValueError("incomplete index")
                return ids
            finally:
                c.delete(url + "/" + collection).raise_for_status()
    return order(np.array(vectors) @ np.array(q))


def query(job):
    r = job["requirements"]
    return " ".join(
        [
            job["title"],
            *r["required"],
            *r["preferred"],
            *r["qualifications"],
            *r["certifications"],
            *r["responsibilities"],
            job["description"],
        ]
    )[:1800]


def retrieve(job, rows, collection=None):
    q = query(job)
    for r in rows:
        if r["document"]["index_version"] != fingerprint(EMB):
            r["document"]["vector"] = embed(r["document"]["text"])
    sparse = timing(LEX, bm25, q, [r["document"]["text"] for r in rows])
    a = order(sparse)
    vector = embed(q)
    b = dense(vector, rows, collection)
    return dict(bm25=a, dense=b, hybrid=fuse(a, b))


def score(job, row, semantic, reranker):
    d = row["document"]
    r = job["requirements"]
    evidence = []
    missing = []

    def find(term, rx):
        for span in d["sections"]:
            if span["excluded"]:
                continue
            m = rx.search(span["text"])
            if m and not re.search(
                r"\b(no|without|lack|never)\b", span["text"][: m.start()], re.I
            ):
                evidence.append(
                    dict(
                        **span,
                        criterion=term,
                        start=m.start(),
                        end=m.end(),
                        model_id=RULE,
                    )
                )
                return m

    def coverage(terms, mandatory=False):
        hits = 0
        for term in terms:
            if find(term, pattern(term)):
                hits += 1
            elif mandatory:
                missing.append(term)
        return hits / len(terms) if terms else None

    scores = dict(
        required=coverage(r["required"], True),
        preferred=coverage(r["preferred"]),
        qualifications=coverage(r["qualifications"] + r["certifications"], True),
        semantic=semantic if d["text"] != "unspecified" else 0,
    )
    seen = set()
    for f in d["fields"]:
        if f["key"] == "date" or f["span"] in seen:
            continue
        seen.add(f["span"])
        evidence.append(
            dict(
                **d["sections"][f["span"]],
                criterion="Semantic input",
                start=f["start"],
                end=f["end"],
                model_id=reranker,
            )
        )
        if len(seen) >= 4:
            break
    if r["experience"]:
        match = find("Claimed years", YEARS)
        scores["experience"] = min(1, int(match[1]) / r["experience"]) if match else 0
        if scores["experience"] < 1:
            missing.append(str(r["experience"]) + " years")
    weights = {k: job["weights"][k] for k, v in scores.items() if v is not None}
    total = sum(weights.values())
    if not total:
        raise ValueError("inactive weights")
    weights = {k: round(100 * v / total, 3) for k, v in weights.items()}
    scores = {k: float(scores[k]) for k in weights}
    return dict(
        id=row["id"],
        resume_id=row["id"],
        filename=row["original_name"],
        scores=scores,
        weights=weights,
        score=round(sum(scores[k] * w for k, w in weights.items()), 2),
        missing_must_have=missing,
        evidence=evidence,
        model_ids=list(dict.fromkeys(d["models"] + [LEX, EMB, reranker])),
        flags=d["flags"],
        uncertainty="Review the original. Semantic relevance uses occupational terms, skills and year claims. Missing evidence does not prove absence. "
        + " ".join(d["flags"]),
    )


def rerank(job, rows, ids):
    selected = ids[:50]
    q = query(job)
    pairs = [(q, rows[i]["document"]["text"]) for i in selected]
    try:
        if fingerprint(CROSS) == "missing":
            raise FileNotFoundError
        vals = []
        for start in range(0, len(pairs), 8):
            vals.extend(timing(CROSS, infer, CROSS, pairs[start : start + 8]))
        model = CROSS
    except (FileNotFoundError, OSError):
        v = embed(q)
        vals = [
            max(0, float(np.dot(v, rows[i]["document"]["vector"]))) for i in selected
        ]
        model = EMB
    ranked = [
        timing(RULE, score, job, rows[i], val, model) for i, val in zip(selected, vals)
    ]
    ranked.sort(key=lambda x: -x["score"])
    for i, row in enumerate(ranked, 1):
        row["rank"] = i
    return ranked
