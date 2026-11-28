from flask import Blueprint, jsonify, request

from backend.database import get_db_connection
from backend.utils.auth import get_student_id, login_required
from backend.utils.db import db_cursor
from backend.utils.responses import error_response
from backend.utils.serialization import json_safe
from backend.utils.validation import bounded_number, clean_text, json_object, valid_date


planner_bp = Blueprint("planner", __name__, url_prefix="/planner")
STATUSES = {"pending", "completed"}


def _validated_session(payload, *, partial=False):
    values = {}
    for field, maximum in (("subject", 120), ("topic", 180), ("goal", 5000)):
        if partial and field not in payload:
            continue
        raw = payload.get(field, "")
        if field == "goal" and raw is None:
            raw = ""
        value = clean_text(raw, maximum=maximum, required=field != "goal")
        if value is None:
            return None, f"{field} is required and must be at most {maximum} characters."
        values[field] = value or None
    if not partial or "study_date" in payload:
        study_date = payload.get("study_date")
        if not valid_date(study_date):
            return None, "study_date must use YYYY-MM-DD format."
        values["study_date"] = study_date
    if not partial or "duration_hours" in payload:
        duration = bounded_number(payload.get("duration_hours"), minimum=0.25, maximum=24)
        if duration is None:
            return None, "duration_hours must be between 0.25 and 24."
        values["duration_hours"] = duration
    if "status" in payload:
        status = payload["status"]
        if not isinstance(status, str) or status.lower() not in STATUSES:
            return None, "status must be pending or completed."
        values["status"] = status.lower()
    return values, None


@planner_bp.get("")
@login_required
def list_sessions():
    status = request.args.get("status")
    if status is not None and status not in STATUSES:
        return error_response("status must be pending or completed.", 400)
    query = "SELECT id, subject, topic, study_date, duration_hours, goal, status, created_at, updated_at FROM study_plans WHERE student_id = %s"
    parameters = [get_student_id()]
    if status:
        query += " AND status = %s"
        parameters.append(status)
    query += " ORDER BY study_date, created_at DESC"
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(query, tuple(parameters))
            sessions = cursor.fetchall()
    return jsonify({"data": json_safe(sessions)})


@planner_bp.post("")
@login_required
def create_session():
    payload = json_object()
    if payload is None:
        return error_response("A JSON request body is required.", 400)
    values, error = _validated_session(payload)
    if error:
        return error_response(error, 400)
    with get_db_connection() as connection:
        with db_cursor(connection) as cursor:
            cursor.execute(
                "INSERT INTO study_plans (student_id, subject, topic, study_date, duration_hours, goal, status) VALUES (%s, %s, %s, %s, %s, %s, %s)",
                (
                    get_student_id(), values["subject"], values["topic"], values["study_date"],
                    values["duration_hours"], values["goal"], values.get("status", "pending"),
                ),
            )
            session_id = cursor.lastrowid
        connection.commit()
    return jsonify({"data": {"id": session_id, **values}}), 201


@planner_bp.get("/<int:session_id>")
@login_required
def get_session(session_id):
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(
                "SELECT id, subject, topic, study_date, duration_hours, goal, status, created_at, updated_at FROM study_plans WHERE id = %s AND student_id = %s",
                (session_id, get_student_id()),
            )
            session_record = cursor.fetchone()
    if not session_record:
        return error_response("Study session not found.", 404)
    return jsonify({"data": json_safe(session_record)})


@planner_bp.route("/<int:session_id>", methods=["PUT", "PATCH"])
@login_required
def update_session(session_id):
    payload = json_object()
    if payload is None:
        return error_response("A JSON request body is required.", 400)
    values, error = _validated_session(payload, partial=request.method == "PATCH")
    if error:
        return error_response(error, 400)
    if not values:
        return error_response("At least one study-session field must be provided.", 400)
    assignments = ", ".join(f"{field} = %s" for field in values)
    with get_db_connection() as connection:
        with db_cursor(connection) as cursor:
            cursor.execute(
                f"UPDATE study_plans SET {assignments} WHERE id = %s AND student_id = %s",
                tuple(list(values.values()) + [session_id, get_student_id()]),
            )
            if cursor.rowcount == 0:
                cursor.execute("SELECT id FROM study_plans WHERE id = %s AND student_id = %s", (session_id, get_student_id()))
                if not cursor.fetchone():
                    return error_response("Study session not found.", 404)
        connection.commit()
    return jsonify({"data": {"id": session_id, **values}})


@planner_bp.delete("/<int:session_id>")
@login_required
def delete_session(session_id):
    with get_db_connection() as connection:
        with db_cursor(connection) as cursor:
            cursor.execute(
                "DELETE FROM study_plans WHERE id = %s AND student_id = %s",
                (session_id, get_student_id()),
            )
            if cursor.rowcount == 0:
                return error_response("Study session not found.", 404)
        connection.commit()
    return "", 204
