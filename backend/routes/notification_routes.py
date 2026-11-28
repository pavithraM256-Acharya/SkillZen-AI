from flask import Blueprint, jsonify, request

from backend.database import get_db_connection
from backend.utils.auth import get_student_id, login_required
from backend.utils.db import db_cursor
from backend.utils.responses import error_response
from backend.utils.serialization import json_safe


notifications_bp = Blueprint("notifications", __name__, url_prefix="/notifications")


def _insert_reminder(cursor, student_id, reminder_type, title, message, dedupe_key, task_id=None, plan_id=None):
    cursor.execute(
        """
        INSERT INTO notifications
          (student_id, type, title, message, dedupe_key, related_task_id, related_study_plan_id)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        ON DUPLICATE KEY UPDATE id = id
        """,
        (student_id, reminder_type, title, message, dedupe_key, task_id, plan_id),
    )
    return cursor.rowcount == 1


def generate_student_reminders(student_id: int) -> int:
    created = 0
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(
                """
                SELECT id, title, due_date, DATEDIFF(due_date, CURRENT_DATE()) AS days_until_due
                FROM tasks
                WHERE student_id = %s AND status = 'pending'
                  AND due_date <= DATE_ADD(CURRENT_DATE(), INTERVAL 3 DAY)
                """,
                (student_id,),
            )
            tasks = cursor.fetchall()
            for task in tasks:
                days_until_due = task["days_until_due"]
                if days_until_due > 0:
                    reminder_type = "upcoming_deadline"
                    when = "tomorrow" if days_until_due == 1 else f"in {days_until_due} days"
                    title = "Deadline coming up"
                    message = f'{task["title"]} is due {when}.'
                    key_prefix = "upcoming"
                elif days_until_due == 0:
                    reminder_type = "incomplete_task"
                    title = "Task still incomplete"
                    message = f'{task["title"]} is due today.'
                    key_prefix = "incomplete"
                else:
                    reminder_type = "overdue_task"
                    title = "Overdue task"
                    message = f'{task["title"]} was due {task["due_date"]}.'
                    key_prefix = "overdue"
                due_date = task["due_date"].isoformat()
                created += _insert_reminder(
                    cursor, student_id, reminder_type, title, message,
                    f"{key_prefix}:{task['id']}:{due_date}", task_id=task["id"],
                )

            cursor.execute(
                """
                SELECT id, subject, topic, study_date
                FROM study_plans
                WHERE student_id = %s AND status = 'pending' AND study_date = CURRENT_DATE()
                """,
                (student_id,),
            )
            sessions = cursor.fetchall()
            for study in sessions:
                created += _insert_reminder(
                    cursor, student_id, "study_session", "Study session today",
                    f"{study['subject']}: {study['topic']}",
                    f"study:{study['id']}:{study['study_date'].isoformat()}",
                    plan_id=study["id"],
                )
        connection.commit()
    return created


@notifications_bp.get("")
@login_required
def list_notifications():
    unread_only = request.args.get("unread_only", "false").lower()
    if unread_only not in {"true", "false"}:
        return error_response("unread_only must be true or false.", 400)
    try:
        limit = int(request.args.get("limit", "50"))
    except ValueError:
        return error_response("limit must be an integer from 1 to 100.", 400)
    if limit < 1 or limit > 100:
        return error_response("limit must be an integer from 1 to 100.", 400)

    query = """
        SELECT id, type, title, message, related_task_id, related_study_plan_id,
               is_read, created_at
        FROM notifications WHERE student_id = %s
    """
    parameters = [get_student_id()]
    if unread_only == "true":
        query += " AND is_read = FALSE"
    query += " ORDER BY created_at DESC LIMIT %s"
    parameters.append(limit)
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(query, tuple(parameters))
            notifications = cursor.fetchall()
    return jsonify({"data": json_safe(notifications)})


@notifications_bp.post("/generate-reminders")
@login_required
def generate_reminders():
    created = generate_student_reminders(get_student_id())
    return jsonify({"data": {"created": created}})


@notifications_bp.patch("/<int:notification_id>")
@login_required
def update_notification(notification_id):
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict) or not isinstance(payload.get("is_read"), bool):
        return error_response("is_read must be a boolean.", 400)
    with get_db_connection() as connection:
        with db_cursor(connection) as cursor:
            cursor.execute(
                "UPDATE notifications SET is_read = %s WHERE id = %s AND student_id = %s",
                (payload["is_read"], notification_id, get_student_id()),
            )
            if cursor.rowcount == 0:
                cursor.execute(
                    "SELECT id FROM notifications WHERE id = %s AND student_id = %s",
                    (notification_id, get_student_id()),
                )
                if not cursor.fetchone():
                    return error_response("Notification not found.", 404)
        connection.commit()
    return jsonify({"data": {"id": notification_id, "is_read": payload["is_read"]}})


@notifications_bp.patch("/read-all")
@login_required
def mark_all_read():
    with get_db_connection() as connection:
        with db_cursor(connection) as cursor:
            cursor.execute(
                "UPDATE notifications SET is_read = TRUE WHERE student_id = %s AND is_read = FALSE",
                (get_student_id(),),
            )
            updated_count = cursor.rowcount
        connection.commit()
    return jsonify({"data": {"updated": updated_count}})
