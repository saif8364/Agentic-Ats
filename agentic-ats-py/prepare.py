"""Fetch only the four pinned model artifacts for an initial installation."""

import hashlib
import json
import shutil
import urllib.request
from pathlib import Path

root = Path(__file__).resolve().parent
for file, checksum in json.loads((root / "weights.json").read_text()).items():
    path = root / "weights" / file
    path.parent.mkdir(exist_ok=True, parents=True)
    if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() == checksum:
        continue
    tmp = path.with_suffix(".part")
    cached = root.parent / "storage/models/Xenova" / file
    if cached.exists():
        shutil.copyfile(cached, tmp)
    else:
        repo, suffix = file.split("/", 1)
        urllib.request.urlretrieve(
            "https://huggingface.co/Xenova/" + repo + "/resolve/main/" + suffix, tmp
        )
    if hashlib.sha256(tmp.read_bytes()).hexdigest() != checksum:
        raise RuntimeError("Model checksum mismatch: " + file)
    tmp.replace(path)
    print("Prepared", file)
