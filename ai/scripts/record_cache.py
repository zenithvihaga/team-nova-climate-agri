"""Record live AI results into ai/nova_ai/cache/ for offline demo (AI_MODE=cache).

Usage:
    .venv\\Scripts\\python.exe ai/scripts/record_cache.py [--dry-run] [--only FEATURE[,FEATURE]]
        [--langs si,ta,en] [--force] [--max-calls N] [--timeout S]

- Calls the PUBLIC agent functions with config.AI_MODE forced to "live" in-process,
  so files are written by the normal save_cached path with the app's exact keys.
  A fallback/generic result is never written (live mode raises instead).
- Inputs come only from data/demo_inputs.json and data/test_images/ (no invented
  risk %, ETA, rain values or budgets). Missing inputs are reported as MISSING.
- Golden Demo Path order, resume-safe (existing valid files are skipped), atomic
  writes, --max-calls hard limit, one back-off on 429 quota, stop after 3
  consecutive failures. Never prints secrets: only "key set: yes/no".
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

_AI_DIR = Path(__file__).resolve().parents[1]
_REPO_ROOT = _AI_DIR.parent
if str(_AI_DIR) not in sys.path:
    sys.path.insert(0, str(_AI_DIR))

from pydantic import BaseModel  # noqa: E402

from nova_ai import config, fallback  # noqa: E402
from nova_ai.agents import crop_explorer_agent as cea  # noqa: E402
from nova_ai.agents import plant_doctor_agent as pda  # noqa: E402
from nova_ai.agents import risk_agent as ra  # noqa: E402
from nova_ai.agents import soil_vision_agent as sva  # noqa: E402
from nova_ai.agents import triage_agent as ta  # noqa: E402
from nova_ai.client import _is_quota_exhausted, _safe_error_text  # noqa: E402
from nova_ai.schemas import RAW_MM_PATTERN, sms_length, sms_max_chars  # noqa: E402

FEATURES = ("risk", "plant_doctor", "triage", "crop_explorer", "soil_vision")
LANGS = ("si", "ta", "en")
EXTRA_UNVERIFIED_CROP = "Dragon fruit"
QUOTA_BACKOFF_S = 30.0
MAX_CONSECUTIVE_FAILURES = 3
DEFAULT_TIMEOUT_S = 30
_DIGIT_RE = re.compile(r"[0-9෦-෯௦-௯]")

# Cached (private run) schema per feature: what save_cached writes and load_cached reads.
RUN_SCHEMAS: dict[str, type[BaseModel]] = {
    "risk": ra._RiskRunOut,
    "plant_doctor": pda._PlantRunOut,
    "soil_vision": sva._SoilRunOut,
    "crop_explorer": cea.CropExplorerOut,
    "triage": ta._TriageRunOut,
}


@dataclass
class Job:
    feature: str
    item_id: str
    lang: str
    phase: int
    payload: dict[str, Any]
    call: Callable[[], Any]
    check: Callable[[Any], tuple[bool, str]]
    tag: str = ""

    @property
    def key(self) -> str:
        return fallback.cache_key(self.feature, self.payload)

    @property
    def path(self) -> Path:
        return fallback._cache_file(self.feature, self.key)

    def is_recorded(self) -> bool:
        """True if the cache file exists and parses into its run schema."""
        return fallback.load_cached(self.feature, self.key, RUN_SCHEMAS[self.feature]) is not None


@dataclass
class Stats:
    planned: int = 0
    skipped: int = 0
    recorded: int = 0
    failed: int = 0
    missing: int = 0
    notes: Counter = field(default_factory=Counter)


def _load_json(name: str) -> dict[str, Any]:
    path = _REPO_ROOT / "data" / name
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _read_image(rel_path: str | None) -> bytes | None:
    if not rel_path:
        return None
    path = (_REPO_ROOT / rel_path).resolve()
    try:
        path.relative_to(_REPO_ROOT / "data")
    except ValueError:
        return None
    return path.read_bytes() if path.is_file() else None


def _soil_matches(expected: str, got: str) -> bool:
    got = (got or "").strip().lower()
    return got == expected or all(tok in set(got.split("_")) for tok in expected.split("_"))


# ------------------------------------------------------------------ job builders


def _risk_jobs(demo: dict[str, Any], langs: list[str], missing: list[str]) -> list[Job]:
    jobs: list[Job] = []
    for item in demo.get("risk_alerts", []):
        lang = item.get("lang")
        needed = ("ds_id", "risk_pct", "eta_hours", "hazard", "crops", "lang")
        if any(item.get(k) is None for k in needed):
            missing.append(f"risk {item.get('ds_id')}/{lang}: missing {[k for k in needed if item.get(k) is None]}")
            continue
        if lang not in langs:
            continue
        args = (item["ds_id"], item["risk_pct"], item["eta_hours"], item["hazard"], item["crops"], lang)

        def _check(out: Any, args: tuple = args) -> tuple[bool, str]:
            texts = [out.headline, out.sms_text, *out.action_steps]
            if any(RAW_MM_PATTERN.search(t) for t in texts):
                return False, "raw mm"
            if sms_length(out.sms_text) > sms_max_chars(out.sms_text):
                return False, "sms too long"
            return True, ""

        jobs.append(
            Job(
                "risk",
                f"{item['ds_id']}",
                lang,
                1 if lang == "si" else 6,
                ra.risk_cache_payload(args[0], args[1], args[3], args[4], lang),
                lambda a=args: ra.explain_risk(*a),
                _check,
            )
        )
    return jobs


def _plant_jobs(demo: dict[str, Any], langs: list[str], missing: list[str]) -> list[Job]:
    jobs: list[Job] = []
    for item in demo.get("plant_doctor", []):
        image = _read_image(item.get("image_path"))
        crop, rain_prob = item.get("crop_id"), item.get("rain_48h_pct")
        if image is None or crop is None or rain_prob is None:
            missing.append(f"plant_doctor {item.get('id')}: image/crop_id/rain_48h_pct missing")
            continue
        own_lang = item.get("lang", "si")
        expected = item.get("expected_disease_id")
        for lang in _ordered_langs(own_lang, langs):
            # rain_mm_48h is not in demo_inputs.json; 0.0 adds no rain and is not in the key.
            def _call(image: bytes = image, crop: str = crop, rain_prob: int = rain_prob, lang: str = lang) -> Any:
                return pda.diagnose(image, crop, rain_prob, 0.0, lang)  # type: ignore[arg-type]

            def _check(out: Any, expected: str | None = expected) -> tuple[bool, str]:
                if expected is None:
                    return True, ""
                return True, "CORRECT" if out.disease_id == expected else f"WRONG ({out.disease_id})"

            jobs.append(
                Job(
                    "plant_doctor",
                    str(item.get("id")),
                    lang,
                    2 if lang == "si" else 7,
                    pda.plant_cache_payload(image, crop, lang),  # type: ignore[arg-type]
                    _call,
                    _check,
                    tag="demo" if lang == own_lang else "extra",
                )
            )
    return jobs


def _triage_jobs(demo: dict[str, Any], langs: list[str], missing: list[str]) -> list[Job]:
    jobs: list[Job] = []
    for item in demo.get("triage_reports", []):
        if not item.get("description"):
            missing.append(f"triage {item.get('id')}: description missing")
            continue
        report = {k: item[k] for k in ("description", "crop_id", "acres_affected", "ds_id") if k in item}
        own_lang = item.get("lang", "en")
        expected = item.get("expected_urgency")
        for lang in _ordered_langs(own_lang, langs):
            rep = {**report, "lang": lang}

            def _check(out: Any, expected: str | None = expected) -> tuple[bool, str]:
                if expected is None:
                    return True, ""
                return True, "MATCH" if out.urgency == expected else f"MISMATCH ({out.urgency} vs {expected})"

            jobs.append(
                Job(
                    "triage",
                    str(item.get("id")),
                    lang,
                    3 if lang == own_lang else 7,
                    ta.triage_cache_payload(rep),
                    lambda r=rep: ta.triage(r),
                    _check,
                    tag="demo" if lang == own_lang else "extra",
                )
            )
    return jobs


def _crop_jobs(demo: dict[str, Any], langs: list[str]) -> list[Job]:
    entries = [
        (str(e.get("id")), str(e["crop_name"]), e.get("lang", "si"))
        for e in demo.get("crop_explorer", [])
        if e.get("crop_name") and cea.resolve_crop_id(str(e["crop_name"])) is None
    ]
    if not any(cea._normalize_name(n) == cea._normalize_name(EXTRA_UNVERIFIED_CROP) for _, n, _ in entries):
        entries.append(("dragon_fruit", EXTRA_UNVERIFIED_CROP, "si"))
    jobs: list[Job] = []
    for item_id, name, own_lang in entries:
        for lang in _ordered_langs(own_lang, langs):

            def _check(out: Any, name: str = name) -> tuple[bool, str]:
                if out.verified:
                    return False, "verified=True on search path"
                count = len(out.sources)
                if count < 1:
                    return False, "0 sources"
                return True, f"{count} sources"

            phase = 4 if lang == "si" else 7
            jobs.append(
                Job(
                    "crop_explorer",
                    item_id,
                    lang,
                    phase,
                    cea.crop_cache_payload(name, lang),  # type: ignore[arg-type]
                    lambda n=name, lg=lang: cea.explore_crop(n, lang=lg),
                    _check,
                    tag="demo" if lang == own_lang else "extra",
                )
            )
    return jobs


def _soil_jobs(demo: dict[str, Any], langs: list[str], missing: list[str]) -> list[Job]:
    jobs: list[Job] = []
    for item in demo.get("soil_vision", []):
        image = _read_image(item.get("image_path"))
        needed = ("ds_id", "budget_rs", "acres")
        if image is None or any(item.get(k) is None for k in needed):
            missing.append(f"soil_vision {item.get('id')}: image/ds_id/budget_rs/acres missing")
            continue
        own_lang = item.get("lang", "si")
        expected = item.get("expected_soil_type")
        for lang in _ordered_langs(own_lang, langs):
            args = (image, item["budget_rs"], item["ds_id"], item["acres"], lang)

            def _check(out: Any, expected: str | None = expected) -> tuple[bool, str]:
                if expected is None:
                    return True, ""
                return True, "CORRECT" if _soil_matches(expected, out.soil_type) else f"WRONG ({out.soil_type})"

            jobs.append(
                Job(
                    "soil_vision",
                    str(item.get("id")),
                    lang,
                    5 if lang == "si" else 7,
                    sva.soil_cache_payload(image, item["ds_id"], lang),  # type: ignore[arg-type]
                    lambda a=args: sva.plan_from_soil(*a),
                    _check,
                    tag="demo" if lang == own_lang else "extra",
                )
            )
    return jobs


def _ordered_langs(own_lang: str, langs: list[str]) -> list[str]:
    """si (Golden Path) and the demo entry's own language always; other --langs after."""
    order: list[str] = []
    for lang in ["si", own_lang, *langs]:
        if lang in LANGS and lang not in order:
            order.append(lang)
    return order


def build_jobs(only: list[str], langs: list[str], missing: list[str]) -> list[Job]:
    demo = _load_json("demo_inputs.json")
    if not demo:
        missing.append("data/demo_inputs.json not found")
        return []
    jobs: list[Job] = []
    if "risk" in only:
        jobs += _risk_jobs(demo, langs, missing)
    if "plant_doctor" in only:
        jobs += _plant_jobs(demo, langs, missing)
    if "triage" in only:
        jobs += _triage_jobs(demo, langs, missing)
    if "crop_explorer" in only:
        jobs += _crop_jobs(demo, langs)
    if "soil_vision" in only:
        jobs += _soil_jobs(demo, langs, missing)
    # Golden Demo Path: phase first; inside phase 7, demo-required languages before extras.
    jobs.sort(key=lambda j: (j.phase, 0 if j.tag != "extra" else 1, FEATURES.index(j.feature)))
    return jobs


# ------------------------------------------------------------------------ runner


def _run_job(job: Job) -> Any:
    """One live call; a quota error backs off once and retries."""
    try:
        return job.call()
    except Exception as exc:  # noqa: BLE001
        if not _is_quota_exhausted(exc) and "RESOURCE_EXHAUSTED" not in str(exc):
            raise
        print(f"    quota/429 -> backing off {QUOTA_BACKOFF_S:.0f}s once")
        time.sleep(QUOTA_BACKOFF_S)
        return job.call()


def _print_summary(stats: dict[str, Stats], live_calls: int, missing: list[str], left: list[Job]) -> None:
    print()
    print(f"{'feature':<14}| planned | skipped | recorded | failed | missing | extra")
    print("-" * 78)
    for feature in FEATURES:
        s = stats[feature]
        extra = ", ".join(f"{k}: {v}" for k, v in sorted(s.notes.items())) or "-"
        print(f"{feature:<14}| {s.planned:>7} | {s.skipped:>7} | {s.recorded:>8} | {s.failed:>6} | {s.missing:>7} | {extra}")
    files = [p for p in fallback._CACHE_DIR.rglob("*.json")]
    print(f"\ncache files on disk: {len(files)} (recorded {sum(1 for p in files if p.parent != fallback._CACHE_DIR)}, "
          f"generic {sum(1 for p in files if p.parent == fallback._CACHE_DIR)})")
    print(f"live calls made: {live_calls}")
    for line in missing:
        print(f"MISSING: {line}")
    if left:
        print(f"not done ({len(left)}): " + ", ".join(f"{j.feature}:{j.item_id}:{j.lang}" for j in left[:40]))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--only", default=",".join(FEATURES))
    parser.add_argument("--langs", default="si")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--max-calls", type=int, default=90)
    parser.add_argument("--timeout", type=int, default=DEFAULT_TIMEOUT_S)
    args = parser.parse_args(argv)

    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    only = [f.strip() for f in args.only.split(",") if f.strip()]
    langs = [lg.strip() for lg in args.langs.split(",") if lg.strip()]
    bad = [f for f in only if f not in FEATURES] + [lg for lg in langs if lg not in LANGS]
    if bad or args.max_calls < 0 or args.timeout <= 0:
        parser.error(f"invalid --only/--langs/--max-calls/--timeout values: {bad}")

    # Same data and cache locations the app uses.
    config.NOVA_DATA_DIR = (_REPO_ROOT / "data").resolve()
    vertex = bool(config.GOOGLE_GENAI_USE_VERTEXAI)
    print("=== nova_ai record_cache ===")
    print(f"model: {config.GEMINI_MODEL} | vertex: {'yes' if vertex else 'no'} | "
          f"project set: {'yes' if config.GOOGLE_CLOUD_PROJECT else 'no'} | "
          f"key set: {'yes' if (config.GEMINI_API_KEY or '').strip() else 'no'}")
    print(f"cache dir: {fallback._CACHE_DIR.relative_to(_REPO_ROOT)} | features: {only} | langs: {langs}")

    missing: list[str] = []
    jobs = build_jobs(only, langs, missing)
    stats = {f: Stats() for f in FEATURES}
    for line in missing:
        feature = line.split(" ")[0]
        if feature in stats:
            stats[feature].missing += 1
    if "plant_doctor" in only:
        print("NOTE: demo_inputs.json has no rain_mm_48h; 0.0 is passed (adds no rain, not part of the key).")

    todo: list[Job] = []
    for job in jobs:
        stats[job.feature].planned += 1
        if job.is_recorded() and not args.force:
            stats[job.feature].skipped += 1
        else:
            todo.append(job)

    if args.dry_run:
        print(f"\n{'#':>3} {'phase':>5} {'feature':<14} {'item':<14} {'lang':<4} {'key':<12} status")
        for i, job in enumerate(jobs, 1):
            status = "EXISTS (skip)" if job not in todo else "LIVE CALL"
            print(f"{i:>3} {job.phase:>5} {job.feature:<14} {job.item_id:<14} {job.lang:<4} {job.key[:10]:<12} {status}")
        planned_live = min(len(todo), args.max_calls)
        print(f"\nplanned live calls: {planned_live} (todo {len(todo)}, --max-calls {args.max_calls}); network used: none")
        _print_summary(stats, 0, missing, todo[args.max_calls:])
        return 0

    # Live, in-process only.
    config.AI_MODE = "live"
    config.AI_TIMEOUT_S = max(int(config.AI_TIMEOUT_S), args.timeout)
    live_calls = 0
    consecutive_failures = 0
    left: list[Job] = []
    try:
        for index, job in enumerate(todo):
            if live_calls >= args.max_calls:
                left = todo[index:]
                print(f"--max-calls {args.max_calls} reached")
                break
            if consecutive_failures >= MAX_CONSECUTIVE_FAILURES:
                left = todo[index:]
                print(f"stopping: {MAX_CONSECUTIVE_FAILURES} consecutive failures")
                break
            s = stats[job.feature]
            live_calls += 1
            started = time.monotonic()
            try:
                out = _run_job(job)
            except Exception as exc:  # noqa: BLE001
                s.failed += 1
                consecutive_failures += 1
                print(f"[{live_calls:>3}] FAIL {job.feature}:{job.item_id}:{job.lang} -> {_safe_error_text(exc)[:160]}")
                continue
            seconds = time.monotonic() - started
            saved = job.is_recorded()
            if getattr(out, "is_fallback", False) or not saved:
                s.failed += 1
                consecutive_failures += 1
                print(f"[{live_calls:>3}] FAIL {job.feature}:{job.item_id}:{job.lang} -> not saved (fallback)")
                continue
            if job.feature == "risk":
                raw = fallback.load_cached("risk", job.key, ra._RiskRunOut)
                texts = [raw.headline, raw.sms_text, *raw.action_steps] if raw is not None else []
                if any(_DIGIT_RE.search(t) or RAW_MM_PATTERN.search(t) for t in texts):
                    # A recorded risk file must carry placeholders only; drop it (re-run retries).
                    job.path.unlink(missing_ok=True)
                    s.failed += 1
                    s.notes["FAIL model digits/mm (file removed)"] += 1
                    print(f"[{live_calls:>3}] FAIL risk:{job.item_id}:{job.lang} -> model digits/mm, file removed")
                    continue
            consecutive_failures = 0
            ok, note = job.check(out)
            s.recorded += 1
            if not ok:
                s.notes[f"FAIL {note}"] += 1
            elif note:
                s.notes[note.split(" (")[0]] += 1
            print(f"[{live_calls:>3}] {'OK  ' if ok else 'CHECK-FAIL'} {job.feature}:{job.item_id}:{job.lang} "
                  f"({seconds:.1f}s) {note}")
    except KeyboardInterrupt:
        print("\ninterrupted: files already written are complete (atomic writes)")
        _print_summary(stats, live_calls, missing, [j for j in todo if not j.is_recorded()])
        return 130
    _print_summary(stats, live_calls, missing, left)
    return 0


if __name__ == "__main__":
    sys.exit(main())
