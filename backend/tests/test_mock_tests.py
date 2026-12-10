import json
import unittest
from contextlib import nullcontext
from datetime import datetime
from unittest.mock import MagicMock, patch

from backend.app import create_app
from backend.utils.mock_tests import (
    build_performance_summary,
    select_mock_questions,
    validate_mock_answers,
)


QUESTION_SNAPSHOT = [
    {
        "id": "q-one",
        "section": "aptitude",
        "category": "Quantitative Aptitude",
        "difficulty": "Easy",
        "prompt": "One plus one?",
        "options": {"A": "2", "B": "3", "C": "4", "D": "5"},
        "correct_answer": "A",
        "explanation": "One plus one is two.",
    },
    {
        "id": "q-two",
        "section": "technical",
        "category": "Python",
        "difficulty": "Easy",
        "prompt": "Which value is immutable?",
        "options": {"A": "List", "B": "Tuple", "C": "Dict", "D": "Set"},
        "correct_answer": "B",
        "explanation": "A tuple cannot be reassigned after creation.",
    },
    {
        "id": "q-three",
        "section": "technical",
        "category": "DBMS",
        "difficulty": "Easy",
        "prompt": "What identifies a row?",
        "options": {"A": "View", "B": "Index", "C": "Primary key", "D": "Trigger"},
        "correct_answer": "C",
        "explanation": "A primary key uniquely identifies a row.",
    },
]


def attempt_row(
    *,
    attempt_id=17,
    status="in_progress",
    snapshot=QUESTION_SNAPSHOT,
    answers=None,
    score=0,
    percentage=0,
    expired=0,
    remaining=160,
    time_taken=42,
):
    return {
        "id": attempt_id,
        "test_category": "Mixed",
        "difficulty": "Easy",
        "duration_seconds": 300,
        "total_questions": len(snapshot),
        "score": score,
        "percentage": percentage,
        "status": status,
        "started_at": datetime(2026, 12, 8, 10, 0, 0),
        "expires_at": datetime(2026, 12, 8, 10, 5, 0),
        "submitted_at": None if status == "in_progress" else datetime(2026, 12, 8, 10, 1, 0),
        "question_snapshot": json.dumps(snapshot),
        "student_answers": json.dumps(answers) if answers is not None else None,
        "remaining_milliseconds": remaining * 1000,
        "is_expired": expired,
        "time_taken_seconds": time_taken,
    }


class MockTestContentHelperTestCase(unittest.TestCase):
    def test_category_and_difficulty_selection_uses_phase_b_question_bank(self):
        aptitude = select_mock_questions("Aptitude", "Easy")
        technical = select_mock_questions("Technical", "Medium")
        mixed = select_mock_questions("Mixed", "Hard")

        self.assertEqual(len(aptitude), 3)
        self.assertTrue(all(question["section"] == "aptitude" for question in aptitude))
        self.assertEqual(len(technical), 7)
        self.assertTrue(all(question["section"] == "technical" for question in technical))
        self.assertEqual(len(mixed), 10)
        self.assertTrue(all(question["difficulty"] == "Hard" for question in mixed))

    def test_submission_validation_rejects_unknown_duplicate_and_invalid_answers(self):
        invalid_submissions = (
            [{"question_id": "not-in-test", "answer": "A"}],
            [
                {"question_id": "q-one", "answer": "A"},
                {"question_id": "q-one", "answer": "B"},
            ],
            [{"question_id": "q-one", "answer": "E"}],
            [{"question_id": "q-one", "answer": "A", "correct_answer": "A"}],
        )
        for answers in invalid_submissions:
            with self.subTest(answers=answers):
                with self.assertRaises(ValueError):
                    validate_mock_answers(QUESTION_SNAPSHOT, answers)

    def test_performance_summary_uses_saved_results_and_handles_empty_history(self):
        empty = build_performance_summary([])
        self.assertEqual(empty["total_tests"], 0)
        self.assertIsNone(empty["average_percentage"])
        self.assertEqual(empty["trend"]["direction"], "insufficient_data")

        rows = [
            {
                "test_category": "Aptitude",
                "score": 1,
                "percentage": 25,
                "total_questions": 4,
                "effective_status": "completed",
                "difficulty": "Easy",
                "started_at": datetime(2026, 12, 1),
            },
            {
                "test_category": "Technical",
                "score": 3,
                "percentage": 75,
                "total_questions": 4,
                "effective_status": "completed",
                "difficulty": "Medium",
                "started_at": datetime(2026, 12, 2),
            },
        ]
        result = build_performance_summary(rows)

        self.assertEqual(result["total_tests"], 2)
        self.assertEqual(result["average_score"], 2)
        self.assertEqual(result["average_percentage"], 50)
        self.assertEqual(result["best_percentage"], 75)
        self.assertEqual(result["trend"]["direction"], "improving")
        self.assertEqual(result["category_performance"]["Technical"]["attempts"], 1)


class MockTestRouteTestCase(unittest.TestCase):
    def setUp(self):
        self.app = create_app(
            {
                "TESTING": True,
                "SECRET_KEY": "test-only-secret",
                "MYSQL_CONFIG": {
                    "host": "127.0.0.1",
                    "port": 3306,
                    "user": "",
                    "password": "",
                    "database": "skillzen_ai",
                },
            }
        )
        self.client = self.app.test_client()

    def authenticate(self, student_id=234, csrf_token="mock-test-csrf-token"):
        with self.client.session_transaction() as student_session:
            student_session["student_id"] = student_id
            student_session["csrf_token"] = csrf_token
        return {"X-CSRF-Token": csrf_token}

    def test_mock_test_endpoints_require_authentication(self):
        for path in (
            "/api/placement/mock-tests/17",
            "/api/placement/mock-tests/history",
            "/api/placement/mock-tests/history/17",
            "/api/placement/mock-tests/performance",
        ):
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path).status_code, 401)

        with self.client.session_transaction() as student_session:
            student_session["csrf_token"] = "mock-test-csrf-token"
        for path, body in (
            (
                "/api/placement/mock-tests/start",
                {
                    "test_category": "Aptitude",
                    "difficulty": "Easy",
                    "duration_seconds": 300,
                },
            ),
            (
                "/api/placement/mock-tests/17/answers",
                {"answers": [{"question_id": "q-one", "answer": "A"}]},
            ),
            ("/api/placement/mock-tests/17/submit", {"answers": []}),
        ):
            with self.subTest(path=path):
                response = self.client.post(
                    path,
                    json=body,
                    headers={"X-CSRF-Token": "mock-test-csrf-token"},
                )
                self.assertEqual(response.status_code, 401)

    def test_start_requires_csrf_and_validates_configuration(self):
        self.authenticate()
        body = {
            "test_category": "Aptitude",
            "difficulty": "Easy",
            "duration_seconds": 300,
        }

        missing_csrf = self.client.post("/api/placement/mock-tests/start", json=body)
        missing_answer_csrf = self.client.post(
            "/api/placement/mock-tests/17/answers",
            json={"answers": [{"question_id": "q-one", "answer": "A"}]},
        )
        missing_submit_csrf = self.client.post(
            "/api/placement/mock-tests/17/submit",
            json={},
        )
        invalid_category = self.client.post(
            "/api/placement/mock-tests/start",
            json={**body, "test_category": "Everything"},
            headers={"X-CSRF-Token": "mock-test-csrf-token"},
        )
        invalid_duration = self.client.post(
            "/api/placement/mock-tests/start",
            json={**body, "duration_seconds": True},
            headers={"X-CSRF-Token": "mock-test-csrf-token"},
        )

        self.assertEqual(missing_csrf.status_code, 403)
        self.assertEqual(missing_answer_csrf.status_code, 403)
        self.assertEqual(missing_submit_csrf.status_code, 403)
        self.assertEqual(invalid_category.status_code, 400)
        self.assertEqual(invalid_duration.status_code, 400)

    @patch("backend.routes.placement_routes.db_cursor")
    @patch("backend.routes.placement_routes.get_db_connection")
    @patch("backend.routes.placement_routes.select_mock_questions", return_value=QUESTION_SNAPSHOT)
    def test_start_persists_snapshot_and_never_returns_answer_keys(
        self, select_questions, get_connection, get_cursor
    ):
        self.authenticate()
        connection = MagicMock()
        cursor = MagicMock()
        cursor.lastrowid = 17
        cursor.fetchone.return_value = attempt_row()
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)

        response = self.client.post(
            "/api/placement/mock-tests/start",
            json={
                "test_category": "Mixed",
                "difficulty": "Easy",
                "duration_seconds": 300,
            },
            headers={"X-CSRF-Token": "mock-test-csrf-token"},
        )

        self.assertEqual(response.status_code, 201)
        data = response.get_json()["data"]
        self.assertEqual(data["attempt_id"], 17)
        self.assertEqual(data["total_questions"], 3)
        self.assertEqual(data["status"], "in_progress")
        for question in data["questions"]:
            self.assertNotIn("correct_answer", question)
            self.assertNotIn("explanation", question)
        insert_sql, insert_values = cursor.execute.call_args_list[0].args
        self.assertIn("INSERT INTO placement_mock_attempts", insert_sql)
        self.assertEqual(insert_values[0], 234)
        self.assertEqual(insert_values[1:5], ("Mixed", "Easy", 300, 3))
        self.assertEqual(json.loads(insert_values[-1]), QUESTION_SNAPSHOT)
        self.assertEqual(select_questions.call_args.args, ("Mixed", "Easy"))
        connection.commit.assert_called_once()

    @patch("backend.routes.placement_routes.db_cursor")
    @patch("backend.routes.placement_routes.get_db_connection")
    def test_active_attempt_retrieval_is_owner_scoped_and_hides_keys(
        self, get_connection, get_cursor
    ):
        self.authenticate(student_id=432)
        connection = MagicMock()
        cursor = MagicMock()
        cursor.fetchone.return_value = attempt_row()
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)

        response = self.client.get("/api/placement/mock-tests/17")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(cursor.execute.call_args.args[1], (17, 432))
        self.assertGreater(response.get_json()["data"]["remaining_milliseconds"], 0)
        self.assertIsNone(response.get_json()["data"]["result"])
        for question in response.get_json()["data"]["questions"]:
            self.assertNotIn("correct_answer", question)
            self.assertNotIn("explanation", question)

    @patch("backend.routes.placement_routes.db_cursor")
    @patch("backend.routes.placement_routes.get_db_connection")
    def test_expired_attempt_review_uses_answers_saved_before_deadline(
        self, get_connection, get_cursor
    ):
        self.authenticate()
        connection = MagicMock()
        cursor = MagicMock()
        cursor.fetchone.return_value = attempt_row(
            expired=1,
            remaining=0,
            answers={"q-one": "A"},
            time_taken=300,
        )
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)

        response = self.client.get("/api/placement/mock-tests/17")

        self.assertEqual(response.status_code, 200)
        data = response.get_json()["data"]
        self.assertEqual(data["status"], "expired")
        self.assertEqual(data["score"], 1)
        self.assertEqual(data["result"]["unanswered_questions"], 2)
        connection.commit.assert_not_called()

    @patch("backend.routes.placement_routes.db_cursor")
    @patch("backend.routes.placement_routes.get_db_connection")
    def test_submit_scores_correct_incorrect_and_unanswered_server_side(
        self, get_connection, get_cursor
    ):
        self.authenticate()
        connection = MagicMock()
        cursor = MagicMock()
        cursor.rowcount = 1
        cursor.fetchone.side_effect = [
            attempt_row(
                answers={"q-one": "A", "q-two": "A"},
                time_taken=84,
            ),
            attempt_row(
                status="completed",
                answers={"q-one": "A", "q-two": "A"},
                score=1,
                percentage=33.33,
                time_taken=84,
            ),
        ]
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)

        response = self.client.post(
            "/api/placement/mock-tests/17/submit",
            json={"score": 999},
            headers={"X-CSRF-Token": "mock-test-csrf-token"},
        )

        self.assertEqual(response.status_code, 400)
        cursor.execute.assert_not_called()

        cursor.reset_mock()
        cursor.rowcount = 1
        cursor.fetchone.side_effect = [
            attempt_row(
                answers={"q-one": "A", "q-two": "A"},
                time_taken=84,
            ),
            attempt_row(
                status="completed",
                answers={"q-one": "A", "q-two": "A"},
                score=1,
                percentage=33.33,
                time_taken=84,
            ),
        ]
        response = self.client.post(
            "/api/placement/mock-tests/17/submit",
            json={},
            headers={"X-CSRF-Token": "mock-test-csrf-token"},
        )

        self.assertEqual(response.status_code, 200)
        result = response.get_json()["data"]["result"]
        self.assertEqual(result["correct_answers"], 1)
        self.assertEqual(result["incorrect_answers"], 1)
        self.assertEqual(result["unanswered_questions"], 1)
        self.assertEqual(result["percentage"], 33.33)
        self.assertEqual(result["time_taken_seconds"], 84)
        self.assertEqual(result["review"][1]["correct_answer"], "B")
        self.assertIn(
            "COALESCE(submitted_at, LEAST(CURRENT_TIMESTAMP(6), expires_at))",
            cursor.execute.call_args_list[0].args[0],
        )
        update_sql, update_values = cursor.execute.call_args_list[1].args
        self.assertIn("SET student_answers = %s, score = %s", update_sql)
        self.assertEqual(update_values[1:4], (1, 33.33, "completed"))
        connection.commit.assert_called_once()

    @patch("backend.routes.placement_routes.db_cursor")
    @patch("backend.routes.placement_routes.get_db_connection")
    def test_expired_test_is_auto_finalized_without_accepting_late_answers(
        self, get_connection, get_cursor
    ):
        self.authenticate()
        connection = MagicMock()
        cursor = MagicMock()
        cursor.rowcount = 1
        cursor.fetchone.side_effect = [
            attempt_row(expired=1, remaining=0),
            attempt_row(
                status="expired",
                answers={},
                expired=1,
                remaining=0,
                time_taken=300,
            ),
        ]
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)

        response = self.client.post(
            "/api/placement/mock-tests/17/submit",
            json={},
            headers={"X-CSRF-Token": "mock-test-csrf-token"},
        )

        self.assertEqual(response.status_code, 200)
        data = response.get_json()["data"]
        self.assertEqual(data["status"], "expired")
        self.assertEqual(data["result"]["score"], 0)
        self.assertEqual(data["result"]["unanswered_questions"], 3)
        self.assertEqual(cursor.execute.call_args_list[1].args[1][0], "{}")

    @patch("backend.routes.placement_routes.db_cursor")
    @patch("backend.routes.placement_routes.get_db_connection")
    def test_repeated_submission_and_cross_student_attempt_access_are_rejected(
        self, get_connection, get_cursor
    ):
        self.authenticate(student_id=999)
        connection = MagicMock()
        cursor = MagicMock()
        cursor.fetchone.return_value = None
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)

        response = self.client.get("/api/placement/mock-tests/17")

        self.assertEqual(response.status_code, 404)
        self.assertEqual(cursor.execute.call_args.args[1], (17, 999))
        invalid_id = self.client.get("/api/placement/mock-tests/not-an-id")
        self.assertEqual(invalid_id.status_code, 404)

        cursor.reset_mock()
        cursor.fetchone.return_value = attempt_row(status="completed")
        response = self.client.post(
            "/api/placement/mock-tests/17/submit",
            json={},
            headers={"X-CSRF-Token": "mock-test-csrf-token"},
        )

        self.assertEqual(response.status_code, 409)
        self.assertEqual(cursor.execute.call_count, 1)
        connection.commit.assert_not_called()

    @patch("backend.routes.placement_routes.db_cursor")
    @patch("backend.routes.placement_routes.get_db_connection")
    def test_answers_are_saved_only_for_the_owned_active_test(
        self, get_connection, get_cursor
    ):
        self.authenticate(student_id=654)
        connection = MagicMock()
        cursor = MagicMock()
        cursor.rowcount = 1
        cursor.fetchone.return_value = attempt_row()
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)

        response = self.client.post(
            "/api/placement/mock-tests/17/answers",
            json={"answers": [{"question_id": "q-one", "answer": "B"}]},
            headers={"X-CSRF-Token": "mock-test-csrf-token"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["data"], {"saved": True, "question_ids": ["q-one"]})
        update_sql, update_values = cursor.execute.call_args_list[1].args
        self.assertIn("SET student_answers = %s", update_sql)
        self.assertEqual(json.loads(update_values[0]), {"q-one": "B"})
        self.assertEqual(update_values[1:], (17, 654))
        connection.commit.assert_called_once()

    @patch("backend.routes.placement_routes.db_cursor")
    @patch("backend.routes.placement_routes.get_db_connection")
    def test_saving_same_answer_does_not_fail_on_unchanged_database_row(
        self, get_connection, get_cursor
    ):
        self.authenticate()
        connection = MagicMock()
        cursor = MagicMock()
        cursor.rowcount = 0
        cursor.fetchone.return_value = attempt_row(answers={"q-one": "A"})
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)

        response = self.client.post(
            "/api/placement/mock-tests/17/answers",
            json={"answers": [{"question_id": "q-one", "answer": "A"}]},
            headers={"X-CSRF-Token": "mock-test-csrf-token"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()["data"]["saved"])
        connection.commit.assert_called_once()

    @patch("backend.routes.placement_routes.db_cursor")
    @patch("backend.routes.placement_routes.get_db_connection")
    def test_answer_save_rejects_empty_unknown_and_duplicate_choices(
        self, get_connection, get_cursor
    ):
        self.authenticate()
        connection = MagicMock()
        cursor = MagicMock()
        cursor.fetchone.return_value = attempt_row()
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)

        submissions = (
            [],
            [{"question_id": "not-in-test", "answer": "A"}],
            [
                {"question_id": "q-one", "answer": "A"},
                {"question_id": "q-one", "answer": "B"},
            ],
            [{"question_id": "q-one", "answer": "E"}],
        )
        for answers in submissions:
            with self.subTest(answers=answers):
                cursor.reset_mock()
                cursor.fetchone.return_value = attempt_row()
                response = self.client.post(
                    "/api/placement/mock-tests/17/answers",
                    json={"answers": answers},
                    headers={"X-CSRF-Token": "mock-test-csrf-token"},
                )
                self.assertEqual(response.status_code, 400)
                self.assertEqual(cursor.execute.call_count, 0 if not answers else 1)

    @patch("backend.routes.placement_routes.db_cursor")
    @patch("backend.routes.placement_routes.get_db_connection")
    def test_late_answer_save_finalizes_using_only_previously_saved_answers(
        self, get_connection, get_cursor
    ):
        self.authenticate()
        connection = MagicMock()
        cursor = MagicMock()
        cursor.rowcount = 1
        cursor.fetchone.side_effect = [
            attempt_row(expired=1, remaining=0, answers={"q-one": "A"}),
            attempt_row(
                status="expired",
                answers={"q-one": "A"},
                score=1,
                percentage=33.33,
                expired=1,
                remaining=0,
                time_taken=300,
            ),
        ]
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)

        response = self.client.post(
            "/api/placement/mock-tests/17/answers",
            json={"answers": [{"question_id": "q-two", "answer": "B"}]},
            headers={"X-CSRF-Token": "mock-test-csrf-token"},
        )

        self.assertEqual(response.status_code, 200)
        data = response.get_json()["data"]
        self.assertEqual(data["status"], "expired")
        self.assertEqual(data["result"]["correct_answers"], 1)
        self.assertEqual(data["result"]["unanswered_questions"], 2)
        self.assertEqual(json.loads(cursor.execute.call_args_list[1].args[1][0]), {"q-one": "A"})

    @patch("backend.routes.placement_routes.db_cursor")
    @patch("backend.routes.placement_routes.get_db_connection")
    def test_history_and_prior_answer_review_are_student_scoped(
        self, get_connection, get_cursor
    ):
        self.authenticate(student_id=321)
        connection = MagicMock()
        cursor = MagicMock()
        cursor.fetchall.return_value = [
            {
                "id": 17,
                "test_category": "Mixed",
                "difficulty": "Easy",
                "duration_seconds": 300,
                "total_questions": 3,
                "score": 1,
                "percentage": 33.33,
                "status": "completed",
                "effective_status": "completed",
                "started_at": datetime(2026, 12, 8, 10, 0, 0),
                "expires_at": datetime(2026, 12, 8, 10, 5, 0),
                "submitted_at": datetime(2026, 12, 8, 10, 1, 0),
            }
        ]
        cursor.fetchone.return_value = attempt_row(
            status="completed",
            answers={"q-one": "A"},
            score=1,
            percentage=33.33,
        )
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)

        history = self.client.get("/api/placement/mock-tests/history")
        self.assertEqual(history.status_code, 200)
        self.assertEqual(history.get_json()["data"][0]["attempt_id"], 17)
        self.assertEqual(cursor.execute.call_args_list[0].args[1], (321,))

        review = self.client.get("/api/placement/mock-tests/history/17")
        self.assertEqual(review.status_code, 200)
        self.assertEqual(review.get_json()["data"]["result"]["review"][0]["selected_answer"], "A")
        self.assertEqual(cursor.execute.call_args_list[1].args[1], (17, 321))

    @patch("backend.routes.placement_routes.db_cursor")
    @patch("backend.routes.placement_routes.get_db_connection")
    def test_performance_endpoint_uses_only_authenticated_student_results(
        self, get_connection, get_cursor
    ):
        self.authenticate(student_id=812)
        connection = MagicMock()
        cursor = MagicMock()
        cursor.fetchall.return_value = [
            {
                "test_category": "Aptitude",
                "difficulty": "Easy",
                "total_questions": 3,
                "score": 1,
                "percentage": 33.33,
                "started_at": datetime(2026, 12, 1),
                "effective_status": "completed",
            },
            {
                "test_category": "Technical",
                "difficulty": "Hard",
                "total_questions": 7,
                "score": 5,
                "percentage": 71.43,
                "started_at": datetime(2026, 12, 2),
                "effective_status": "completed",
            },
        ]
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)

        response = self.client.get("/api/placement/mock-tests/performance")

        self.assertEqual(response.status_code, 200)
        data = response.get_json()["data"]
        self.assertEqual(data["total_tests"], 2)
        self.assertEqual(data["category_performance"]["Aptitude"]["attempts"], 1)
        self.assertEqual(data["trend"]["direction"], "improving")
        self.assertEqual(cursor.execute.call_args.args[1], (812,))


if __name__ == "__main__":
    unittest.main()
