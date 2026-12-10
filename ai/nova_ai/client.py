"""Gemini client wrapper and resilient fallback execution engine."""

from __future__ import annotations

import logging
from typing import Any, Callable, Iterable, TypeVar

from google import genai
from google.genai import types
from pydantic import BaseModel

from . import config
from .fallback import cache_key, load_cached, load_generic_fallback, save_cached

T = TypeVar("T", bound=BaseModel)

logger = logging.getLogger("nova_ai.client")


def _safe_error_text(exc: BaseException) -> str:
    """Format an exception message without ever leaking GEMINI_API_KEY."""
    msg = f"{type(exc).__name__}: {exc}"
    api_key = config.GEMINI_API_KEY
    if api_key:
        msg = msg.replace(api_key, "[REDACTED]")
    return msg


def _is_quota_exhausted(exc: BaseException) -> bool:
    """True for HTTP 429 / RESOURCE_EXHAUSTED errors from the Gemini API."""
    if getattr(exc, "code", None) == 429:
        return True
    status = getattr(exc, "status", None)
    return isinstance(status, str) and status.upper() == "RESOURCE_EXHAUSTED"


def _detect_image_mime(data: bytes) -> str:
    """Detect common image MIME types from magic bytes."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image/webp"
    return "image/jpeg"


def _extract_lang(payload: Any) -> str:
    """Extract requested language code from payload if available."""
    if isinstance(payload, dict):
        lang = payload.get("lang")
        if lang in ("si", "ta", "en"):
            return lang
    elif isinstance(payload, BaseModel):
        lang = getattr(payload, "lang", None)
        if lang in ("si", "ta", "en"):
            return lang
    return "si"


def get_client() -> genai.Client:
    """Build a google.genai.Client: Vertex AI when enabled, else GEMINI_API_KEY."""
    if config.GOOGLE_GENAI_USE_VERTEXAI:
        project = (config.GOOGLE_CLOUD_PROJECT or "").strip()
        if not project:
            raise RuntimeError(
                "GOOGLE_CLOUD_PROJECT is empty while GOOGLE_GENAI_USE_VERTEXAI=true. "
                "Set it in .env or switch AI_MODE=cache."
            )
        return genai.Client(
            vertexai=True,
            project=project,
            location=(config.GOOGLE_CLOUD_LOCATION or "global").strip(),
            http_options=types.HttpOptions(timeout=int(config.AI_TIMEOUT_S * 1000)),
        )
    api_key = (config.GEMINI_API_KEY or "").strip()
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY is empty. Configure GEMINI_API_KEY in .env or switch AI_MODE=cache."
        )
    return genai.Client(vertexai=False, api_key=api_key)


def _build_contents(
    prompt: str,
    images: Iterable[bytes | tuple[bytes, str]] | None,
) -> list[Any]:
    """Assemble multimodal prompt contents for Gemini."""
    contents: list[Any] = [prompt]
    if images:
        for item in images:
            if isinstance(item, tuple):
                img_bytes, mime_type = item
            else:
                img_bytes = item
                mime_type = _detect_image_mime(img_bytes)
            contents.append(types.Part.from_bytes(data=img_bytes, mime_type=mime_type))
    return contents


def generate_json(
    prompt: str,
    schema: type[T],
    images: Iterable[bytes | tuple[bytes, str]] | None = None,
    system_instruction: str | None = None,
) -> T:
    """Call Gemini for structured JSON matching a Pydantic v2 schema with 1 retry."""
    client = get_client()
    contents = _build_contents(prompt, images)
    timeout_ms = int(config.AI_TIMEOUT_S * 1000)
    use_json_schema_dict = False
    last_exc: Exception | None = None

    for attempt in range(2):
        try:
            config_kwargs: dict[str, Any] = {
                "response_mime_type": "application/json",
                "http_options": types.HttpOptions(timeout=timeout_ms),
            }
            if system_instruction:
                config_kwargs["system_instruction"] = system_instruction

            if use_json_schema_dict:
                config_kwargs["response_json_schema"] = schema.model_json_schema()
            else:
                config_kwargs["response_schema"] = schema

            gen_config = types.GenerateContentConfig(**config_kwargs)
            response = client.models.generate_content(
                model=config.GEMINI_MODEL,
                contents=contents,
                config=gen_config,
            )
            raw_text = (getattr(response, "text", None) or "").strip()
            if not raw_text:
                raise ValueError("Gemini returned an empty response body.")
            return schema.model_validate_json(raw_text)
        except Exception as exc:
            last_exc = exc
            if not use_json_schema_dict:
                use_json_schema_dict = True
            logger.warning(
                "Gemini generate_json attempt %d failed (%s): %s",
                attempt + 1,
                config.GEMINI_MODEL,
                _safe_error_text(exc),
            )
            if _is_quota_exhausted(exc):
                # Retrying a 429 only burns more quota; fail fast so fallback runs.
                break

    assert last_exc is not None
    raise last_exc


def _save_cached_safely(feature: str, key: str, model_obj: BaseModel) -> None:
    """Persist to cache; a disk error is only logged so a valid live result is kept."""
    try:
        save_cached(feature, key, model_obj)
    except Exception as exc:
        logger.warning(
            "AI cache write failed for feature=%s (%s)",
            feature,
            _safe_error_text(exc),
        )


def run_with_fallback(
    feature: str,
    payload: Any,
    schema: type[T],
    live_call: Callable[[], T],
) -> T:
    """Execute live_call according to AI_MODE (cache | live | auto) with fallback."""
    mode = (config.AI_MODE or "auto").strip().lower()
    key = cache_key(feature, payload)
    lang = _extract_lang(payload)

    if mode == "cache":
        cached = load_cached(feature, key, schema)
        if cached is not None:
            return cached
        return load_generic_fallback(feature, schema, lang=lang)  # type: ignore[arg-type]

    if mode == "live":
        try:
            result = live_call()
            validated = (
                result
                if isinstance(result, schema)
                else schema.model_validate(result)
            )
            _save_cached_safely(feature, key, validated)
            return validated
        except Exception as exc:
            logger.error(
                "AI live mode call failed for feature=%s model=%s (%s)",
                feature,
                config.GEMINI_MODEL,
                _safe_error_text(exc),
            )
            raise

    # Default / "auto" mode: try live + save; on any error fall back to cached -> generic.
    try:
        result = live_call()
        validated = (
            result
            if isinstance(result, schema)
            else schema.model_validate(result)
        )
        _save_cached_safely(feature, key, validated)
        return validated
    except Exception as exc:
        logger.warning(
            "AI auto fallback triggered for feature=%s model=%s (%s)",
            feature,
            config.GEMINI_MODEL,
            _safe_error_text(exc),
        )
        cached = load_cached(feature, key, schema)
        if cached is not None:
            return cached
        return load_generic_fallback(feature, schema, lang=lang)  # type: ignore[arg-type]


__all__ = [
    "get_client",
    "generate_json",
    "run_with_fallback",
]
