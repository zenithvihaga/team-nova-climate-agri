"""Offline checks for run_smoke.py LABELS.md parsing (no Gemini calls)."""

from __future__ import annotations

from pathlib import Path

import pytest

import run_smoke
from run_smoke import ImageLabel, _leaf_crop, _load_labels, _parse_label_lines, _soil_matches

_IMAGES_DIR = Path(__file__).resolve().parents[2] / "data" / "test_images"

EXPECTED = {
    "leaf_01": ImageLabel("paddy_blast", "paddy"),
    "leaf_02": ImageLabel("paddy_bacterial_leaf_blight", "paddy"),
    "leaf_03": ImageLabel("chilli_leaf_curl", "chilli"),
    "leaf_04": ImageLabel("chilli_anthracnose", "chilli"),
    "leaf_05": ImageLabel("tomato_late_blight", "tomato"),
    "leaf_06": ImageLabel("tomato_bacterial_wilt", "tomato"),
    "leaf_07": ImageLabel("potato_late_blight", "potato"),
    "leaf_08": ImageLabel("carrot_leaf_blight", "carrot"),
    "soil_01": ImageLabel("reddish_brown_earth", None),
    "soil_02": ImageLabel("alluvial", None),
    "soil_03": ImageLabel("red_yellow_podzolic", None),
}


@pytest.mark.skipif(not (_IMAGES_DIR / "LABELS.md").is_file(), reason="data/test_images not synced")
def test_real_labels_md_parses_all_11() -> None:
    assert _load_labels(_IMAGES_DIR) == EXPECTED


def test_parenthetical_and_backtick_ids() -> None:
    lines = [
        "| Filename | Crop (`crop_id`) | Expected Disease (`disease_id`) | Notes |",
        "| :--- | :--- | :--- | :--- |",
        "| `leaf_01.jpg` | Paddy (paddy) | Rice Blast (`paddy_blast`) | x |",
        "| leaf_02.jpg | `chilli` | chilli_leaf_curl | y |",
    ]
    assert _parse_label_lines(lines) == {
        "leaf_01": ImageLabel("paddy_blast", "paddy"),
        "leaf_02": ImageLabel("chilli_leaf_curl", "chilli"),
    }


def test_legacy_pipe_lines_still_work() -> None:
    labels = _parse_label_lines(["leaf_01.jpg | paddy_blast", "soil_02.jpg | alluvial"])
    assert labels == {
        "leaf_01": ImageLabel("paddy_blast"),
        "soil_02": ImageLabel("alluvial"),
    }
    assert _leaf_crop(labels["leaf_01"], 1) == "paddy"


def test_human_names_without_ids_are_skipped() -> None:
    lines = [
        "| Filename | Crop | Expected Disease Label |",
        "| `leaf_01.jpg` | Rice | Rice Blast |",
    ]
    assert _parse_label_lines(lines) == {}


def test_leaf_crop_falls_back_to_synthetic_rotation() -> None:
    assert _leaf_crop(None, 2) == run_smoke.SYNTHETIC_CROPS[1]


@pytest.mark.parametrize(
    ("expected", "got", "ok"),
    [
        ("alluvial", "loamy_alluvial", True),
        ("reddish_brown_earth", "reddish_brown_earth", True),
        ("reddish_brown_earth", "lateritic", False),
        ("red_yellow_podzolic", "clay_loam", False),
        ("alluvial", "", False),
    ],
)
def test_soil_matches(expected: str, got: str, ok: bool) -> None:
    assert _soil_matches(expected, got) is ok


class _Model:
    def __init__(self, name: str) -> None:
        self.name = name


class _FakeModels:
    def __init__(self, names: list[str] | None, get_ok: bool) -> None:
        self._names = names
        self._get_ok = get_ok

    def list(self) -> list[_Model]:
        if self._names is None:
            raise RuntimeError("list not supported")
        return [_Model(n) for n in self._names]

    def get(self, model: str) -> _Model:
        if not self._get_ok:
            raise RuntimeError("get failed")
        return _Model(f"publishers/google/models/{model}")


def _preflight_with(
    monkeypatch: pytest.MonkeyPatch, *, vertex: bool, names: list[str] | None, get_ok: bool
) -> tuple[bool, str]:
    from concurrent.futures import ThreadPoolExecutor
    from types import SimpleNamespace

    from nova_ai import config

    monkeypatch.setattr(config, "GOOGLE_GENAI_USE_VERTEXAI", vertex)
    monkeypatch.setattr(config, "GEMINI_MODEL", "gemini-3.5-flash")
    fake = SimpleNamespace(models=_FakeModels(names, get_ok))
    monkeypatch.setattr(run_smoke, "get_client", lambda: fake)
    with ThreadPoolExecutor(max_workers=1) as executor:
        return run_smoke._preflight(executor)


def test_preflight_api_key_mode_is_strict(monkeypatch: pytest.MonkeyPatch) -> None:
    ok, note = _preflight_with(monkeypatch, vertex=False, names=["models/gemini-2.0"], get_ok=True)
    assert ok is False and "NO" in note
    ok, _ = _preflight_with(monkeypatch, vertex=False, names=["models/gemini-3.5-flash"], get_ok=False)
    assert ok is True


def test_preflight_vertex_uses_models_get(monkeypatch: pytest.MonkeyPatch) -> None:
    ok, note = _preflight_with(monkeypatch, vertex=True, names=None, get_ok=True)
    assert ok is True and "models.get" in note


def test_preflight_vertex_never_blocks_live_checks(monkeypatch: pytest.MonkeyPatch) -> None:
    ok, note = _preflight_with(monkeypatch, vertex=True, names=None, get_ok=False)
    assert ok is True and "relying on live checks" in note
