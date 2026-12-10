import json

from flask import Blueprint, jsonify, request
from mysql.connector import IntegrityError

from backend.database import get_db_connection
from backend.utils.auth import get_student_id, login_required
from backend.utils.db import db_cursor
from backend.utils.mock_tests import (
    MOCK_TEST_CATEGORIES,
    MOCK_TEST_DIFFICULTIES,
    MOCK_TEST_DURATIONS,
    build_mock_result,
    build_performance_summary,
    decode_json_column,
    public_mock_question,
    select_mock_questions,
    validate_mock_answers,
)
from backend.utils.placement_practice import (
    ANSWER_CHOICES,
    APTITUDE_CATEGORIES,
    CODING_QUESTIONS,
    DIFFICULTIES,
    INTERVIEW_CATEGORIES,
    INTERVIEW_QUESTIONS,
    INTERVIEW_TRACKS,
    PRACTICE_QUESTIONS,
    TECHNICAL_CATEGORIES,
    _public_question,
)
from backend.utils.responses import error_response
from backend.utils.serialization import json_safe
from backend.utils.validation import bounded_number, clean_text, json_object


placement_bp = Blueprint("placement", __name__, url_prefix="/placement")
PRACTICE_STATUSES = {"not_started", "in_progress", "completed"}
MOCK_ATTEMPT_SELECT = """
    SELECT id, test_category, difficulty, duration_seconds, total_questions,
           score, percentage, status, started_at, expires_at, submitted_at,
           question_snapshot, student_answers,
           GREATEST(
             0,
             TIMESTAMPDIFF(MICROSECOND, CURRENT_TIMESTAMP(6), expires_at) DIV 1000
           ) AS remaining_milliseconds,
           (status = 'in_progress' AND expires_at <= CURRENT_TIMESTAMP(6)) AS is_expired,
           GREATEST(
             0,
             LEAST(
               TIMESTAMPDIFF(
                 SECOND,
                 started_at,
                 COALESCE(submitted_at, LEAST(CURRENT_TIMESTAMP(6), expires_at))
               ),
               duration_seconds
             )
           ) AS time_taken_seconds
    FROM placement_mock_attempts
    WHERE id = %s AND student_id = %s
"""


def _mock_attempt_data(row):
    snapshot = decode_json_column(row["question_snapshot"])
    stored_answers = decode_json_column(row["student_answers"])
    status = row["status"]
    if status == "in_progress" and row["is_expired"]:
        status = "expired"
    answers = stored_answers or {}
    result = None
    questions = [public_mock_question(question) for question in snapshot]
    if status in {"completed", "expired"}:
        result = build_mock_result(
            snapshot,
            answers,
            status,
            int(row["time_taken_seconds"]),
        )
    score = result["score"] if result else int(row["score"])
    percentage = result["percentage"] if result else float(row["percentage"])
    return {
        "attempt_id": int(row["id"]),
        "test_category": row["test_category"],
        "difficulty": row["difficulty"],
        "duration_seconds": int(row["duration_seconds"]),
        "total_questions": int(row["total_questions"]),
        "score": score,
        "percentage": percentage,
        "status": status,
        "started_at": json_safe(row["started_at"]),
        "expires_at": json_safe(row["expires_at"]),
        "submitted_at": json_safe(row["submitted_at"]),
        "remaining_milliseconds": max(0, int(row["remaining_milliseconds"])),
        "questions": questions,
        "student_answers": answers,
        "result": result,
    }


def _mock_history_item(row):
    status = row["effective_status"]
    score = int(row["score"])
    percentage = float(row["percentage"])
    if status == "expired" and row["status"] == "in_progress":
        snapshot = decode_json_column(row["question_snapshot"])
        answers = decode_json_column(row["student_answers"]) or {}
        validated_answers = validate_mock_answers(
            snapshot,
            [
                {"question_id": question_id, "answer": answer}
                for question_id, answer in answers.items()
            ],
        )
        result = build_mock_result(
            snapshot,
            validated_answers,
            "expired",
            int(row["time_taken_seconds"]),
        )
        score = result["score"]
        percentage = result["percentage"]
    return {
        "attempt_id": int(row["id"]),
        "test_category": row["test_category"],
        "difficulty": row["difficulty"],
        "duration_seconds": int(row["duration_seconds"]),
        "total_questions": int(row["total_questions"]),
        "score": score,
        "percentage": percentage,
        "status": status,
        "started_at": json_safe(row["started_at"]),
        "completed_at": json_safe(
            row["submitted_at"] or (row["expires_at"] if status == "expired" else None)
        ),
    }


@placement_bp.post("/mock-tests/start")
@login_required
def start_mock_test():
    payload = json_object()
    if payload is None or set(payload) != {
        "test_category",
        "difficulty",
        "duration_seconds",
    }:
        return error_response(
            "Provide test_category, difficulty, and duration_seconds.",
            400,
        )
    category = payload["test_category"]
    difficulty = payload["difficulty"]
    duration_seconds = payload["duration_seconds"]
    if category not in MOCK_TEST_CATEGORIES:
        return error_response("test_category must be Aptitude, Technical, or Mixed.", 400)
    if difficulty not in MOCK_TEST_DIFFICULTIES:
        return error_response("difficulty must be Easy, Medium, or Hard.", 400)
    if (
        isinstance(duration_seconds, bool)
        or not isinstance(duration_seconds, int)
        or duration_seconds not in MOCK_TEST_DURATIONS
    ):
        return error_response("duration_seconds must be 300, 600, 900, or 1200.", 400)
    snapshot = select_mock_questions(category, difficulty)
    if not snapshot:
        return error_response("No questions are available for this test selection.", 400)
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(
                """
                INSERT INTO placement_mock_attempts
                  (student_id, test_category, difficulty, duration_seconds,
                   total_questions, score, percentage, status, started_at,
                   expires_at, question_snapshot)
                VALUES (%s, %s, %s, %s, %s, 0, 0, 'in_progress',
                        CURRENT_TIMESTAMP(6),
                        DATE_ADD(CURRENT_TIMESTAMP(6), INTERVAL %s SECOND),
                        %s)
                """,
                (
                    get_student_id(),
                    category,
                    difficulty,
                    duration_seconds,
                    len(snapshot),
                    duration_seconds,
                    json.dumps(snapshot, ensure_ascii=False),
                ),
            )
            attempt_id = cursor.lastrowid
            cursor.execute(
                MOCK_ATTEMPT_SELECT,
                (attempt_id, get_student_id()),
            )
            attempt = cursor.fetchone()
        connection.commit()
    return jsonify({"data": _mock_attempt_data(attempt)}), 201


@placement_bp.get("/mock-tests/<int:attempt_id>")
@placement_bp.get("/mock-tests/history/<int:attempt_id>")
@login_required
def get_mock_test(attempt_id):
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(MOCK_ATTEMPT_SELECT, (attempt_id, get_student_id()))
            attempt = cursor.fetchone()
    if not attempt:
        return error_response("Mock test attempt not found.", 404)
    return jsonify({"data": _mock_attempt_data(attempt)})


@placement_bp.post("/mock-tests/<int:attempt_id>/submit")
@login_required
def submit_mock_test(attempt_id):
    payload = json_object()
    if payload is None or payload:
        return error_response("Test answers are saved as you work; submit an empty JSON object.", 400)

    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(
                MOCK_ATTEMPT_SELECT + " FOR UPDATE",
                (attempt_id, get_student_id()),
            )
            attempt = cursor.fetchone()
            if not attempt:
                return error_response("Mock test attempt not found.", 404)
            if attempt["status"] != "in_progress":
                return error_response("This mock test has already been submitted.", 409)
            snapshot = decode_json_column(attempt["question_snapshot"])
            saved_answers = decode_json_column(attempt["student_answers"]) or {}
            answers = validate_mock_answers(
                snapshot,
                [
                    {"question_id": question_id, "answer": answer}
                    for question_id, answer in saved_answers.items()
                ],
            )
            expired = bool(attempt["is_expired"])
            status = "expired" if expired else "completed"
            result = build_mock_result(
                snapshot,
                answers,
                status,
                int(attempt["time_taken_seconds"]),
            )
            cursor.execute(
                """
                UPDATE placement_mock_attempts
                SET student_answers = %s, score = %s, percentage = %s,
                    status = %s, submitted_at = CURRENT_TIMESTAMP(6)
                WHERE id = %s AND student_id = %s AND status = 'in_progress'
                """,
                (
                    json.dumps(answers),
                    result["score"],
                    result["percentage"],
                    status,
                    attempt_id,
                    get_student_id(),
                ),
            )
            if cursor.rowcount != 1:
                return error_response("This mock test has already been submitted.", 409)
            cursor.execute(MOCK_ATTEMPT_SELECT, (attempt_id, get_student_id()))
            submitted_attempt = cursor.fetchone()
        connection.commit()
    return jsonify({"data": _mock_attempt_data(submitted_attempt)})


@placement_bp.post("/mock-tests/<int:attempt_id>/answers")
@login_required
def save_mock_test_answers(attempt_id):
    payload = json_object()
    if payload is None or set(payload) != {"answers"}:
        return error_response("Provide an answers list.", 400)
    if not isinstance(payload["answers"], list):
        return error_response("answers must be a list.", 400)
    if not payload["answers"]:
        return error_response("Provide at least one answer to save.", 400)
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(
                MOCK_ATTEMPT_SELECT + " FOR UPDATE",
                (attempt_id, get_student_id()),
            )
            attempt = cursor.fetchone()
            if not attempt:
                return error_response("Mock test attempt not found.", 404)
            if attempt["status"] != "in_progress":
                return error_response("This mock test has already been submitted.", 409)
            snapshot = decode_json_column(attempt["question_snapshot"])
            try:
                incoming_answers = validate_mock_answers(
                    snapshot,
                    payload["answers"],
                )
            except ValueError as error:
                return error_response(str(error), 400)
            stored_answers = decode_json_column(attempt["student_answers"]) or {}
            if not isinstance(stored_answers, dict):
                return error_response("Stored mock test answers are invalid.", 500)
            if attempt["is_expired"]:
                answers = validate_mock_answers(
                    snapshot,
                    [
                        {"question_id": question_id, "answer": answer}
                        for question_id, answer in stored_answers.items()
                    ],
                )
                result = build_mock_result(
                    snapshot,
                    answers,
                    "expired",
                    int(attempt["time_taken_seconds"]),
                )
                cursor.execute(
                    """
                    UPDATE placement_mock_attempts
                    SET student_answers = %s, score = %s, percentage = %s,
                        status = 'expired', submitted_at = CURRENT_TIMESTAMP(6)
                    WHERE id = %s AND student_id = %s AND status = 'in_progress'
                    """,
                    (
                        json.dumps(answers),
                        result["score"],
                        result["percentage"],
                        attempt_id,
                        get_student_id(),
                    ),
                )
                if cursor.rowcount != 1:
                    return error_response("This mock test has already been submitted.", 409)
                cursor.execute(MOCK_ATTEMPT_SELECT, (attempt_id, get_student_id()))
                submitted_attempt = cursor.fetchone()
                connection.commit()
                return jsonify({"data": _mock_attempt_data(submitted_attempt)})

            stored_answers.update(incoming_answers)
            cursor.execute(
                """
                UPDATE placement_mock_attempts
                SET student_answers = %s
                WHERE id = %s AND student_id = %s AND status = 'in_progress'
                """,
                (json.dumps(stored_answers), attempt_id, get_student_id()),
            )
        connection.commit()
    return jsonify({"data": {"saved": True, "question_ids": list(incoming_answers)}})


@placement_bp.get("/mock-tests/history")
@login_required
def mock_test_history():
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(
                """
                SELECT id, test_category, difficulty, duration_seconds,
                       total_questions, score, percentage, status, started_at,
                       expires_at, submitted_at, question_snapshot, student_answers,
                       CASE
                         WHEN status = 'in_progress'
                           AND expires_at <= CURRENT_TIMESTAMP(6) THEN 'expired'
                         ELSE status
                       END AS effective_status,
                       GREATEST(
                         0,
                         LEAST(
                           TIMESTAMPDIFF(
                             SECOND,
                             started_at,
                             COALESCE(submitted_at, LEAST(CURRENT_TIMESTAMP(6), expires_at))
                           ),
                           duration_seconds
                         )
                       ) AS time_taken_seconds
                FROM placement_mock_attempts
                WHERE student_id = %s
                ORDER BY started_at DESC
                LIMIT 100
                """,
                (get_student_id(),),
            )
            rows = cursor.fetchall()
    return jsonify({"data": [_mock_history_item(row) for row in rows]})


@placement_bp.get("/mock-tests/performance")
@login_required
def mock_test_performance():
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(
                """
                SELECT test_category, difficulty, total_questions, score,
                       percentage, started_at, status, question_snapshot,
                       student_answers,
                       CASE
                         WHEN status = 'in_progress'
                           AND expires_at <= CURRENT_TIMESTAMP(6) THEN 'expired'
                         ELSE status
                       END AS effective_status,
                       GREATEST(
                         0,
                         LEAST(
                           TIMESTAMPDIFF(
                             SECOND,
                             started_at,
                             COALESCE(submitted_at, LEAST(CURRENT_TIMESTAMP(6), expires_at))
                           ),
                           duration_seconds
                         )
                       ) AS time_taken_seconds
                FROM placement_mock_attempts
                WHERE student_id = %s
                  AND (
                    status IN ('completed', 'expired')
                    OR (status = 'in_progress' AND expires_at <= CURRENT_TIMESTAMP(6))
                  )
                ORDER BY started_at ASC
                """,
                (get_student_id(),),
            )
            rows = cursor.fetchall()
    for row in rows:
        if row["effective_status"] == "expired" and row["status"] == "in_progress":
            snapshot = decode_json_column(row["question_snapshot"])
            answers = decode_json_column(row["student_answers"]) or {}
            validated_answers = validate_mock_answers(
                snapshot,
                [
                    {"question_id": question_id, "answer": answer}
                    for question_id, answer in answers.items()
                ],
            )
            result = build_mock_result(
                snapshot,
                validated_answers,
                "expired",
                int(row["time_taken_seconds"]),
            )
            row["score"] = result["score"]
            row["percentage"] = result["percentage"]
    return jsonify({"data": json_safe(build_performance_summary(rows))})


@placement_bp.get("/practice/questions")
@login_required
def practice_questions():
    section = request.args.get("section", "")
    category = request.args.get("category", "")
    difficulty = request.args.get("difficulty", "")
    categories = {
        "aptitude": APTITUDE_CATEGORIES,
        "technical": TECHNICAL_CATEGORIES,
    }
    if section not in categories:
        return error_response("section must be aptitude or technical.", 400)
    if category and category not in categories[section]:
        return error_response("category is not available in this practice section.", 400)
    if difficulty and difficulty not in DIFFICULTIES:
        return error_response("difficulty must be Easy, Medium, or Hard.", 400)
    questions = [
        _public_question(question)
        for question in PRACTICE_QUESTIONS
        if question["section"] == section
        and (not category or question["category"] == category)
        and (not difficulty or question["difficulty"] == difficulty)
    ]
    return jsonify(
        {
            "data": {
                "categories": list(categories[section]),
                "difficulties": list(DIFFICULTIES),
                "questions": questions,
            }
        }
    )


@placement_bp.post("/practice/answers")
@login_required
def submit_practice_answer():
    payload = json_object()
    if payload is None:
        return error_response("A JSON request body is required.", 400)
    question_id = payload.get("question_id")
    answer = payload.get("answer")
    if not isinstance(question_id, str) or not question_id or len(question_id) > 100:
        return error_response("question_id must be a non-empty string.", 400)
    if not isinstance(answer, str) or answer not in ANSWER_CHOICES:
        return error_response("answer must be one of A, B, C, or D.", 400)
    question = next(
        (item for item in PRACTICE_QUESTIONS if item["id"] == question_id),
        None,
    )
    if question is None:
        return error_response("Practice question not found.", 404)
    return jsonify(
        {
            "data": {
                "question_id": question["id"],
                "correct": answer == question["correct_answer"],
                "correct_answer": question["correct_answer"],
                "explanation": question["explanation"],
            }
        }
    )


@placement_bp.get("/practice/coding")
@login_required
def coding_practice():
    language = request.args.get("language", "")
    difficulty = request.args.get("difficulty", "")
    if language and language not in {"Python", "Java"}:
        return error_response("language must be Python or Java.", 400)
    if difficulty and difficulty not in DIFFICULTIES:
        return error_response("difficulty must be Easy, Medium, or Hard.", 400)
    questions = [
        question for question in CODING_QUESTIONS
        if (not language or question["language"] == language)
        and (not difficulty or question["difficulty"] == difficulty)
    ]
    return jsonify(
        {
            "data": {
                "languages": ["Python", "Java"],
                "difficulties": list(DIFFICULTIES),
                "questions": questions,
            }
        }
    )


@placement_bp.get("/practice/interviews")
@login_required
def interview_practice():
    track = request.args.get("track", "")
    category = request.args.get("category", "")
    if track and track not in INTERVIEW_TRACKS:
        return error_response("track must be Technical Interviews or HR Interviews.", 400)
    valid_categories = (
        INTERVIEW_CATEGORIES[track]
        if track
        else tuple(category for group in INTERVIEW_CATEGORIES.values() for category in group)
    )
    if category and category not in valid_categories:
        return error_response("category is not available for this interview section.", 400)
    questions = [
        question for question in INTERVIEW_QUESTIONS
        if (not track or question["track"] == track)
        and (not category or question["category"] == category)
    ]
    return jsonify(
        {
            "data": {
                "tracks": list(INTERVIEW_TRACKS),
                "categories": list(valid_categories),
                "questions": questions,
            }
        }
    )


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
