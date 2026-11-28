import json

from flask import Blueprint, jsonify

from backend.database import get_db_connection
from backend.utils.auth import get_student_id, login_required
from backend.utils.db import db_cursor
from backend.utils.responses import error_response
from backend.utils.serialization import json_safe
from backend.utils.validation import clean_text, json_object


profile_bp = Blueprint("profile", __name__, url_prefix="/profile")
PROFILE_FIELDS = {
    "college": 180,
    "degree": 120,
    "department": 120,
    "semester": 40,
    "study_time": 120,
    "career_goal": 255,
}


def _string_list(value, field_name):
    if not isinstance(value, list) or len(value) > 50:
        return None
    result = []
    for item in value:
        cleaned = clean_text(item, maximum=100, required=True)
        if not cleaned:
            return None
        result.append(cleaned)
    return result


@profile_bp.get("")
@login_required
def get_profile():
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(
                """
                SELECT s.id, s.name, s.email, p.college, p.degree, p.department,
                       p.semester, p.study_time, p.career_goal,
                       p.technical_skills, p.interests
                FROM students s
                LEFT JOIN student_profiles p ON p.student_id = s.id
                WHERE s.id = %s
                """,
                (get_student_id(),),
            )
            profile = cursor.fetchone()
    if not profile:
        return error_response("Student profile not found.", 404)
    for key in ("technical_skills", "interests"):
        value = profile.get(key)
        if isinstance(value, str):
            try:
                profile[key] = json.loads(value)
            except json.JSONDecodeError:
                profile[key] = []
        elif value is None:
            profile[key] = []
    return jsonify({"data": json_safe(profile)})


@profile_bp.post("")
@profile_bp.put("")
@login_required
def save_profile():
    payload = json_object()
    if payload is None:
        return error_response("A JSON request body is required.", 400)
    name = clean_text(payload.get("name"), maximum=120, required=True)
    if not name:
        return error_response("A student name is required.", 400)

    fields = {}
    for key, maximum in PROFILE_FIELDS.items():
        raw_value = payload.get(key, "")
        if raw_value is None:
            raw_value = ""
        value = clean_text(raw_value, maximum=maximum)
        if value is None:
            return error_response(f"{key} must be a string of at most {maximum} characters.", 400)
        fields[key] = value or None

    skills = _string_list(payload.get("technical_skills", []), "technical_skills")
    interests = _string_list(payload.get("interests", []), "interests")
    if skills is None or interests is None:
        return error_response("Technical skills and interests must be arrays of short strings.", 400)

    with get_db_connection() as connection:
        with db_cursor(connection) as cursor:
            cursor.execute("UPDATE students SET name = %s WHERE id = %s", (name, get_student_id()))
            cursor.execute(
                """
                INSERT INTO student_profiles
                  (student_id, college, degree, department, semester, study_time,
                   career_goal, technical_skills, interests)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE
                  college = VALUES(college), degree = VALUES(degree),
                  department = VALUES(department), semester = VALUES(semester),
                  study_time = VALUES(study_time), career_goal = VALUES(career_goal),
                  technical_skills = VALUES(technical_skills), interests = VALUES(interests)
                """,
                (
                    get_student_id(),
                    fields["college"],
                    fields["degree"],
                    fields["department"],
                    fields["semester"],
                    fields["study_time"],
                    fields["career_goal"],
                    json.dumps(skills),
                    json.dumps(interests),
                ),
            )
        connection.commit()
    return jsonify({"data": {"message": "Profile saved."}})
