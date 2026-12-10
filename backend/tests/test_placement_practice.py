import unittest
from contextlib import nullcontext
from unittest.mock import MagicMock, patch

from backend.app import create_app


class PlacementPracticeRouteTestCase(unittest.TestCase):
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

    def authenticate(self, student_id=234, csrf_token="placement-csrf-token"):
        with self.client.session_transaction() as student_session:
            student_session["student_id"] = student_id
            student_session["csrf_token"] = csrf_token
        return {"X-CSRF-Token": csrf_token}

    def test_practice_question_retrieval_hides_answer_keys(self):
        self.authenticate()

        response = self.client.get("/api/placement/practice/questions?section=aptitude")

        self.assertEqual(response.status_code, 200)
        data = response.get_json()["data"]
        self.assertEqual(
            data["categories"],
            ["Quantitative Aptitude", "Logical Reasoning", "Verbal Ability"],
        )
        self.assertTrue(data["questions"])
        for question in data["questions"]:
            self.assertEqual(set(question["options"]), {"A", "B", "C", "D"})
            self.assertNotIn("correct_answer", question)
            self.assertNotIn("explanation", question)

    def test_question_retrieval_filters_by_category_and_difficulty(self):
        self.authenticate()

        response = self.client.get(
            "/api/placement/practice/questions"
            "?section=technical&category=Python&difficulty=Medium"
        )

        self.assertEqual(response.status_code, 200)
        questions = response.get_json()["data"]["questions"]
        self.assertEqual(len(questions), 1)
        self.assertEqual(questions[0]["category"], "Python")
        self.assertEqual(questions[0]["difficulty"], "Medium")

    def test_curated_banks_cover_requested_categories_and_difficulty_levels(self):
        self.authenticate()

        aptitude = self.client.get(
            "/api/placement/practice/questions?section=aptitude"
        ).get_json()["data"]
        technical = self.client.get(
            "/api/placement/practice/questions?section=technical"
        ).get_json()["data"]
        coding = self.client.get("/api/placement/practice/coding").get_json()["data"]
        interviews = self.client.get(
            "/api/placement/practice/interviews"
        ).get_json()["data"]

        self.assertEqual(
            {question["category"] for question in aptitude["questions"]},
            set(aptitude["categories"]),
        )
        self.assertEqual(
            {question["difficulty"] for question in aptitude["questions"]},
            {"Easy", "Medium", "Hard"},
        )
        self.assertEqual(
            {question["category"] for question in technical["questions"]},
            set(technical["categories"]),
        )
        for category in technical["categories"]:
            self.assertEqual(
                {
                    question["difficulty"]
                    for question in technical["questions"]
                    if question["category"] == category
                },
                {"Easy", "Medium", "Hard"},
            )
        self.assertEqual(
            {question["language"] for question in coding["questions"]},
            {"Python", "Java"},
        )
        for language in ("Python", "Java"):
            self.assertEqual(
                {
                    question["difficulty"]
                    for question in coding["questions"]
                    if question["language"] == language
                },
                {"Easy", "Medium", "Hard"},
            )
        self.assertEqual(
            {question["track"] for question in interviews["questions"]},
            set(interviews["tracks"]),
        )

    def test_question_retrieval_rejects_unknown_filters(self):
        self.authenticate()

        for query in (
            "section=unknown",
            "section=aptitude&category=Python",
            "section=aptitude&difficulty=Expert",
        ):
            with self.subTest(query=query):
                response = self.client.get(f"/api/placement/practice/questions?{query}")
                self.assertEqual(response.status_code, 400)

    def test_answer_submission_returns_backend_grade_and_explanation(self):
        self.authenticate()
        question_id = "apt-quant-easy-1"

        correct = self.client.post(
            "/api/placement/practice/answers",
            json={"question_id": question_id, "answer": "C"},
            headers={"X-CSRF-Token": "placement-csrf-token"},
        )
        incorrect = self.client.post(
            "/api/placement/practice/answers",
            json={"question_id": question_id, "answer": "A"},
            headers={"X-CSRF-Token": "placement-csrf-token"},
        )

        self.assertEqual(correct.status_code, 200)
        self.assertEqual(
            correct.get_json()["data"],
            {
                "question_id": question_id,
                "correct": True,
                "correct_answer": "C",
                "explanation": "10% of 240 is 24 and 5% is 12, so 15% is 36.",
            },
        )
        self.assertEqual(incorrect.status_code, 200)
        self.assertFalse(incorrect.get_json()["data"]["correct"])
        self.assertEqual(incorrect.get_json()["data"]["correct_answer"], "C")

    def test_answer_submission_validates_question_id_and_answer(self):
        self.authenticate()

        unknown = self.client.post(
            "/api/placement/practice/answers",
            json={"question_id": "not-a-question", "answer": "A"},
            headers={"X-CSRF-Token": "placement-csrf-token"},
        )
        invalid_choice = self.client.post(
            "/api/placement/practice/answers",
            json={"question_id": "apt-quant-easy-1", "answer": "E"},
            headers={"X-CSRF-Token": "placement-csrf-token"},
        )
        malformed_id = self.client.post(
            "/api/placement/practice/answers",
            json={"question_id": 1, "answer": "A"},
            headers={"X-CSRF-Token": "placement-csrf-token"},
        )

        self.assertEqual(unknown.status_code, 404)
        self.assertEqual(invalid_choice.status_code, 400)
        self.assertEqual(malformed_id.status_code, 400)

    def test_practice_and_content_apis_require_authentication(self):
        for path in (
            "/api/placement/practice/questions?section=aptitude",
            "/api/placement/practice/coding",
            "/api/placement/practice/interviews",
        ):
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path).status_code, 401)

        with self.client.session_transaction() as student_session:
            student_session["csrf_token"] = "unused"
        response = self.client.post(
            "/api/placement/practice/answers",
            json={"question_id": "apt-quant-easy-1", "answer": "C"},
            headers={"X-CSRF-Token": "unused"},
        )
        self.assertEqual(response.status_code, 401)

    def test_answer_submission_requires_csrf(self):
        self.authenticate()

        response = self.client.post(
            "/api/placement/practice/answers",
            json={"question_id": "apt-quant-easy-1", "answer": "C"},
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(
            response.get_json(),
            {"error": "A valid CSRF token is required."},
        )

    def test_coding_and_interview_content_filters(self):
        self.authenticate()

        coding_response = self.client.get(
            "/api/placement/practice/coding?language=Java&difficulty=Easy"
        )
        interview_response = self.client.get(
            "/api/placement/practice/interviews"
            "?track=HR%20Interviews&category=Teamwork"
        )

        coding = coding_response.get_json()["data"]["questions"]
        interviews = interview_response.get_json()["data"]["questions"]
        self.assertEqual(len(coding), 1)
        self.assertEqual(coding[0]["language"], "Java")
        self.assertEqual(coding[0]["difficulty"], "Easy")
        self.assertIn("solution", coding[0])
        self.assertEqual(len(interviews), 1)
        self.assertEqual(interviews[0]["category"], "Teamwork")
        self.assertIn("sample_answer", interviews[0])


class ExistingPlacementRouteRegressionTestCase(unittest.TestCase):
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
        with self.client.session_transaction() as student_session:
            student_session["student_id"] = 234
            student_session["csrf_token"] = "placement-csrf-token"
        self.headers = {"X-CSRF-Token": "placement-csrf-token"}

    @patch("backend.routes.placement_routes.db_cursor")
    @patch("backend.routes.placement_routes.get_db_connection")
    def test_list_placement_records_remains_student_scoped(self, get_connection, get_cursor):
        connection = MagicMock()
        cursor = MagicMock()
        cursor.fetchall.return_value = [{"id": 8, "category": "Aptitude", "progress": 25}]
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)

        response = self.client.get("/api/placement")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["data"][0]["id"], 8)
        self.assertEqual(cursor.execute.call_args.args[1], (234,))

    @patch("backend.routes.placement_routes.db_cursor")
    @patch("backend.routes.placement_routes.get_db_connection")
    def test_create_placement_record_preserves_contract_and_session_owner(
        self, get_connection, get_cursor
    ):
        connection = MagicMock()
        cursor = MagicMock()
        cursor.lastrowid = 41
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)

        response = self.client.post(
            "/api/placement",
            json={
                "category": "Aptitude",
                "topic": "Percentages",
                "progress": 20,
                "student_id": 999,
            },
            headers=self.headers,
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.get_json()["data"]["id"], 41)
        self.assertEqual(response.get_json()["data"]["practice_status"], "in_progress")
        self.assertEqual(cursor.execute.call_args.args[1][0], 234)
        connection.commit.assert_called_once()

    @patch("backend.routes.placement_routes.db_cursor")
    @patch("backend.routes.placement_routes.get_db_connection")
    def test_update_and_delete_records_remain_owner_scoped(self, get_connection, get_cursor):
        connection = MagicMock()
        update_cursor = MagicMock()
        update_cursor.rowcount = 1
        delete_cursor = MagicMock()
        delete_cursor.rowcount = 1
        get_connection.return_value = nullcontext(connection)
        get_cursor.side_effect = [
            nullcontext(update_cursor),
            nullcontext(delete_cursor),
        ]

        updated = self.client.patch(
            "/api/placement/8",
            json={"progress": 75},
            headers=self.headers,
        )
        deleted = self.client.delete("/api/placement/8", headers=self.headers)

        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.get_json()["data"]["progress"], 75)
        self.assertEqual(update_cursor.execute.call_args.args[1], (75.0, "in_progress", 8, 234))
        self.assertEqual(deleted.status_code, 204)
        self.assertEqual(delete_cursor.execute.call_args.args[1], (8, 234))
        self.assertEqual(connection.commit.call_count, 2)


if __name__ == "__main__":
    unittest.main()
