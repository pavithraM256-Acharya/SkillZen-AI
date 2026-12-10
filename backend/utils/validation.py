import re
from datetime import date
from math import isfinite
from typing import Any


EMAIL_PATTERN = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def json_object() -> dict[str, Any] | None:
    from flask import request

    if not request.is_json:
        return None
    payload = request.get_json(silent=True)
    return payload if isinstance(payload, dict) else None


def valid_date(value: Any, *, optional: bool = False) -> bool:
    if optional and value in (None, ""):
        return True
    if not isinstance(value, str) or not re.fullmatch(
        r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value
    ):
        return False
    try:
        date.fromisoformat(value)
    except ValueError:
        return False
    return True


def clean_text(value: Any, *, maximum: int, required: bool = False) -> str | None:
    if not isinstance(value, str):
        return None
    cleaned = value.strip()
    if (required and not cleaned) or len(cleaned) > maximum:
        return None
    return cleaned


def bounded_number(value: Any, *, minimum: float, maximum: float) -> float | None:
    if isinstance(value, bool):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if not isfinite(number) or number < minimum or number > maximum:
        return None
    return number
