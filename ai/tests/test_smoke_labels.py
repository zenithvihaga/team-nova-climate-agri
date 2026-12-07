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
