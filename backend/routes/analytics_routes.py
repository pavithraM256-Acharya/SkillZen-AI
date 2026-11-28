from datetime import date

from flask import Blueprint, jsonify, request

from backend.database import get_db_connection
from backend.utils.auth import get_student_id, login_required
from backend.utils.db import db_cursor
from backend.utils.responses import error_response
from backend.utils.serialization import json_safe


analytics_bp = Blueprint("analytics", __name__, url_prefix="/analytics")


def _dashboard_stats(cursor, student_id):
    cursor.execute(
        """
        SELECT COUNT(*) AS total,
               COALESCE(SUM(status = 'completed'), 0) AS completed,
               COALESCE(SUM(status = 'pending'), 0) AS pending
        FROM tasks WHERE student_id = %s
        """,
        (student_id,),
    )
    tasks = cursor.fetchone()
    cursor.execute(
        """
        SELECT COUNT(*) AS total,
               COALESCE(SUM(status = 'completed'), 0) AS completed,
               COALESCE(SUM(CASE WHEN status = 'completed' THEN duration_hours ELSE 0 END), 0) AS completed_hours,
               COALESCE(SUM(duration_hours), 0) AS planned_hours
        FROM study_plans WHERE student_id = %s
        """,
        (student_id,),
    )
    study = cursor.fetchone()
    cursor.execute(
        """
        SELECT COUNT(*) AS total, COALESCE(AVG(progress), 0) AS average_progress
        FROM student_skills WHERE student_id = %s
        """,
        (student_id,),
    )
    skills = cursor.fetchone()
    cursor.execute("SELECT COUNT(*) AS total FROM internships WHERE student_id = %s", (student_id,))
    internships = cursor.fetchone()
    cursor.execute(
        """
        SELECT COUNT(*) AS total, COALESCE(AVG(progress), 0) AS average_progress
        FROM placement_preparation WHERE student_id = %s
        """,
        (student_id,),
    )
    placement = cursor.fetchone()
    total_tasks = int(tasks["total"])
    completed_tasks = int(tasks["completed"])
    return {
        "tasks": {
            "total": total_tasks,
            "completed": completed_tasks,
            "pending": int(tasks["pending"]),
            "completion_rate": round(completed_tasks / total_tasks * 100) if total_tasks else 0,
        },
        "study": {
            "sessions": int(study["total"]),
            "completed_sessions": int(study["completed"]),
            "completed_hours": study["completed_hours"],
            "planned_hours": study["planned_hours"],
        },
        "skills": {
            "total": int(skills["total"]),
            "average_progress": round(float(skills["average_progress"])),
        },
        "internships": {"total": int(internships["total"])},
        "placement": {
            "records": int(placement["total"]),
            "average_progress": round(float(placement["average_progress"])),
        },
    }


@analytics_bp.get("/dashboard")
@login_required
def dashboard_stats():
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            stats = _dashboard_stats(cursor, get_student_id())
    return jsonify({"data": json_safe(stats)})


@analytics_bp.get("/progress")
@login_required
def progress_history():
    try:
        days = int(request.args.get("days", "30"))
    except ValueError:
        return error_response("days must be an integer from 1 to 365.", 400)
    if days < 1 or days > 365:
        return error_response("days must be an integer from 1 to 365.", 400)
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(
                """
                SELECT metric_key, metric_value, snapshot_date
                FROM progress_tracking
                WHERE student_id = %s AND snapshot_date >= DATE_SUB(CURRENT_DATE(), INTERVAL %s DAY)
                ORDER BY snapshot_date, metric_key
                """,
                (get_student_id(), days),
            )
            history = cursor.fetchall()
    return jsonify({"data": json_safe(history)})


@analytics_bp.post("/snapshot")
@login_required
def create_progress_snapshot():
    student_id = get_student_id()
    snapshot_date = date.today()
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            stats = _dashboard_stats(cursor, student_id)
        values = (
            ("tasks_completed", stats["tasks"]["completed"]),
            ("tasks_pending", stats["tasks"]["pending"]),
            ("study_hours_completed", stats["study"]["completed_hours"]),
            ("skills_average_progress", stats["skills"]["average_progress"]),
            ("placement_average_progress", stats["placement"]["average_progress"]),
        )
        with db_cursor(connection) as cursor:
            cursor.executemany(
                """
                INSERT INTO progress_tracking (student_id, metric_key, metric_value, snapshot_date)
                VALUES (%s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE metric_value = VALUES(metric_value)
                """,
                [(student_id, key, value, snapshot_date) for key, value in values],
            )
        connection.commit()
    return jsonify({"data": {"snapshot_date": snapshot_date.isoformat(), "metrics_saved": len(values)}}), 201
