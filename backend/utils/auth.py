from functools import wraps
from typing import Callable, TypeVar, cast

from flask import jsonify, session


ViewFunction = TypeVar("ViewFunction", bound=Callable)


def login_required(view: ViewFunction) -> ViewFunction:
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not session.get("student_id"):
            return jsonify({"error": "Authentication required."}), 401
        return view(*args, **kwargs)

    return cast(ViewFunction, wrapped)


def get_student_id() -> int:
    return int(session["student_id"])
