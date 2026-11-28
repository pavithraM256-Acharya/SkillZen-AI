from flask import Blueprint, jsonify, request

from backend.database import get_db_connection
from backend.utils.auth import get_student_id, login_required
from backend.utils.db import db_cursor
from backend.utils.responses import error_response
from backend.utils.serialization import json_safe
from backend.utils.validation import clean_text, json_object, valid_date


internships_bp = Blueprint("internships", __name__, url_prefix="/internships")
STATUSES = {"applied", "shortlisted", "interview", "selected", "rejected"}


def _validated_internship(payload, *, partial=False):
    values = {}
    fields = (
        ("company", 180, True),
        ("role", 180, True),
        ("eligibility", 3000, False),
    )
    for field, maximum, required in fields:
        if partial and field not in payload:
            continue
        raw = payload.get(field, "")
        if field == "eligibility" and raw is None:
            raw = ""
        value = clean_text(raw, maximum=maximum, required=required)
        if value is None:
            return None, f"{field} is required and must be at most {maximum} characters."
        values[field] = value or None
    for field in ("application_date", "deadline"):
        if partial and field not in payload:
            continue
        value = payload.get(field)
        if not valid_date(value, optional=field == "deadline"):
            return None, f"{field} must use YYYY-MM-DD format."
        values[field] = value or None
    if not partial or "status" in payload:
        status = payload.get("status", "applied")
        if not isinstance(status, str) or status.lower() not in STATUSES:
            return None, "status must be applied, shortlisted, interview, selected, or rejected."
        values["status"] = status.lower()
    return values, None


@internships_bp.get("")
@login_required
def list_internships():
    status = request.args.get("status")
    if status is not None and status not in STATUSES:
        return error_response("Invalid internship status.", 400)
    query = "SELECT id, company, role, eligibility, application_date, deadline, status, created_at, updated_at FROM internships WHERE student_id = %s"
    parameters = [get_student_id()]
    if status:
        query += " AND status = %s"
        parameters.append(status)
    query += " ORDER BY application_date DESC, created_at DESC"
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(query, tuple(parameters))
            internships = cursor.fetchall()
    return jsonify({"data": json_safe(internships)})


@internships_bp.post("")
@login_required
def create_internship():
    payload = json_object()
    if payload is None:
        return error_response("A JSON request body is required.", 400)
    values, error = _validated_internship(payload)
    if error:
        return error_response(error, 400)
    with get_db_connection() as connection:
        with db_cursor(connection) as cursor:
            cursor.execute(
                """
                INSERT INTO internships
                  (student_id, company, role, eligibility, application_date, deadline, status)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    get_student_id(), values["company"], values["role"], values["eligibility"],
                    values["application_date"], values["deadline"], values["status"],
                ),
            )
            internship_id = cursor.lastrowid
        connection.commit()
    return jsonify({"data": {"id": internship_id, **values}}), 201


@internships_bp.route("/<int:internship_id>", methods=["PUT", "PATCH"])
@login_required
def update_internship(internship_id):
    payload = json_object()
    if payload is None:
        return error_response("A JSON request body is required.", 400)
    values, error = _validated_internship(payload, partial=request.method == "PATCH")
    if error:
        return error_response(error, 400)
    if not values:
        return error_response("At least one internship field must be provided.", 400)
    assignments = ", ".join(f"{field} = %s" for field in values)
    with get_db_connection() as connection:
        with db_cursor(connection) as cursor:
            cursor.execute(
                f"UPDATE internships SET {assignments} WHERE id = %s AND student_id = %s",
                tuple(list(values.values()) + [internship_id, get_student_id()]),
            )
            if cursor.rowcount == 0:
                cursor.execute("SELECT id FROM internships WHERE id = %s AND student_id = %s", (internship_id, get_student_id()))
                if not cursor.fetchone():
                    return error_response("Internship record not found.", 404)
        connection.commit()
    return jsonify({"data": {"id": internship_id, **values}})


@internships_bp.delete("/<int:internship_id>")
@login_required
def delete_internship(internship_id):
    with get_db_connection() as connection:
        with db_cursor(connection) as cursor:
            cursor.execute(
                "DELETE FROM internships WHERE id = %s AND student_id = %s",
                (internship_id, get_student_id()),
            )
            if cursor.rowcount == 0:
                return error_response("Internship record not found.", 404)
        connection.commit()
    return "", 204
