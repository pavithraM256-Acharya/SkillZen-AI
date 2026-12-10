from flask import Blueprint, jsonify, request
from mysql.connector import IntegrityError

from backend.database import get_db_connection
from backend.utils.auth import get_student_id, login_required
from backend.utils.db import db_cursor
from backend.utils.responses import error_response
from backend.utils.serialization import json_safe
from backend.utils.skill_catalog import (
    SKILL_CATALOG,
    SKILL_CATEGORIES,
    analyze_skill_gaps,
)
from backend.utils.validation import bounded_number, clean_text, json_object


skills_bp = Blueprint("skills", __name__, url_prefix="/skills")
PROFICIENCY_LEVELS = {"beginner", "intermediate", "advanced"}


def _validated_skill(payload, *, partial=False):
    values = {}
    for field, maximum in (("name", 120), ("category", 80), ("learning_goal", 255)):
        if partial and field not in payload:
            continue
        raw = payload.get(field, "")
        if field == "learning_goal" and raw is None:
            raw = ""
        value = clean_text(raw, maximum=maximum, required=field in {"name", "category"})
        if value is None:
            return None, f"{field} is required and must be at most {maximum} characters."
        values[field] = value or None

    if not partial or "progress" in payload:
        progress = bounded_number(payload.get("progress", 0), minimum=0, maximum=100)
        if progress is None:
            return None, "progress must be between 0 and 100."
        values["progress"] = progress
    if "proficiency" in payload:
        proficiency = payload["proficiency"]
        if not isinstance(proficiency, str) or proficiency.lower() not in PROFICIENCY_LEVELS:
            return None, "proficiency must be beginner, intermediate, or advanced."
        values["proficiency"] = proficiency.lower()
    elif "progress" in values:
        progress = values["progress"]
        values["proficiency"] = "advanced" if progress >= 80 else "intermediate" if progress >= 40 else "beginner"
    return values, None


def _get_or_create_skill(cursor, name, category):
    cursor.execute(
        """
        INSERT INTO skills (name, category) VALUES (%s, %s)
        ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)
        """,
        (name, category),
    )
    return cursor.lastrowid


@skills_bp.get("/explorer")
@login_required
def get_skill_explorer():
    student_id = get_student_id()
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(
                """
                SELECT p.career_goal
                FROM students s
                LEFT JOIN student_profiles p ON p.student_id = s.id
                WHERE s.id = %s
                """,
                (student_id,),
            )
            profile = cursor.fetchone() or {}
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(
                """
                SELECT s.name
                FROM student_skills ss
                JOIN skills s ON s.id = ss.skill_id
                WHERE ss.student_id = %s
                ORDER BY s.name
                """,
                (student_id,),
            )
            tracked_skills = cursor.fetchall()

    gap_analysis = analyze_skill_gaps(
        profile.get("career_goal"),
        [skill["name"] for skill in tracked_skills],
    )
    return jsonify(
        {
            "data": {
                "categories": list(SKILL_CATEGORIES),
                "skills": json_safe(SKILL_CATALOG),
                "gap_analysis": json_safe(gap_analysis),
            }
        }
    )


@skills_bp.get("")
@login_required
def list_skills():
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(
                """
                SELECT ss.id, s.name, s.category, ss.progress, ss.proficiency,
                       ss.learning_goal, ss.created_at, ss.updated_at
                FROM student_skills ss
                JOIN skills s ON s.id = ss.skill_id
                WHERE ss.student_id = %s
                ORDER BY s.name
                """,
                (get_student_id(),),
            )
            skills = cursor.fetchall()
    return jsonify({"data": json_safe(skills)})


@skills_bp.post("")
@login_required
def create_skill():
    payload = json_object()
    if payload is None:
        return error_response("A JSON request body is required.", 400)
    values, error = _validated_skill(payload)
    if error:
        return error_response(error, 400)
    try:
        with get_db_connection() as connection:
            with db_cursor(connection) as cursor:
                skill_id = _get_or_create_skill(cursor, values["name"], values["category"])
                cursor.execute(
                    """
                    INSERT INTO student_skills
                      (student_id, skill_id, progress, proficiency, learning_goal)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (
                        get_student_id(), skill_id, values["progress"],
                        values["proficiency"], values["learning_goal"],
                    ),
                )
                student_skill_id = cursor.lastrowid
            connection.commit()
    except IntegrityError:
        return error_response("This skill is already being tracked.", 409)
    return jsonify({"data": {"id": student_skill_id, **values}}), 201


@skills_bp.route("/<int:student_skill_id>", methods=["PUT", "PATCH"])
@login_required
def update_skill(student_skill_id):
    payload = json_object()
    if payload is None:
        return error_response("A JSON request body is required.", 400)
    values, error = _validated_skill(payload, partial=request.method == "PATCH")
    if error:
        return error_response(error, 400)
    if not values:
        return error_response("At least one skill field must be provided.", 400)
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(
                """
                SELECT ss.skill_id, s.name, s.category, ss.progress,
                       ss.proficiency, ss.learning_goal
                FROM student_skills ss
                JOIN skills s ON s.id = ss.skill_id
                WHERE ss.id = %s AND ss.student_id = %s
                """,
                (student_skill_id, get_student_id()),
            )
            existing = cursor.fetchone()
        if not existing:
            return error_response("Skill record not found.", 404)

        updated = {**existing, **values}
        with db_cursor(connection) as cursor:
            skill_id = _get_or_create_skill(cursor, updated["name"], updated["category"])
            cursor.execute(
                """
                UPDATE student_skills
                SET skill_id = %s, progress = %s, proficiency = %s, learning_goal = %s
                WHERE id = %s AND student_id = %s
                """,
                (
                    skill_id, updated["progress"], updated["proficiency"],
                    updated["learning_goal"], student_skill_id, get_student_id(),
                ),
            )
        connection.commit()
    return jsonify({"data": {"id": student_skill_id, **json_safe(updated)}})


@skills_bp.delete("/<int:student_skill_id>")
@login_required
def delete_skill(student_skill_id):
    with get_db_connection() as connection:
        with db_cursor(connection) as cursor:
            cursor.execute(
                "DELETE FROM student_skills WHERE id = %s AND student_id = %s",
                (student_skill_id, get_student_id()),
            )
            if cursor.rowcount == 0:
                return error_response("Skill record not found.", 404)
        connection.commit()
    return "", 204
