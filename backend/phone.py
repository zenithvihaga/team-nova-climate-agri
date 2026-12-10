"""Canonical Sri Lankan mobile-number handling (QA007-C04 / QA-007 P1-D).

One module owns phone identity for every boundary: registration, login, demo
seeding and SMS recipient selection.  Before this existed, `auth.py` accepted any
9-15 digits and stored the string verbatim, so `0771234567`, `+94771234567` and
`94771234567` created three separate accounts for one physical number, and a
fixed line (`0112…`) or a foreign number (`+1…`) was accepted as a mobile.

Rules
-----
* Canonical form is E.164: ``+947XXXXXXXX`` (12 characters).
* Only cellular mobile numbers are accepted.  TRCSL's national numbering plan
  reserves the ``07`` national prefix for cellular mobile services, so the
  subscriber number must be ``7`` followed by eight digits.
* No carrier prefix list is hard-coded: every ``07X`` block is accepted, so a
  newly allocated block needs no code change (carrier-agnostic).
* Formatting is irrelevant: spaces, hyphens, dots, slashes and parentheses are
  removed before parsing.

A valid format proves only that the number *could* exist.  It proves nothing
about ownership, consent or delivery eligibility -- those are separate columns
checked in ``sms.py``.
"""

from __future__ import annotations

import re

#: Canonical country calling code.
COUNTRY_CODE = "94"
#: National trunk prefix, used in the local ``07XXXXXXXX`` rendering.
TRUNK_PREFIX = "0"
#: Cellular mobile leading digit of the subscriber number (TRCSL ``07`` block).
MOBILE_LEADING_DIGIT = "7"
#: Subscriber number length after the country code: 7 + 8 digits.
SUBSCRIBER_DIGITS = 9

CANONICAL_RE = re.compile(r"^\+947[0-9]{8}$")

_SEPARATORS_RE = re.compile(r"[\s\-.()/]")
_DIGITS_RE = re.compile(r"^[0-9]+$")

# Synthetic demo numbers published by M4 (data/WORKSPACE.md section 2 and
# sample_farmers.json: phone = +947000000 + two-digit farmer_id, currently 01-24).
# The whole +947000000xx block is treated as reserved: these are documentation
# placeholders, not numbers proven to be unassigned, so real delivery must never
# select one whatever an account's is_demo flag says.
_PLACEHOLDER_RE = re.compile(r"^\+947000000[0-9]{2}$")


class InvalidPhoneNumber(ValueError):
    """The supplied text is not a valid Sri Lankan mobile number."""


def normalize(raw: object) -> str:
    """Return ``raw`` as a canonical ``+947XXXXXXXX`` number.

    Accepts every ordinary rendering of one Sri Lankan mobile number:
    ``0771234567``, ``771234567``, ``+94771234567``, ``94771234567``,
    ``0094771234567``, with or without separators.

    Raises:
        InvalidPhoneNumber: the value is empty, non-numeric, a fixed line, a
            foreign number, or the wrong length.
    """
    if not isinstance(raw, str):
        raise InvalidPhoneNumber("phone must be a string")
    text = _SEPARATORS_RE.sub("", raw.strip())
    if not text:
        raise InvalidPhoneNumber("phone must not be blank")

    # Strip the international prefix in any of its three renderings.
    if text.startswith("+"):
        digits = text[1:]
    elif text.startswith("00"):
        digits = text[2:]
    else:
        digits = text
    if not _DIGITS_RE.match(digits):
        raise InvalidPhoneNumber("phone must contain digits only")

    if digits.startswith(COUNTRY_CODE) and len(digits) == len(COUNTRY_CODE) + SUBSCRIBER_DIGITS:
        subscriber = digits[len(COUNTRY_CODE):]
    elif digits.startswith(TRUNK_PREFIX) and len(digits) == 1 + SUBSCRIBER_DIGITS:
        # National format 07XXXXXXXX.
        subscriber = digits[1:]
    elif len(digits) == SUBSCRIBER_DIGITS:
        # Bare subscriber number 7XXXXXXXX.
        subscriber = digits
    else:
        raise InvalidPhoneNumber(
            "phone must be a Sri Lankan mobile number, e.g. 0771234567 or +94771234567"
        )

    if not subscriber.startswith(MOBILE_LEADING_DIGIT):
        raise InvalidPhoneNumber(
            "only Sri Lankan cellular mobile numbers (07x) can receive alerts"
        )
    return f"+{COUNTRY_CODE}{subscriber}"


def try_normalize(raw: object) -> str | None:
    """Return the canonical number, or None when ``raw`` is not a valid mobile."""
    try:
        return normalize(raw)
    except InvalidPhoneNumber:
        return None


def is_canonical(value: object) -> bool:
    """True when ``value`` is already stored in canonical E.164 form."""
    return isinstance(value, str) and bool(CANONICAL_RE.match(value))


def is_synthetic_placeholder(value: object) -> bool:
    """True for M4's synthetic demo numbers (+9470000000x).

    These are documentation placeholders. Nobody has proved they are unassigned,
    so they are blocked from real delivery regardless of account class.
    """
    return isinstance(value, str) and bool(_PLACEHOLDER_RE.match(value))


def national(value: str) -> str:
    """Render a canonical number in local ``07XXXXXXXX`` form, for display only."""
    if not is_canonical(value):
        raise InvalidPhoneNumber("value is not a canonical number")
    return TRUNK_PREFIX + value[len("+") + len(COUNTRY_CODE):]
