"""Universal Crop Explorer (Core #8): verified data guide or grounded web guide.

Verified path: the crop name resolves (exact normalized match) to one of the
5 core crops; the guide is built only from data/crops.json and data/diseases.json
with no model call and no cache call.

Unverified path: a dedicated ADK agent (``crop_search_agent``) whose only tool
is the built-in ``google_search``. Sources come only from the response
``grounding_metadata`` (never from model text), and the result always has
``verified=False``. The call runs through ``run_with_fallback("crop_explorer")``.
"""

from __future__ import annotations

import asyncio
import logging
import re
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from typing import Any

from .. import config
from ..client import run_with_fallback
from ..prompts import CROP_SEARCH_INSTRUCTION
from ..schemas import CropExplorerOut, LanguageCode
from ..tools.data_tools import get_ds_info, list_diseases, load_crops
from ..validation import require_ds_id, require_lang

logger = logging.getLogger("nova_ai.crop_explorer")

FEATURE = "crop_explorer"
SEARCH_AGENT_NAME = "crop_search_agent"
MAX_CROP_NAME_CHARS = 100
_APP_NAME = "nova_crop_search"
_USER_ID = "nova"

# Aliases the data files lack (crops.json only has name_si/name_ta/name_en).
_EXTRA_ALIASES: dict[str, str] = {
    "rice": "paddy",
    "වී": "paddy",
    "நெல்": "paddy",
    "chili": "chilli",
    "මිරිස්": "chilli",
    "மிளகாய்": "chilli",
    "තක්කාලි": "tomato",
    "தக்காளி": "tomato",
    "කැරට්": "carrot",
    "கேரட்": "carrot",
    "අර්තාපල්": "potato",
    "உருளைக்கிழங்கு": "potato",
}

_SEASONS: dict[str, dict[LanguageCode, str]] = {
    "yala": {"si": "යල", "ta": "யால", "en": "Yala"},
    "maha": {"si": "මහ", "ta": "மகா", "en": "Maha"},
}
_LEVELS: dict[str, dict[LanguageCode, str]] = {
    "high": {"si": "ඉහළ", "ta": "அதிகம்", "en": "high"},
    "medium": {"si": "මධ්‍යම", "ta": "நடுத்தரம்", "en": "medium"},
    "low": {"si": "අඩු", "ta": "குறைவு", "en": "low"},
}
_SOILS: dict[str, dict[LanguageCode, str]] = {
    "alluvial": {"si": "ඇලුවියල් පස", "ta": "வண்டல் மண்", "en": "alluvial soil"},
    "reddish_brown_earth": {"si": "රතු දුඹුරු පස", "ta": "செம்பழுப்பு மண்", "en": "reddish brown earth"},
    "red_yellow_podzolic": {
        "si": "රතු කහ පොඩ්සොලික් පස",
        "ta": "செம்மஞ்சள் பொட்சோலிக் மண்",
        "en": "red-yellow podzolic soil",
    },
    "low_humic_gley": {"si": "අඩු හියුමික් ග්ලේ පස", "ta": "குறை மட்கு கிளே மண்", "en": "low humic gley soil"},
    "sandy_loam": {"si": "වැලි ලෝම පස", "ta": "மணல் இருமண்", "en": "sandy loam"},
    "deep_sandy_loam": {"si": "ගැඹුරු වැලි ලෝම පස", "ta": "ஆழமான மணல் இருமண்", "en": "deep sandy loam"},
    "non_calcic_brown": {
        "si": "කැල්සියම් රහිත දුඹුරු පස",
        "ta": "சுண்ணாம்பற்ற பழுப்பு மண்",
        "en": "non-calcic brown soil",
    },
    "well_drained_loam": {
        "si": "ජලය හොඳින් බැසයන ලෝම පස",
        "ta": "நல்ல வடிகால் உள்ள இருமண்",
        "en": "well-drained loam",
    },
}

_TEXT: dict[LanguageCode, dict[str, str]] = {
    "si": {
        "seasons": "වගා කන්නය — {v}.",
        "soils": "සුදුසු පස — {v}.",
        "water": "ජල අවශ්‍යතාව — {v}.",
        "days": "අස්වැන්න නෙළීමට දින {v} ක් පමණ ගතවේ.",
        "flood": "ගංවතුරට සංවේදීතාව — {v}.",
        "diseases": "සුලභ රෝග — {v}.",
        "local_main": "ප්‍රාදේශීය සටහන ({ds}): මෙය මෙම ප්‍රදේශයේ ප්‍රධාන බෝගයකි; සාමාන්‍ය පස — {soil}.",
        "local_other": "ප්‍රාදේශීය සටහන ({ds}): මෙය මෙම ප්‍රදේශයේ ප්‍රධාන බෝගයක් නොවේ; සාමාන්‍ය පස — {soil}.",
        "advice": "ඕනෑම රසායනයක් භාවිතයට පෙර ප්‍රාදේශීය කෘෂිකර්ම උපදේශක හමුවන්න.",
    },
    "ta": {
        "seasons": "பயிரிடும் பருவம் — {v}.",
        "soils": "ஏற்ற மண் — {v}.",
        "water": "நீர் தேவை — {v}.",
        "days": "அறுவடைக்கு சுமார் {v} நாட்கள் ஆகும்.",
        "flood": "வெள்ள பாதிப்பு உணர்திறன் — {v}.",
        "diseases": "பொதுவான நோய்கள் — {v}.",
        "local_main": "உள்ளூர் குறிப்பு ({ds}): இது இப்பகுதியின் முக்கிய பயிர்; வழக்கமான மண் — {soil}.",
        "local_other": "உள்ளூர் குறிப்பு ({ds}): இது இப்பகுதியின் முக்கிய பயிர் அல்ல; வழக்கமான மண் — {soil}.",
        "advice": "எந்த இரசாயனத்தையும் பயன்படுத்தும் முன் உள்ளூர் விவசாய போதனாசிரியரை அணுகவும்.",
    },
    "en": {
        "seasons": "Growing season: {v}.",
        "soils": "Suitable soils: {v}.",
        "water": "Water need: {v}.",
        "days": "Harvest in about {v} days.",
        "flood": "Flood sensitivity: {v}.",
        "diseases": "Common diseases: {v}.",
        "local_main": "Local note ({ds}): this is a main crop here; typical soil is {soil}.",
        "local_other": "Local note ({ds}): this is not a main crop here; typical soil is {soil}.",
        "advice": "Before using any chemical, consult your local Agriculture Instructor.",
    },
}

_CONTROL_RE = re.compile(r"[\x00-\x1f\x7f-\x9f]")
_SEPARATOR_RE = re.compile(r"[\s_\-]+")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?।])\s+|\n+")
_ABBREVIATION_DOT_RE = re.compile(r"(?i)\b(rs|no|approx|ca)\.\s*(?=\d)")
# Model sentences carrying prices, percentages, doses, areas or yields are dropped.
_UNSAFE_NUMBER_RE = re.compile(
    r"(?:\brs\.?|\blkr\b|\brupees?\b|රු\.?|ரூ\.?|\$)\s*\d"
    r"|\d[\d,.]*\s*(?:rs\b|lkr\b|rupees?\b)"
    r"|\d\s*%|\bper\s?cent\b|ප්‍රතිශත|சதவீத"
    r"|\d[\d,.]*\s*(?:ml|l|g|kg|mg|cc|ppm|tons?|tonnes?|acres?|ha|hectares?|bushels?)(?![A-Za-z])"
    r"|per\s+lit(?:re|er)|per\s+acre|per\s+hectare",
    re.IGNORECASE,
)


def _normalize_name(name: str) -> str:
    """NFC, casefold, and collapse spaces/underscores/hyphens for exact alias matching."""
    text = unicodedata.normalize("NFC", name).casefold()
    return _SEPARATOR_RE.sub(" ", text).strip()


def _clean_display_name(name: str) -> str:
    """NFC, strip control chars and angle brackets, collapse whitespace."""
    text = _CONTROL_RE.sub(" ", unicodedata.normalize("NFC", name))
    text = text.replace("<", " ").replace(">", " ")
    return " ".join(text.split())


def _alias_index(crops: list[dict[str, Any]]) -> dict[str, str]:
    """Map normalized ids/names/aliases to crop_id (data first, then constants)."""
    index: dict[str, str] = {}
    for crop in crops:
        crop_id = crop.get("crop_id")
        if not isinstance(crop_id, str) or not crop_id.strip():
            continue
        names: list[str] = [crop_id]
        for field in ("name_en", "name_si", "name_ta"):
            value = crop.get(field)
            if isinstance(value, str) and value.strip():
                names.append(value)
                # "Paddy (Rice)" -> "Paddy" and "Rice".
                head, _, rest = value.partition("(")
                names.append(head)
                if rest:
                    names.append(rest.rstrip(") "))
        aliases = crop.get("aliases")
        if isinstance(aliases, list):
            names.extend(a for a in aliases if isinstance(a, str))
        for name in names:
            key = _normalize_name(name)
            if key:
                index.setdefault(key, crop_id.strip().lower())
    known = set(index.values())
    for alias, crop_id in _EXTRA_ALIASES.items():
        if crop_id in known:
            index.setdefault(_normalize_name(alias), crop_id)
    return index


def resolve_crop_id(name: str) -> str | None:
    """Return the verified crop_id for an exact normalized name/alias match, else None."""
    if not isinstance(name, str):
        return None
    return _alias_index(load_crops()).get(_normalize_name(name))


def _label(table: dict[str, dict[LanguageCode, str]], key: Any, lang: LanguageCode) -> str:
    entry = table.get(str(key))
    if entry:
        return entry[lang]
    return str(key).replace("_", " ")


def _localized(entry: dict[str, Any], lang: LanguageCode) -> str:
    """name_<lang>, then name_en, then name; '' if none."""
    for field in (f"name_{lang}", "name_en", "name"):
        value = entry.get(field)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return ""


def _verified_guide(crop: dict[str, Any], ds: dict[str, Any] | None, lang: LanguageCode) -> str:
    """Compose a guide purely from data fields (no model text)."""
    text = _TEXT[lang]
    parts: list[str] = [f"{_localized(crop, lang) or crop.get('crop_id', '')}:"]
    seasons = [s for s in crop.get("seasons") or [] if isinstance(s, str)]
    if seasons:
        parts.append(text["seasons"].format(v=", ".join(_label(_SEASONS, s, lang) for s in seasons)))
    soils = [s for s in crop.get("soil_types") or [] if isinstance(s, str)]
    if soils:
        parts.append(text["soils"].format(v=", ".join(_label(_SOILS, s, lang) for s in soils)))
    if crop.get("water_need"):
        parts.append(text["water"].format(v=_label(_LEVELS, crop["water_need"], lang)))
    days = crop.get("days_to_harvest")
    if isinstance(days, int) and not isinstance(days, bool) and days > 0:
        parts.append(text["days"].format(v=days))
    if crop.get("flood_sensitivity"):
        parts.append(text["flood"].format(v=_label(_LEVELS, crop["flood_sensitivity"], lang)))

    diseases = list_diseases(str(crop.get("crop_id", "")))
    if diseases.get("status") == "ok":
        names = [_localized(d, lang) for d in diseases["diseases"]]
        names = [n for n in names if n]
        if names:
            parts.append(text["diseases"].format(v=", ".join(names)))

    if ds is not None:
        main = {str(c).lower() for c in ds.get("main_crops") or []}
        key = "local_main" if str(crop.get("crop_id", "")).lower() in main else "local_other"
        ds_name = _localized(ds, lang) or ds.get("ds_id", "")
        soil = _label(_SOILS, ds.get("soil_type", ""), lang) if ds.get("soil_type") else "-"
        parts.append(text[key].format(ds=ds_name, soil=soil))

    parts.append(text["advice"])
    return " ".join(parts)


def _data_sources(crop: dict[str, Any]) -> list[str]:
    source = crop.get("source")
    return [source.strip()] if isinstance(source, str) and source.strip() else []


def _safe_guide_text(text: str) -> str:
    """Drop model sentences that carry prices, percentages, doses or areas."""
    clean = _CONTROL_RE.sub(" ", unicodedata.normalize("NFC", text or ""))
    clean = _ABBREVIATION_DOT_RE.sub(r"\1 ", clean)  # "Rs. 500" must stay one sentence
    sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(clean) if s and s.strip()]
    kept = [s for s in sentences if not _UNSAFE_NUMBER_RE.search(s)]
    return " ".join(" ".join(kept).split())


def _sources_from_metadata(metadata: Any) -> list[dict[str, str]]:
    """Extract {"uri", "title"} from grounding_metadata.grounding_chunks[*].web."""
    found: list[dict[str, str]] = []
    for chunk in getattr(metadata, "grounding_chunks", None) or []:
        web = getattr(chunk, "web", None)
        uri = getattr(web, "uri", None)
        if isinstance(uri, str) and uri.strip():
            title = getattr(web, "title", None)
            found.append({"uri": uri.strip(), "title": title.strip() if isinstance(title, str) else ""})
    return found


def _dedupe_sources(sources: list[dict[str, Any]]) -> list[str]:
    """Unique source URIs in first-seen order (Vertex redirect URIs kept as-is)."""
    seen: list[str] = []
    for item in sources:
        uri = item.get("uri") if isinstance(item, dict) else None
        if isinstance(uri, str) and uri.strip() and uri.strip() not in seen:
            seen.append(uri.strip())
    return seen


def build_crop_search_agent() -> Any:
    """Build the ADK search agent: tools=[google_search] only, no output_schema.

    Construction is offline: no network call and no credentials are needed.
    The model id comes only from ``config.GEMINI_MODEL``.
    """
    from google.adk.agents import LlmAgent
    from google.adk.tools import google_search

    return LlmAgent(
        name=SEARCH_AGENT_NAME,
        model=config.GEMINI_MODEL,
        description="Searches the web for a practical growing guide for crops Team Nova has not verified.",
        instruction=CROP_SEARCH_INSTRUCTION,
        tools=[google_search],
    )


@lru_cache(maxsize=1)
def get_crop_search_agent() -> Any:
    """Cached ``crop_search_agent`` (call ``get_crop_search_agent.cache_clear()`` in tests)."""
    return build_crop_search_agent()


def _search_timeout_s() -> float:
    """Whole search run cap: configured timeout x 2 (ADK retries once) + slack."""
    return float(config.AI_TIMEOUT_S) * 2 + 5


async def _search_async(query: str) -> tuple[str, list[dict[str, str]]]:
    from google.adk.runners import Runner
    from google.adk.sessions import InMemorySessionService
    from google.genai import types

    runner = Runner(
        app_name=_APP_NAME,
        agent=get_crop_search_agent(),
        session_service=InMemorySessionService(),
    )
    texts: list[str] = []
    sources: list[dict[str, str]] = []
    try:
        session = await runner.session_service.create_session(app_name=_APP_NAME, user_id=_USER_ID)
        message = types.Content(role="user", parts=[types.Part(text=query)])

        async def _consume() -> None:
            async for event in runner.run_async(
                user_id=_USER_ID, session_id=session.id, new_message=message
            ):
                sources.extend(_sources_from_metadata(getattr(event, "grounding_metadata", None)))
                if getattr(event, "partial", False):
                    continue
                content = getattr(event, "content", None)
                for part in getattr(content, "parts", None) or []:
                    text = getattr(part, "text", None)
                    if isinstance(text, str) and text.strip() and not getattr(part, "thought", False):
                        texts.append(text.strip())

        await asyncio.wait_for(_consume(), timeout=_search_timeout_s())
    finally:
        await runner.close()
    return "\n".join(texts), sources


def _run_search_agent(query: str, lang: str) -> tuple[str, list[dict]]:
    """Run ``crop_search_agent`` once; return (text, sources from grounding metadata).

    Works for sync callers (``asyncio.run``) and inside a running event loop such
    as FastAPI (the run moves to a worker thread with its own loop).
    """
    del lang  # the language is already part of the query text
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(_search_async(query))
    with ThreadPoolExecutor(max_workers=1) as executor:
        return executor.submit(asyncio.run, _search_async(query)).result()


def _search_query(display_name: str, ds: dict[str, Any] | None, lang: LanguageCode) -> str:
    lines = [f"lang: {lang}", f"<crop_name>{display_name}</crop_name>"]
    if ds is not None:
        lines.append(f"Farmer region: {ds.get('name_en', '')}, {ds.get('district', '')} district, Sri Lanka.")
    lines.append("Write the growing guide for this crop for Sri Lankan smallholders.")
    return "\n".join(lines)


def crop_cache_payload(name: str, lang: LanguageCode) -> dict[str, str]:
    """Stable cache-key payload: NFC + casefold + collapsed-space crop name + lang.

    ds_id is not part of the key (the API request carries only crop_name and lang).
    """
    return {"crop_name": _normalize_name(_clean_display_name(name)), "lang": lang}


def explore_crop(name: str, ds_id: str | None = None, lang: LanguageCode = "si") -> CropExplorerOut:
    """Return a crop growing guide: verified from data, else grounded web search.

    Raises ValueError for invalid caller input (lang, ds_id, empty or too long name).
    """
    require_lang(lang)
    if not isinstance(name, str):
        raise ValueError("name must be a string")
    display_name = _clean_display_name(name)
    if not display_name:
        raise ValueError("name must not be empty")
    if len(display_name) > MAX_CROP_NAME_CHARS:
        raise ValueError(f"name must be at most {MAX_CROP_NAME_CHARS} characters")
    ds: dict[str, Any] | None = None
    if ds_id is not None:
        ds_id = require_ds_id(ds_id.strip().upper() if isinstance(ds_id, str) else ds_id)
        info = get_ds_info(ds_id)
        ds = info["ds"] if info.get("status") == "ok" else None

    crop_id = resolve_crop_id(display_name)
    if crop_id is not None:
        crop = next(c for c in load_crops() if str(c.get("crop_id", "")).lower() == crop_id)
        return CropExplorerOut(
            crop=crop_id,
            verified=True,
            guide=_verified_guide(crop, ds, lang),
            sources=_data_sources(crop),
            is_fallback=False,
        )

    payload = crop_cache_payload(display_name, lang)
    query = _search_query(display_name, ds, lang)

    def _live_call() -> CropExplorerOut:
        text, raw_sources = _run_search_agent(query, lang)
        guide = _safe_guide_text(text)
        if not guide:
            raise ValueError("crop search returned no usable guide text")
        return CropExplorerOut(
            crop=display_name,
            verified=False,
            guide=guide,
            sources=_dedupe_sources(raw_sources),
            is_fallback=False,
        )

    result = run_with_fallback(FEATURE, payload, CropExplorerOut, _live_call)
    # Never trust a cached/generic payload to claim verification or another crop name.
    return result.model_copy(update={"crop": display_name, "verified": False})


__all__ = [
    "explore_crop",
    "crop_cache_payload",
    "resolve_crop_id",
    "build_crop_search_agent",
    "get_crop_search_agent",
    "SEARCH_AGENT_NAME",
]
