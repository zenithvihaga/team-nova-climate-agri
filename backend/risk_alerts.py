"""Deterministic plain-language risk alert text (si / ta / en).

Used for automatic SMS and as the offline explanation of a computed risk. The
text carries no rainfall units, no probability figure and no reply instruction:
two-way SMS is a labelled simulation, so nobody is asked to reply.
"""

from __future__ import annotations

from . import risk
from .sms import validate_message

_TIMED = {
    "flood": {
        "si": "Team Nova: පැය {eta}කින් පමණ ගංවතුර අවදානමක්. බීජ හා පොහොර උස් තැනකට ගන්න.",
        "ta": "Team Nova: சுமார் {eta} மணிநேரத்தில் வெள்ள அபாயம். விதை, உரத்தை உயரத்தில் வையுங்கள்.",
        "en": "Team Nova: High flood risk in about {eta} hours. Move seed and fertilizer to high ground. Ask your Agriculture Instructor.",
    },
    "heavy_rain": {
        "si": "Team Nova: පැය {eta}කින් පමණ තද වැසි අවදානමක්. කාණු පිරිසිදු කරන්න, පොහොර නොයොදන්න.",
        "ta": "Team Nova: சுமார் {eta} மணிநேரத்தில் கனமழை அபாயம். வடிகால் துப்புரவு செய்து, உரமிடாதீர்.",
        "en": "Team Nova: Heavy rain risk in about {eta} hours. Clear drains and pause fertilizer. Ask your Agriculture Instructor.",
    },
    "drought": {
        "si": "Team Nova: වියළි කාලගුණ අවදානමක්. උදේ හවස පමණක් ජලය දෙන්න, පස වසුන් කරන්න.",
        "ta": "Team Nova: வறட்சி அபாயம். காலை, மாலை மட்டும் நீர் பாய்ச்சி, மண்ணை மூடாக்கு செய்யுங்கள்.",
        "en": "Team Nova: Dry weather risk. Water only morning and evening and mulch the soil. Ask your Agriculture Instructor.",
    },
}


def message(assessment: risk.RiskAssessment, lang: str) -> tuple[str, dict]:
    """(text, sms info) for a computed assessment, or RiskUnavailable."""
    if assessment.status != risk.STATUS_COMPUTED or assessment.hazard not in _TIMED:
        raise risk.RiskUnavailable("no computed hazard to describe")
    template = _TIMED[assessment.hazard].get(lang)
    if template is None:
        raise risk.RiskUnavailable("unsupported language")
    if "{eta}" in template and assessment.eta_hours is None:
        raise risk.RiskUnavailable("arrival time is unknown")
    return validate_message(template.format(eta=assessment.eta_hours))
