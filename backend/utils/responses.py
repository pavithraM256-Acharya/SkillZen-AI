from typing import Any

from flask import jsonify


def error_response(message: str, status: int):
    return jsonify({"error": message}), status


def success_response(data: Any, status: int = 200):
    return jsonify({"data": data}), status
