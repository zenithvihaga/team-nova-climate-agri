"""Read-only access to M4's JSON datasets under NOVA_DATA_DIR.

One small loader shared by crop_balance, rescue_plans and flood_simulation so
each of them fails the same way: a missing, unreadable or structurally invalid
file raises DatasetUnavailable, which callers turn into an explicit
"unavailable" response. No caller may substitute invented values.

Parsed documents are cached per process, keyed by file name and the file's
modification time and size, so an updated dataset is picked up without a restart
and an unchanged one is not re-parsed on every request. Size is included because
two writes can share a timestamp on coarse filesystem clocks. Callers receive a
deep copy, so no request can mutate the shared cached document.
"""

from __future__ import annotations

import copy
import json
import threading
from pathlib import Path
from typing import Any

from .config import settings


class DatasetUnavailable(Exception):
    """The dataset is missing, unreadable, or fails validation."""


_lock = threading.Lock()
_cache: dict[str, tuple[tuple[int, int], Any]] = {}


def dataset_path(name: str) -> Path:
    return Path(settings.nova_data_dir) / name


def load_json(name: str) -> Any:
    """Return a private copy of the parsed JSON document ``name``."""
    path = dataset_path(name)
    try:
        stat = path.stat()
    except OSError as exc:
        raise DatasetUnavailable(f"{name} is not available") from exc
    signature = (stat.st_mtime_ns, stat.st_size)
    with _lock:
        cached = _cache.get(name)
        if cached is not None and cached[0] == signature:
            return copy.deepcopy(cached[1])
    try:
        document = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise DatasetUnavailable(f"{name} could not be parsed") from exc
    with _lock:
        _cache[name] = (signature, document)
    return copy.deepcopy(document)


def meta_of(document: Any) -> dict:
    """The dataset's ``meta`` block, or an empty dict when absent."""
    if isinstance(document, dict) and isinstance(document.get("meta"), dict):
        return document["meta"]
    return {}


def is_demo_dataset(document: Any) -> bool:
    """True when M4 labelled the file as demo data at either level.

    Absence of the label is reported as False, never assumed to be real data:
    callers expose the flag verbatim so the consumer can see what was declared.
    """
    if not isinstance(document, dict):
        return False
    return document.get("demo_data") is True or meta_of(document).get("demo_data") is True


def clear_cache() -> None:
    with _lock:
        _cache.clear()
