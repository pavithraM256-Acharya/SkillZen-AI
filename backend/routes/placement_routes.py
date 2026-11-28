from flask import Blueprint, jsonify, request
from mysql.connector import IntegrityError

from backend.database import get_db_connection
from backend.utils.auth import get_student_id, login_required
from backend.utils.db import db_cursor
from backend.utils.responses import error_response
from backend.utils.serialization import json_safe
from backend.utils.validation import bounded_number, clean_text, json_object


placement_bp = Blueprint("placement", __name__, url_prefix="/placement")
PRACTICE_STATUSES = {"not_started", "in_progress", "completed"}


def _validated_record(payload, *, partial=False):
    values = {}
    for field, maximum, required in (("category", 120, True), ("topic", 180, False), ("notes", 5000, False)):
        if partial and field not in payload:
            continue
        raw = payload.get(field, "")
        if raw is None and not required:
            raw = ""
        value = clean_text(raw, maximum=maximum, required=required)
        if value is None:
            return None, f"{field} is required and must be at most {maximum} characters."
        values[field] = value or None if field != "topic" else value or ""
    if not partial or "progress" in payload:
        progress = bounded_number(payload.get("progress", 0), minimum=0, maximum=100)
        if progress is None:
            return None, "progress must be between 0 and 100."
        values["progress"] = progress
    if "practice_status" in payload:
        status = payload["practice_status"]
        if not isinstance(status, str) or status.lower() not in PRACTICE_STATUSES:
            return None, "practice_status must be not_started, in_progress, or completed."
        values["practice_status"] = status.lower()
    elif "progress" in values:
        progress = values["progress"]
        values["practice_status"] = "completed" if progress >= 100 else "in_progress" if progress > 0 else "not_started"
    return values, None


@placement_bp.get("")
@login_required
def list_records():
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(
                """
                SELECT id, category, topic, practice_status, progress, notes, created_at, updated_at
                FROM placement_preparation WHERE student_id = %s
                ORDER BY category, topic
                """,
                (get_student_id(),),
            )
            records = cursor.fetchall()
    return jsonify({"data": json_safe(records)})


@placement_bp.post("")
@login_required
def create_record():
    payload = json_object()
    if payload is None:
        return error_response("A JSON request body is required.", 400)
    values, error = _validated_record(payload)
    if error:
        return error_response(error, 400)
    try:
        with get_db_connection() as connection:
            with db_cursor(connection) as cursor:
                cursor.execute(
                    """
                    INSERT INTO placement_preparation
                      (student_id, category, topic, practice_status, progress, notes)
                    VALUES (%s, %s, %s, %s, %s, %s)
                    """,
                    (
                        get_student_id(), values["category"], values["topic"],
                        values["practice_status"], values["progress"], values["notes"],
                    ),
                )
                record_id = cursor.lastrowid
            connection.commit()
    except IntegrityError:
        return error_response("That placement topic is already being tracked.", 409)
    return jsonify({"data": {"id": record_id, **values}}), 201


@placement_bp.route("/<int:record_id>", methods=["PUT", "PATCH"])
@login_required
def update_record(record_id):
    payload = json_object()
    if payload is None:
        return error_response("A JSON request body is required.", 400)
    values, error = _validated_record(payload, partial=request.method == "PATCH")
    if error:
        return error_response(error, 400)
    if not values:
        return error_response("At least one placement field must be provided.", 400)
    assignments = ", ".join(f"{field} = %s" for field in values)
    try:
        with get_db_connection() as connection:
            with db_cursor(connection) as cursor:
                cursor.execute(
                    f"UPDATE placement_preparation SET {assignments} WHERE id = %s AND student_id = %s",
                    tuple(list(values.values()) + [record_id, get_student_id()]),
                )
                if cursor.rowcount == 0:
                    cursor.execute(
                        "SELECT id FROM placement_preparation WHERE id = %s AND student_id = %s",
                        (record_id, get_student_id()),
                    )
                    if not cursor.fetchone():
                        return error_response("Placement record not found.", 404)
            connection.commit()
    except IntegrityError:
        return error_response("That placement topic is already being tracked.", 409)
    return jsonify({"data": {"id": record_id, **values}})


@placement_bp.delete("/<int:record_id>")
@login_required
def delete_record(record_id):
    with get_db_connection() as connection:
        with db_cursor(connection) as cursor:
            cursor.execute(
                "DELETE FROM placement_preparation WHERE id = %s AND student_id = %s",
                (record_id, get_student_id()),
            )
            if cursor.rowcount == 0:
                return error_response("Placement record not found.", 404)
        connection.commit()
    return "", 204
