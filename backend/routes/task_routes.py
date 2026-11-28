from flask import Blueprint, jsonify, request

from backend.database import get_db_connection
from backend.utils.auth import get_student_id, login_required
from backend.utils.db import db_cursor
from backend.utils.responses import error_response
from backend.utils.serialization import json_safe
from backend.utils.validation import clean_text, json_object, valid_date


tasks_bp = Blueprint("tasks", __name__, url_prefix="/tasks")
PRIORITIES = {"high", "medium", "low"}
STATUSES = {"pending", "completed"}


@tasks_bp.get("")
@login_required
def list_tasks():
    status = request.args.get("status")
    if status is not None and status not in STATUSES:
        return error_response("status must be pending or completed.", 400)
    query = "SELECT id, title, description, priority, due_date, status, created_at, updated_at FROM tasks WHERE student_id = %s"
    parameters = [get_student_id()]
    if status:
        query += " AND status = %s"
        parameters.append(status)
    query += " ORDER BY due_date, created_at DESC"
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(query, tuple(parameters))
            tasks = cursor.fetchall()
    return jsonify({"data": json_safe(tasks)})


def _validated_task(payload, *, partial=False):
    values = {}
    for field, maximum in (("title", 180), ("description", 5000)):
        if partial and field not in payload:
            continue
        raw = payload.get(field, "")
        if field == "description" and raw is None:
            raw = ""
        value = clean_text(raw, maximum=maximum, required=field == "title")
        if value is None:
            return None, f"{field} is required and must be at most {maximum} characters." if field == "title" else "description must be a string of at most 5000 characters."
        values[field] = value or None
    if not partial or "priority" in payload:
        priority = payload.get("priority", "medium")
        if not isinstance(priority, str) or priority.lower() not in PRIORITIES:
            return None, "priority must be high, medium, or low."
        values["priority"] = priority.lower()
    if not partial or "due_date" in payload:
        due_date = payload.get("due_date")
        if not valid_date(due_date):
            return None, "due_date must use YYYY-MM-DD format."
        values["due_date"] = due_date
    if "status" in payload:
        status = payload["status"]
        if not isinstance(status, str) or status.lower() not in STATUSES:
            return None, "status must be pending or completed."
        values["status"] = status.lower()
    return values, None


@tasks_bp.post("")
@login_required
def create_task():
    payload = json_object()
    if payload is None:
        return error_response("A JSON request body is required.", 400)
    values, error = _validated_task(payload)
    if error:
        return error_response(error, 400)
    with get_db_connection() as connection:
        with db_cursor(connection) as cursor:
            cursor.execute(
                "INSERT INTO tasks (student_id, title, description, priority, due_date, status) VALUES (%s, %s, %s, %s, %s, %s)",
                (
                    get_student_id(), values["title"], values["description"],
                    values["priority"], values["due_date"], values.get("status", "pending"),
                ),
            )
            task_id = cursor.lastrowid
        connection.commit()
    return jsonify({"data": {"id": task_id, **values}}), 201


@tasks_bp.get("/<int:task_id>")
@login_required
def get_task(task_id):
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(
                "SELECT id, title, description, priority, due_date, status, created_at, updated_at FROM tasks WHERE id = %s AND student_id = %s",
                (task_id, get_student_id()),
            )
            task = cursor.fetchone()
    if not task:
        return error_response("Task not found.", 404)
    return jsonify({"data": json_safe(task)})


@tasks_bp.route("/<int:task_id>", methods=["PUT", "PATCH"])
@login_required
def update_task(task_id):
    payload = json_object()
    if payload is None:
        return error_response("A JSON request body is required.", 400)
    values, error = _validated_task(payload, partial=request.method == "PATCH")
    if error:
        return error_response(error, 400)
    if not values:
        return error_response("At least one task field must be provided.", 400)
    assignments = ", ".join(f"{field} = %s" for field in values)
    parameters = list(values.values()) + [task_id, get_student_id()]
    with get_db_connection() as connection:
        with db_cursor(connection) as cursor:
            cursor.execute(
                f"UPDATE tasks SET {assignments} WHERE id = %s AND student_id = %s",
                tuple(parameters),
            )
            if cursor.rowcount == 0:
                cursor.execute("SELECT id FROM tasks WHERE id = %s AND student_id = %s", (task_id, get_student_id()))
                exists = cursor.fetchone()
                if not exists:
                    return error_response("Task not found.", 404)
        connection.commit()
    return jsonify({"data": {"id": task_id, **values}})


@tasks_bp.patch("/<int:task_id>/status")
@login_required
def set_task_status(task_id):
    payload = json_object()
    status = payload.get("status") if payload else None
    if not isinstance(status, str) or status.lower() not in STATUSES:
        return error_response("status must be pending or completed.", 400)
    with get_db_connection() as connection:
        with db_cursor(connection) as cursor:
            cursor.execute(
                "UPDATE tasks SET status = %s WHERE id = %s AND student_id = %s",
                (status.lower(), task_id, get_student_id()),
            )
            if cursor.rowcount == 0:
                cursor.execute("SELECT id FROM tasks WHERE id = %s AND student_id = %s", (task_id, get_student_id()))
                if not cursor.fetchone():
                    return error_response("Task not found.", 404)
        connection.commit()
    return jsonify({"data": {"id": task_id, "status": status.lower()}})


@tasks_bp.delete("/<int:task_id>")
@login_required
def delete_task(task_id):
    with get_db_connection() as connection:
        with db_cursor(connection) as cursor:
            cursor.execute("DELETE FROM tasks WHERE id = %s AND student_id = %s", (task_id, get_student_id()))
            if cursor.rowcount == 0:
                return error_response("Task not found.", 404)
        connection.commit()
    return "", 204
