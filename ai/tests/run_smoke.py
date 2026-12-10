"""Test #1 smoke run for nova_ai (live Gemini). Not collected by pytest.

Usage (repo root):
    .venv\\Scripts\\python.exe ai/tests/run_smoke.py

Checks (Document 00/01 Test #1):
    leaf 8 + soil 3 images schema-valid (identification >= 9/11 when labels exist),
    risk si/ta/en, google_search grounding, and empty-key generic fallback.
Never prints GEMINI_API_KEY or GCP project values; only "key set: yes/no" and auth mode.
Ground truth comes from the Markdown tables in data/test_images/LABELS.md.
"""

from __future__ import annotations

import os
import re
import shutil
import struct
import sys
import tempfile
import time
import zlib
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

_AI_DIR = Path(__file__).resolve().parents[1]
if str(_AI_DIR) not in sys.path:
    sys.path.insert(0, str(_AI_DIR))

from nova_ai import config, diagnose, explain_risk, fallback, plan_from_soil  # noqa: E402
from nova_ai.agents import plant_doctor_agent, soil_vision_agent  # noqa: E402
from nova_ai.client import _safe_error_text, get_client  # noqa: E402
from nova_ai.schemas import (  # noqa: E402
    RAW_MM_PATTERN,
    PlantDiagnosis,
    RiskAlertOut,
    SoilCropPlan,
)

RISK_ARGS = ("KAL-BUL", 88, 6, "flood", ["paddy"])
LEAF_COUNT = 8
SOIL_COUNT = 3
GROUNDING_QUERY = "Sri Lanka Department of Agriculture paddy advisory"
SYNTHETIC_CROPS = ["paddy", "chilli", "tomato", "carrot", "potato"]
_IMAGE_ID_RE = re.compile(r"\b((?:leaf|soil)_\d{2})\b")
_ID_RE = re.compile(r"^[a-z][a-z0-9_]*$")
_BACKTICK_ID_RE = re.compile(r"`([a-z][a-z0-9_]*)`")
_PAREN_ID_RE = re.compile(r"\(\s*([a-z][a-z0-9_]*)\s*\)")


@dataclass(frozen=True)
class ImageLabel:
    """Ground truth for one test image: expected disease_id (leaf) or soil_type (soil)."""

    expected: str
    crop_id: str | None = None


@dataclass
class Row:
    """One line of the final report table."""

    row_id: str
    check: str
    schema: str = "FAIL"
    identification: str = "N/A"
    is_fallback: str = "-"
    seconds: float = 0.0
    note: str = ""


SMOKE_MIN_TIMEOUT_S = 45

# Regional ds_id per soil image, matching the reference regions in LABELS.md.
SOIL_DS_IDS: dict[int, str] = {1: "ANU-NUW", 2: "KAL-BUL", 3: "NUE-NUE"}
DEFAULT_SOIL_DS_ID = "KAL-BUL"


def _call_timeout_s() -> float:
    """Wall-clock cap per call: configured timeout x 2 attempts (client retries once) + slack."""
    return float(config.AI_TIMEOUT_S) * 2 + 5


def _timed(executor: ThreadPoolExecutor, func: Callable[[], Any]) -> tuple[Any, float, str]:
    """Run func with a wall-clock cap. Returns (result | None, seconds, error_note)."""
    start = time.perf_counter()
    future = executor.submit(func)
    try:
        result = future.result(timeout=_call_timeout_s())
        return result, time.perf_counter() - start, ""
    except FutureTimeout:
        return None, time.perf_counter() - start, f"TIMEOUT after {_call_timeout_s():.0f}s"
    except Exception as exc:  # noqa: BLE001 - report every failure class
        return None, time.perf_counter() - start, _safe_error_text(exc)


def _synthetic_png(seed: int, size: int = 64) -> bytes:
    """Build a small valid PNG in memory (stdlib only; Pillow is not installed)."""
    base = [(46, 125, 50), (121, 85, 72), (139, 195, 74), (93, 64, 55)][seed % 4]
    rows = bytearray()
    for y in range(size):
        rows.append(0)
        for x in range(size):
            spot = ((x - 20 - seed) ** 2 + (y - 30) ** 2) < 60
            rows.extend((120, 90, 40) if spot else base)

    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    header = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(bytes(rows)))
        + chunk(b"IEND", b"")
    )


def _extract_id(cell: str) -> str | None:
    """Pull a snake_case id from a table cell: `id`, Name (`id`), Name (id) or a bare id."""
    backticked = _BACKTICK_ID_RE.findall(cell)
    if backticked:
        return backticked[-1]
    paren = _PAREN_ID_RE.findall(cell)
    if paren:
        return paren[-1]
    bare = cell.strip().strip("`").strip()
    return bare if _ID_RE.match(bare) else None


def _split_row(line: str) -> list[str]:
    return [cell.strip() for cell in line.strip().strip("|").split("|")]


def _parse_label_lines(lines: list[str]) -> dict[str, ImageLabel]:
    """Parse Markdown table rows (or legacy 'leaf_01.jpg | paddy_blast' lines) into labels.

    Column roles come from each table's header row: a header mentioning `crop_id` is the
    crop column; one mentioning `disease_id` or `soil_type` is the expected-label column.
    Rows without a recognised header fall back to the second cell as the expected id.
    """
    labels: dict[str, ImageLabel] = {}
    crop_col: int | None = None
    expected_col: int | None = None
    for raw in lines:
        line = raw.strip()
        if not line:
            continue
        cells = _split_row(line) if "|" in line else [line]
        image = _IMAGE_ID_RE.search(cells[0])
        if not image:
            if line.startswith("|") and "filename" in cells[0].lower():
                headers = [c.lower() for c in cells]
                crop_col = next((i for i, h in enumerate(headers) if "crop_id" in h), None)
                expected_col = next(
                    (i for i, h in enumerate(headers) if "disease_id" in h or "soil_type" in h),
                    None,
                )
            elif not line.startswith("|"):
                crop_col = expected_col = None  # prose between tables resets the header
            continue
        col = expected_col if expected_col is not None else 1
        if col >= len(cells):
            continue
        expected = _extract_id(cells[col])
        if not expected:
            continue
        crop = _extract_id(cells[crop_col]) if crop_col is not None and crop_col < len(cells) else None
        labels[image.group(1)] = ImageLabel(expected=expected, crop_id=crop)
    return labels


def _load_labels(images_dir: Path) -> dict[str, ImageLabel]:
    """Parse images_dir/LABELS.md into {'leaf_01': ImageLabel('paddy_blast', 'paddy'), ...}."""
    path = images_dir / "LABELS.md"
    if not path.is_file():
        return {}
    return _parse_label_lines(path.read_text(encoding="utf-8").splitlines())


def _leaf_crop(label: ImageLabel | None, idx: int) -> str:
    """crop_id for a leaf check: label column, else disease_id prefix, else synthetic rotation."""
    if label and label.crop_id:
        return label.crop_id
    if label:
        prefix = label.expected.split("_")[0]
        if prefix in SYNTHETIC_CROPS:
            return prefix
    return SYNTHETIC_CROPS[(idx - 1) % len(SYNTHETIC_CROPS)]


def _soil_matches(expected: str, got: str) -> bool:
    """Exact soil_type match, or every token of the expected id appears in the model's id.

    soil_type is open vocabulary, so 'alluvial' accepts 'loamy_alluvial'; unrelated
    families (e.g. 'reddish_brown_earth' vs 'lateritic') stay WRONG.
    """
    got = (got or "").strip().lower()
    if got == expected:
        return True
    got_tokens = set(got.split("_"))
    return all(tok in got_tokens for tok in expected.split("_"))


def _live_configured() -> bool:
    """True when live calls can authenticate: API key set or Vertex AI enabled."""
    return bool((config.GEMINI_API_KEY or "").strip()) or bool(config.GOOGLE_GENAI_USE_VERTEXAI)


def _load_images(images_dir: Path, prefix: str, count: int) -> tuple[list[bytes], bool]:
    """Load <prefix>_01..NN.jpg; any missing file switches the whole set to synthetic."""
    paths = [images_dir / f"{prefix}_{i:02d}.jpg" for i in range(1, count + 1)]
    if all(p.is_file() for p in paths):
        return [p.read_bytes() for p in paths], False
    return [_synthetic_png(i) for i in range(count)], True


def _has_braces(*texts: str) -> bool:
    return any("{" in t or "}" in t for t in texts)


def _has_raw_mm(*texts: str) -> bool:
    return any(RAW_MM_PATTERN.search(t) for t in texts)


def _preflight(executor: ThreadPoolExecutor) -> tuple[bool, str]:
    """Check GEMINI_MODEL is reachable before the live section.

    API-key mode: models.list must contain the model (strict).
    Vertex AI mode: models.list may be unsupported or list publisher paths, so try
    models.list, then models.get; if neither confirms it, do not fail here — the
    live risk/leaf/soil checks below (is_fallback must be False) prove the model works.
    """
    wanted = config.GEMINI_MODEL
    vertex = bool(config.GOOGLE_GENAI_USE_VERTEXAI)

    def _list() -> list[str]:
        client = get_client()
        return [str(getattr(m, "name", "")) for m in client.models.list()]

    names, _, err = _timed(executor, _list)
    found = names is not None and any(n == wanted or n.endswith("/" + wanted) for n in names)
    if found or not vertex:
        if names is None:
            return False, f"models.list failed: {err}"
        gemini = [n for n in names if "gemini" in n.lower()][:10]
        return found, f"model '{wanted}' in list: {'yes' if found else 'NO'}; available: {gemini}"

    def _get() -> str:
        client = get_client()
        return str(getattr(client.models.get(model=wanted), "name", wanted))

    got, _, get_err = _timed(executor, _get)
    if got is not None:
        return True, f"vertex: model '{wanted}' found via models.get ({got})"
    list_note = "not listed" if names is not None else f"list failed: {err}"
    return True, (
        f"vertex: model '{wanted}' not confirmed ({list_note}; get failed: {get_err}); "
        "relying on live checks below"
    )


def _check_risk(executor: ThreadPoolExecutor, lang: str) -> Row:
    row = Row(f"risk_{lang}", f"explain_risk {lang}")
    out, row.seconds, err = _timed(executor, lambda: explain_risk(*RISK_ARGS, lang))
    if out is None:
        row.note = err
        return row
    problems: list[str] = []
    try:
        RiskAlertOut.model_validate(out.model_dump())
    except Exception as exc:  # noqa: BLE001
        problems.append(f"schema: {exc}")
    texts = [out.headline, out.sms_text, *out.action_steps]
    if len(out.action_steps) != 3:
        problems.append(f"{len(out.action_steps)} steps")
    if _has_raw_mm(*texts):
        problems.append("raw mm")
    if _has_braces(*texts):
        problems.append("braces left")
    if out.is_fallback:
        problems.append("is_fallback=True")
    if "88" not in out.headline and "88" not in out.sms_text:
        problems.append("88 missing")
    row.is_fallback = str(out.is_fallback)
    row.schema = "PASS" if not problems else "FAIL"
    row.note = "; ".join(problems) or f"sms {len(out.sms_text)} chars: {out.sms_text}"
    return row


def _check_leaf(
    executor: ThreadPoolExecutor,
    idx: int,
    image: bytes,
    label: ImageLabel | None,
    synthetic: bool,
    catalog_ids: set[str],
) -> Row:
    row_id = f"leaf_{idx:02d}"
    crop = _leaf_crop(label, idx)
    row = Row(row_id, f"diagnose {crop} si")
    out, row.seconds, err = _timed(
        executor,
        lambda: diagnose(image, crop, rain_prob_48h=75, rain_mm_48h=20, lang="si"),
    )
    if out is None:
        row.note = err
        return row
    problems: list[str] = []
    try:
        PlantDiagnosis.model_validate(out.model_dump())
    except Exception as exc:  # noqa: BLE001
        problems.append(f"schema: {exc}")
    if out.spray_now is not False:
        problems.append("spray_now not False")
    if out.disease_id not in catalog_ids and out.disease_id != "unknown":
        problems.append(f"id {out.disease_id} not in catalog")
    row.schema = "PASS" if not problems else "FAIL"
    row.is_fallback = str(out.is_fallback)
    if synthetic:
        row.identification = "N/A (synthetic)"
    elif label:
        row.identification = "CORRECT" if out.disease_id == label.expected else "WRONG"
    row.note = "; ".join(problems) or f"{out.disease_id} ({out.confidence:.2f})" + (
        f" expected {label.expected}" if label else ""
    )
    return row


def _check_soil(
    executor: ThreadPoolExecutor,
    idx: int,
    image: bytes,
    label: ImageLabel | None,
    synthetic: bool,
    crop_ids: set[str],
) -> Row:
    ds_id = SOIL_DS_IDS.get(idx, DEFAULT_SOIL_DS_ID)
    row = Row(f"soil_{idx:02d}", f"plan_from_soil {ds_id} si")
    out, row.seconds, err = _timed(
        executor,
        lambda: plan_from_soil(image, budget_rs=150000, ds_id=ds_id, acres=1.0, lang="si"),
    )
    if out is None:
        row.note = err
        return row
    problems: list[str] = []
    try:
        SoilCropPlan.model_validate(out.model_dump())
    except Exception as exc:  # noqa: BLE001
        problems.append(f"schema: {exc}")
    ids = [c.crop_id for c in out.top_crops]
    if not ids:
        problems.append("no crops")
    bad = [cid for cid in ids if cid not in crop_ids]
    if bad:
        problems.append(f"unknown crops {bad}")
    row.schema = "PASS" if not problems else "FAIL"
    row.is_fallback = str(out.is_fallback)
    if synthetic:
        row.identification = "N/A (synthetic)"
    elif label:
        row.identification = "CORRECT" if _soil_matches(label.expected, out.soil_type) else "WRONG"
    row.note = "; ".join(problems) or f"{out.soil_type} -> {ids}" + (
        f" expected {label.expected}" if label else ""
    )
    return row


def _check_grounding(executor: ThreadPoolExecutor) -> Row:
    from google.genai import types

    row = Row("grounding", "google_search 1 call")

    def _call() -> int:
        # Keep a reference: a temporary Client is closed when garbage-collected.
        client = get_client()
        response = client.models.generate_content(
            model=config.GEMINI_MODEL,
            contents=GROUNDING_QUERY,
            config=types.GenerateContentConfig(
                tools=[types.Tool(google_search=types.GoogleSearch())],
                http_options=types.HttpOptions(timeout=int(config.AI_TIMEOUT_S * 1000)),
            ),
        )
        candidates = getattr(response, "candidates", None) or []
        meta = getattr(candidates[0], "grounding_metadata", None) if candidates else None
        chunks = getattr(meta, "grounding_chunks", None) or []
        return len(chunks)

    sources, row.seconds, err = _timed(executor, _call)
    if sources is None:
        row.note = err
        return row
    row.schema = "PASS" if sources >= 1 else "FAIL"
    row.note = f"{sources} grounding sources"
    return row


def _check_empty_key(executor: ThreadPoolExecutor, image: bytes, cache_dir: Path) -> list[Row]:
    """Key emptied -> generic fallback (is_fallback=True), never an exception."""
    config.GEMINI_API_KEY = ""
    config.GOOGLE_GENAI_USE_VERTEXAI = False
    config.AI_MODE = "auto"
    fallback._CACHE_DIR = cache_dir
    calls: list[tuple[str, Callable[[], Any], type]] = [
        ("risk", lambda: explain_risk(*RISK_ARGS, "si"), RiskAlertOut),
        (
            "leaf",
            lambda: diagnose(image, "paddy", rain_prob_48h=75, rain_mm_48h=20, lang="si"),
            PlantDiagnosis,
        ),
        (
            "soil",
            lambda: plan_from_soil(image, budget_rs=150000, ds_id="KAL-BUL", acres=1.0, lang="si"),
            SoilCropPlan,
        ),
    ]
    rows: list[Row] = []
    for name, func, schema in calls:
        row = Row(f"empty_key_{name}", "key emptied -> fallback")
        out, row.seconds, err = _timed(executor, func)
        if out is None:
            row.note = f"EXCEPTION {err}"
        else:
            ok = isinstance(out, schema) and out.is_fallback is True
            try:
                schema.model_validate(out.model_dump())
            except Exception as exc:  # noqa: BLE001
                ok = False
                row.note = f"schema: {exc}"
            row.schema = "PASS" if ok else "FAIL"
            row.is_fallback = str(out.is_fallback)
        rows.append(row)
    return rows


def _print_table(rows: list[Row]) -> None:
    header = ("ID", "check", "schema", "identification", "fallback", "seconds", "note")
    print(" | ".join(header))
    print("-" * 110)
    for r in rows:
        print(
            f"{r.row_id} | {r.check} | {r.schema} | {r.identification} | "
            f"{r.is_fallback} | {r.seconds:.1f} | {r.note}"
        )


EXIT_MEANINGS = {
    0: "0 = all checks passed, model found, real labelled images >= 9/11 correct",
    2: "2 = everything checkable passed, but identification is NOT VERIFIED (synthetic/no labels)",
    1: "1 = something failed (schema, risk, empty-key, model not found or < 9/11 correct)",
}


def _count_cache_files(cache_dir: Path) -> int:
    return sum(1 for p in cache_dir.rglob("*.json")) if cache_dir.is_dir() else 0


def _run(executor: ThreadPoolExecutor, temp_dirs: list[Path]) -> int:
    """Run every check and return the exit code (0, 1 or 2)."""
    data_dir = Path(config.NOVA_DATA_DIR)
    images_dir = data_dir / "test_images"
    key_set = _live_configured()
    vertex = bool(config.GOOGLE_GENAI_USE_VERTEXAI)
    print("=== nova_ai smoke run (Test #1) ===")
    print(f"model: {config.GEMINI_MODEL}")
    print(f"AI_MODE (env): {config.AI_MODE} -> forced 'live' for the live section")
    print(f"timeout: {config.AI_TIMEOUT_S}s per attempt, cap {_call_timeout_s():.0f}s per call")
    print(f"data dir: {data_dir.resolve()}")
    print(f"auth: {'vertex ai' if vertex else 'api key'}")
    print(f"key set: {'yes' if (config.GEMINI_API_KEY or '').strip() else 'no'}")

    found, pre_note = _preflight(executor)
    print(f"preflight: {pre_note}")

    leaf_imgs, leaf_synth = _load_images(images_dir, "leaf", LEAF_COUNT)
    soil_imgs, soil_synth = _load_images(images_dir, "soil", SOIL_COUNT)
    synthetic = leaf_synth or soil_synth
    labels = {} if synthetic else _load_labels(images_dir)
    print(f"images: {'SYNTHETIC (test_images missing)' if synthetic else images_dir}")
    print(f"labels: {len(labels)} parsed from LABELS.md" if labels else "labels: none")

    real_cache_dir = fallback._CACHE_DIR
    cache_before = _count_cache_files(real_cache_dir)
    # Every smoke run writes its cache to a temp dir, so ai/nova_ai/cache/ stays clean.
    temp_cache = Path(tempfile.mkdtemp(prefix="nova_smoke_cache_"))
    temp_dirs.append(temp_cache)
    fallback._CACHE_DIR = temp_cache
    print(f"cache dir (temp, removed after run): {temp_cache}")

    disease_ids = {
        str(d["disease_id"]) for d in plant_doctor_agent._load_diseases_catalog() if "disease_id" in d
    }
    crop_ids = set(soil_vision_agent._load_crops_catalog().keys())

    config.AI_MODE = "live"
    risk_rows = [_check_risk(executor, lang) for lang in ("si", "ta", "en")]
    image_rows = [
        _check_leaf(executor, i, img, labels.get(f"leaf_{i:02d}"), leaf_synth, disease_ids)
        for i, img in enumerate(leaf_imgs, start=1)
    ] + [
        _check_soil(executor, i, img, labels.get(f"soil_{i:02d}"), soil_synth, crop_ids)
        for i, img in enumerate(soil_imgs, start=1)
    ]
    grounding_row = _check_grounding(executor) if key_set else Row(
        "grounding", "google_search 1 call", note="skipped: no API key and Vertex AI disabled"
    )
    written = _count_cache_files(real_cache_dir) - cache_before

    empty_cache = Path(tempfile.mkdtemp(prefix="nova_smoke_emptykey_"))
    temp_dirs.append(empty_cache)
    empty_rows = _check_empty_key(executor, leaf_imgs[0], empty_cache)

    print()
    _print_table(risk_rows + image_rows + [grounding_row] + empty_rows)

    schema_pass = sum(r.schema == "PASS" for r in image_rows)
    risk_pass = sum(r.schema == "PASS" for r in risk_rows)
    empty_pass = sum(r.schema == "PASS" for r in empty_rows)
    judged = [r for r in image_rows if r.identification in ("CORRECT", "WRONG")]
    correct = sum(r.identification == "CORRECT" for r in judged)
    identified = f"{correct}/{len(judged)}" if judged else "N/A"
    print()
    print(
        f"SCHEMA {schema_pass}/{len(image_rows)} | IDENTIFIED {identified} | "
        f"RISK {risk_pass}/{len(risk_rows)} | EMPTY-KEY {empty_pass}/{len(empty_rows)} | "
        f"GROUNDING {grounding_row.schema if key_set else 'SKIPPED'}"
    )
    print(f"cache files written to {real_cache_dir}: {written} (do not commit them)")
    verified = not synthetic and len(judged) == len(image_rows)
    if not verified:
        print(
            "NOT VERIFIED: Test #1 '>= 9/11 images correctly identified' was NOT checked "
            "(real images or labels for every image were not available)."
        )
    elif correct < 9:
        print(f"Identification target >= 9/11 NOT met ({identified}).")
    if not found:
        print("FAIL: GEMINI_MODEL not found (see preflight above).")

    checks_ok = (
        found
        and schema_pass == len(image_rows)
        and risk_pass == len(risk_rows)
        and empty_pass == len(empty_rows)
    )
    if not checks_ok or (verified and correct < 9):
        return 1
    return 0 if verified else 2


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]

    saved = (config.GEMINI_API_KEY, config.AI_MODE, fallback._CACHE_DIR)
    saved_vertex = config.GOOGLE_GENAI_USE_VERTEXAI
    saved_timeout = config.AI_TIMEOUT_S
    # Large real photos can exceed short deadlines (504 DEADLINE_EXCEEDED); smoke run only.
    config.AI_TIMEOUT_S = max(config.AI_TIMEOUT_S, SMOKE_MIN_TIMEOUT_S)
    temp_dirs: list[Path] = []
    executor = ThreadPoolExecutor(max_workers=4)
    code = 1
    try:
        code = _run(executor, temp_dirs)
    except Exception as exc:  # noqa: BLE001
        print(f"smoke run crashed: {type(exc).__name__}: {_safe_error_text(exc)}")
        code = 1
    finally:
        config.GEMINI_API_KEY, config.AI_MODE, fallback._CACHE_DIR = saved
        config.GOOGLE_GENAI_USE_VERTEXAI = saved_vertex
        config.AI_TIMEOUT_S = saved_timeout
        for path in temp_dirs:
            shutil.rmtree(path, ignore_errors=True)
        executor.shutdown(wait=False, cancel_futures=True)
    print(f"exit code {code}: {EXIT_MEANINGS[code]}")
    sys.stdout.flush()
    # os._exit only so a hung network worker thread cannot block the exit.
    os._exit(code)


if __name__ == "__main__":
    main()
