"""Offline unit tests for nova_ai config and Pydantic v2 schemas."""

from pathlib import Path

import pytest
from pydantic import ValidationError

from nova_ai import __version__, config
from nova_ai.schemas import (
    CropExplorerOut,
    CropOption,
    PlantDiagnosis,
    RiskAlertIn,
    RiskAlertOut,
    SoilCropPlan,
    TriageResult,
)


def test_package_metadata_and_config() -> None:
    """Verify package exports and non-secret config defaults."""
    assert __version__ == "0.1.0"
    assert config.AI_MODE in {"live", "cache", "auto"}
    assert isinstance(config.GEMINI_MODEL, str) and len(config.GEMINI_MODEL) > 0
    assert isinstance(config.AI_TIMEOUT_S, int) and config.AI_TIMEOUT_S > 0
    assert isinstance(config.NOVA_DATA_DIR, Path)


def test_all_schemas_valid() -> None:
    """Verify all seven locked schemas validate clean snake_case payloads."""
    alert_in = RiskAlertIn(
        ds_id="KAL-BUL",
        risk_pct=85,
        eta_hours=6,
        hazard="flash_flood",
        crops=["paddy", "chilli"],
    )
    assert alert_in.lang == "si"

    alert_out = RiskAlertOut(
        headline="High Flood Risk in Bulathsinhala",
        action_steps=[
            "Clear field drainage channels immediately.",
            "Move harvested paddy to high dry storage.",
            "Monitor official DS advisories closely.",
        ],
        sms_text="BULATHSINHALA FLOOD RISK 85% (6h). Clear drains & move grain now.",
        lang="en",
    )
    assert alert_out.is_fallback is False
    assert len(alert_out.sms_text) < 160

    diagnosis = PlantDiagnosis(
        disease_id="paddy_blast",
        name="Paddy Blast (Leaf & Neck Blast)",
        confidence=0.92,
        spray_now=False,
        rain_warning="Heavy rain expected within 4 hours; delay spraying.",
        treatment_steps=["Drain excess standing water", "Remove heavily infected leaves"],
    )
    assert diagnosis.spray_now is False

    option = CropOption(
        crop_id="paddy",
        suitability_pct=90,
        est_cost_rs=42000.0,
        reason="Short-duration variety suited to alluvial lowlands.",
    )
    soil_plan = SoilCropPlan(
        soil_type="alluvial",
        top_crops=[option],
        cost_plan={"seed": 12000.0, "fertilizer": 30000.0},
    )
    assert soil_plan.top_crops[0].crop_id == "paddy"

    explorer = CropExplorerOut(
        crop="paddy",
        verified=True,
        guide="Maintain bund heights and keep drainage outlets unobstructed.",
        sources=["Department of Agriculture Sri Lanka"],
    )
    assert explorer.verified is True

    triage = TriageResult(
        urgency="HIGH",
        reason="Submerged paddy field requiring immediate field inspection.",
        priority_score=95,
    )
    assert triage.urgency == "HIGH"


def test_risk_alert_out_enforces_sms_and_steps_constraints() -> None:
    """Verify SMS length (<160), no raw 'mm' units, and 3-step validation."""
    valid_steps = ["Step 1", "Step 2", "Step 3"]

    with pytest.raises(ValidationError):
        RiskAlertOut(
            headline="Alert",
            action_steps=valid_steps,
            sms_text="x" * 160,
            lang="en",
        )

    with pytest.raises(ValidationError):
        RiskAlertOut(
            headline="Alert",
            action_steps=valid_steps,
            sms_text="Heavy rain 150 mm expected in 6 hours.",
            lang="en",
        )

    with pytest.raises(ValidationError):
        RiskAlertOut(
            headline="Alert",
            action_steps=["Only one step"],
            sms_text="Immediate action needed for paddy fields.",
            lang="en",
        )


# ---------------------------------------------------------------------------
# Day-2 Batch 2: recorded cache + generic files (fully offline, AI_MODE=cache)
# ---------------------------------------------------------------------------

import json  # noqa: E402
import re  # noqa: E402
from typing import Any  # noqa: E402

from nova_ai import fallback  # noqa: E402
from nova_ai.agents import crop_explorer_agent as cea  # noqa: E402
from nova_ai.agents import plant_doctor_agent as pda  # noqa: E402
from nova_ai.agents import risk_agent as ra  # noqa: E402
from nova_ai.agents import soil_vision_agent as sva  # noqa: E402
from nova_ai.agents import triage_agent as ta  # noqa: E402
from nova_ai.schemas import RAW_MM_PATTERN  # noqa: E402

_PKG_CACHE_DIR = Path(fallback.__file__).resolve().parent / "cache"
_REPO_DATA_DIR = Path(__file__).resolve().parents[2] / "data"
_DEMO_FILE = _REPO_DATA_DIR / "demo_inputs.json"
_HASH_NAME_RE = re.compile(r"^[0-9a-f]{64}$")
_DIGIT_RE = re.compile(r"[0-9෦-෯௦-௯]")

# Schema each cache file is written with (the agent's private run schema).
CACHE_SCHEMAS: dict[str, type] = {
    "risk": ra._RiskRunOut,
    "plant_doctor": pda._PlantRunOut,
    "soil_vision": sva._SoilRunOut,
    "crop_explorer": CropExplorerOut,
    "triage": ta._TriageRunOut,
}


def _classify(path: Path) -> tuple[str, str] | None:
    """(feature, 'generic'|'recorded') by the naming used in fallback.py, else None."""
    if path.parent == _PKG_CACHE_DIR and path.name.startswith(fallback.GENERIC_FILE_PREFIX):
        feature = path.stem[len(fallback.GENERIC_FILE_PREFIX):]
        return (feature, "generic") if feature in CACHE_SCHEMAS else None
    if path.parent.parent == _PKG_CACHE_DIR and path.parent.name in CACHE_SCHEMAS and _HASH_NAME_RE.match(path.stem):
        return path.parent.name, "recorded"
    return None


def _all_cache_files() -> list[Path]:
    return sorted(_PKG_CACHE_DIR.rglob("*.json")) if _PKG_CACHE_DIR.is_dir() else []


def _recorded(feature: str | None = None) -> list[Path]:
    out = []
    for path in _all_cache_files():
        kind = _classify(path)
        if kind and kind[1] == "recorded" and (feature is None or kind[0] == feature):
            out.append(path)
    return out


def _demo() -> dict[str, Any]:
    if not _DEMO_FILE.is_file():
        pytest.skip("data/demo_inputs.json not synced")
    return json.loads(_DEMO_FILE.read_text(encoding="utf-8"))


@pytest.fixture()
def offline_cache(monkeypatch: pytest.MonkeyPatch) -> None:
    """Cache mode on the real package cache; every network seam raises if called."""

    def _no_network(*_: Any, **__: Any) -> Any:
        raise AssertionError("network seam called in cache mode")

    monkeypatch.setattr(config, "AI_MODE", "cache")
    monkeypatch.setattr(config, "NOVA_DATA_DIR", _REPO_DATA_DIR)
    monkeypatch.setattr(fallback, "_CACHE_DIR", _PKG_CACHE_DIR)
    for module in (ra, pda, sva, ta):
        monkeypatch.setattr(module, "generate_json", _no_network)
    monkeypatch.setattr(cea, "_run_search_agent", _no_network)
    from nova_ai import client

    monkeypatch.setattr(client, "get_client", _no_network)


def test_every_cache_file_parses_into_its_schema() -> None:
    for path in _all_cache_files():
        kind = _classify(path)
        assert kind is not None, f"unknown cache file name: {path.relative_to(_PKG_CACHE_DIR)}"
        feature, what = kind
        schema = CACHE_SCHEMAS[feature]
        if what == "recorded":
            obj = schema.model_validate_json(path.read_text(encoding="utf-8"))
            assert obj.is_fallback is False, f"fallback result recorded: {path.name}"
        else:
            data = json.loads(path.read_text(encoding="utf-8"))
            assert set(data) <= {"_note", "si", "ta", "en"} and {"si", "ta", "en"} <= set(data)
            for lang in ("si", "ta", "en"):
                schema.model_validate(data[lang])


def test_no_temp_files_left_in_cache() -> None:
    leftovers = [p for p in _PKG_CACHE_DIR.rglob("*.tmp")] if _PKG_CACHE_DIR.is_dir() else []
    assert leftovers == []


def test_recorded_triage_urgency_values() -> None:
    for path in _recorded("triage"):
        data = json.loads(path.read_text(encoding="utf-8"))
        assert data["urgency"] in {"HIGH", "MEDIUM", "LOW"}


def test_recorded_risk_files_are_safe() -> None:
    for path in _recorded("risk"):
        obj = ra._RiskRunOut.model_validate_json(path.read_text(encoding="utf-8"))
        for text in (obj.headline, obj.sms_text, *obj.action_steps):
            assert not RAW_MM_PATTERN.search(text), path.name
            assert not _DIGIT_RE.search(text), f"model-written digits in {path.name}"


@pytest.mark.parametrize("feature", list(CACHE_SCHEMAS))
def test_generic_files_exist_and_are_valid(feature: str) -> None:
    path = fallback.generic_file(feature)
    assert path.is_file(), f"missing {path.name}"
    data = json.loads(path.read_text(encoding="utf-8"))
    for lang in ("si", "ta", "en"):
        block = data[lang]
        CACHE_SCHEMAS[feature].model_validate(block)
        # Identical to the built-in last-resort copy in fallback.py.
        assert block == fallback._FEATURE_FALLBACKS[feature][lang]


def test_generic_content_rules() -> None:
    explorer = fallback.generic_file("crop_explorer").read_text(encoding="utf-8")
    assert "rice" not in explorer.casefold()
    for lang in ("si", "ta", "en"):
        crop = json.loads(explorer)[lang]
        assert crop["verified"] is False and crop["sources"] == []
        plant = fallback._PLANT_DOCTOR_GENERIC[lang]
        assert plant["disease_id"] == "unknown" and plant["confidence"] < 0.5
        assert fallback._TRIAGE_GENERIC[lang]["urgency"] == "MEDIUM"
        soil = fallback._SOIL_VISION_GENERIC[lang]
        assert soil["top_crops"] == [] and "cost_plan" not in soil
        risk = fallback._RISK_GENERIC[lang]
        for text in (risk["headline"], risk["sms_text"], *risk["action_steps"]):
            assert not _DIGIT_RE.search(text) and not RAW_MM_PATTERN.search(text)


@pytest.mark.parametrize("lang", ["si", "ta", "en"])
def test_generic_fallback_is_localized_end_to_end(offline_cache: None, monkeypatch: pytest.MonkeyPatch, tmp_path: Path, lang: str) -> None:
    monkeypatch.setattr(fallback, "_CACHE_DIR", tmp_path)  # empty -> generic
    out = ta.triage({"description": "Unknown damage", "lang": lang})
    assert out.is_fallback is True and out.urgency == "MEDIUM"
    assert out.reason == fallback._TRIAGE_GENERIC[lang]["reason"]
    crop = cea.explore_crop("Dragon fruit", lang=lang)
    assert crop.is_fallback is True and crop.sources == [] and crop.crop == "Dragon fruit"


def _require_recorded(feature: str) -> None:
    if not _recorded(feature):
        pytest.skip(f"no recorded {feature} files yet: run ai/scripts/record_cache.py")


def _image(rel: str) -> bytes:
    path = _REPO_DATA_DIR.parent / rel
    if not path.is_file():
        pytest.skip(f"MISSING input image {rel}")
    return path.read_bytes()


def test_demo_risk_hits_cache(offline_cache: None) -> None:
    _require_recorded("risk")
    for item in _demo()["risk_alerts"]:
        payload = ra.risk_cache_payload(item["ds_id"], item["risk_pct"], item["hazard"], item["crops"], item["lang"])
        key = fallback.cache_key("risk", payload)
        assert fallback.load_cached("risk", key, ra._RiskRunOut) is not None, (item["ds_id"], item["lang"])
        out = ra.explain_risk(item["ds_id"], item["risk_pct"], item["eta_hours"], item["hazard"], item["crops"], item["lang"])
        assert out.is_fallback is False
        assert str(item["risk_pct"]) in out.sms_text


def test_demo_plant_doctor_hits_cache(offline_cache: None) -> None:
    _require_recorded("plant_doctor")
    for item in _demo()["plant_doctor"]:
        image = _image(item["image_path"])
        key = fallback.cache_key("plant_doctor", pda.plant_cache_payload(image, item["crop_id"], item["lang"]))
        assert fallback.load_cached("plant_doctor", key, pda._PlantRunOut) is not None, item["id"]
        out = pda.diagnose(image, item["crop_id"], item["rain_48h_pct"], 0.0, item["lang"])
        assert out.is_fallback is False
        # Rain Guard recomputed from the CURRENT rain values after a cache hit.
        heavy = pda.diagnose(image, item["crop_id"], 100, 50.0, item["lang"])
        assert heavy.spray_now is False and heavy.rain_warning == pda._RAIN_WARNINGS[item["lang"]]


def test_demo_soil_vision_hits_cache(offline_cache: None) -> None:
    _require_recorded("soil_vision")
    for item in _demo()["soil_vision"]:
        image = _image(item["image_path"])
        key = fallback.cache_key("soil_vision", sva.soil_cache_payload(image, item["ds_id"], item["lang"]))
        assert fallback.load_cached("soil_vision", key, sva._SoilRunOut) is not None, item["id"]
        out = sva.plan_from_soil(image, item["budget_rs"], item["ds_id"], item["acres"], item["lang"])
        assert out.is_fallback is False
        # Costs follow the CURRENT acres after a cache hit.
        double = sva.plan_from_soil(image, item["budget_rs"], item["ds_id"], item["acres"] * 2, item["lang"])
        assert double.cost_plan["total_rs"] == pytest.approx(out.cost_plan["total_rs"] * 2)


def test_demo_crop_explorer_hits_cache(offline_cache: None) -> None:
    for item in _demo()["crop_explorer"]:
        out = cea.explore_crop(item["crop_name"], lang=item["lang"])
        if item["verified"]:
            assert out.verified is True and out.is_fallback is False  # no search, no cache
            continue
        _require_recorded("crop_explorer")
        key = fallback.cache_key("crop_explorer", cea.crop_cache_payload(item["crop_name"], item["lang"]))
        assert fallback.load_cached("crop_explorer", key, CropExplorerOut) is not None, item["id"]
        assert out.verified is False and out.is_fallback is False
        assert len(out.sources) >= 1, item["id"]


def test_dragon_fruit_has_sources(offline_cache: None) -> None:
    _require_recorded("crop_explorer")
    out = cea.explore_crop("Dragon fruit", lang="si")
    assert out.is_fallback is False and out.verified is False and len(out.sources) >= 1


def test_demo_triage_hits_cache_and_floor_holds(offline_cache: None) -> None:
    _require_recorded("triage")
    for item in _demo()["triage_reports"]:
        report = {k: item[k] for k in ("description", "crop_id", "acres_affected", "ds_id") if k in item}
        key = fallback.cache_key("triage", ta.triage_cache_payload(report))
        assert fallback.load_cached("triage", key, ta._TriageRunOut) is not None, item["id"]
        out = ta.triage(report)
        assert out.is_fallback is False
        floor = ta.urgency_floor(ta.sanitize_description(item["description"]), item.get("acres_affected"))
        if floor is not None:
            assert ta.URGENCY_RANK[out.urgency] >= ta.URGENCY_RANK[floor]


def test_cache_count_covers_demo_inputs() -> None:
    if not _recorded():
        pytest.skip("no recorded cache files yet: run ai/scripts/record_cache.py")
    demo = _demo()
    count = sum(len(demo.get(k, [])) for k in ("risk_alerts", "plant_doctor", "soil_vision", "crop_explorer", "triage_reports"))
    assert len(_all_cache_files()) >= count


def test_cache_dir_has_no_secrets_or_pii() -> None:
    patterns = {
        # Built from two parts so this test file itself never matches a key scan.
        "api key": re.compile("AI" + r"za[0-9A-Za-z_\-]{10,}"),
        "base64 blob": re.compile(r"[A-Za-z0-9+/]{200,}={0,2}"),
        # Drive paths like C:\ or C:/ (not the "s://" inside https://), or user homes.
        "windows path": re.compile(r"\b[A-Za-z]:[\\/](?!/)|\\Users\\|/Users/"),
        "phone": re.compile(r"\+94\d{9}"),
    }
    for path in _all_cache_files():
        text = path.read_text(encoding="utf-8")
        for name, pattern in patterns.items():
            assert not pattern.search(text), f"{name} in {path.name}"
