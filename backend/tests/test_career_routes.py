import unittest
from contextlib import nullcontext
from unittest.mock import MagicMock, patch

from backend.app import create_app


class CareerPredictionRouteTestCase(unittest.TestCase):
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

    def test_prediction_requires_authentication(self):
        response = self.client.get("/api/career/predict")
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.get_json(), {"error": "Authentication required."})

    @patch("backend.routes.career_routes.load_career_model")
    @patch("backend.routes.career_routes.db_cursor")
    @patch("backend.routes.career_routes.get_db_connection")
    def test_prediction_uses_authenticated_profile_and_tracked_skills(
        self, get_connection, get_cursor, load_model
    ):
        connection = MagicMock()
        profile_cursor = MagicMock()
        profile_cursor.fetchone.return_value = {
            "degree": "BTech",
            "department": "Computer Science",
            "technical_skills": '["Python"]',
            "interests": ["machine learning"],
        }
        skills_cursor = MagicMock()
        skills_cursor.fetchall.return_value = [
            {
                "name": "SQL",
                "category": "Database",
                "proficiency": "intermediate",
                "learning_goal": "build data projects",
            }
        ]
        get_connection.return_value = nullcontext(connection)
        get_cursor.side_effect = [
            nullcontext(profile_cursor),
            nullcontext(skills_cursor),
        ]

        model = MagicMock()
        model.classes_ = ["Data Science & AI", "Software Development"]
        model.predict.return_value = ["Data Science & AI"]
        model.predict_proba.return_value = [[0.8, 0.2]]
        load_model.return_value = model
        with self.client.session_transaction() as student_session:
            student_session["student_id"] = 123

        response = self.client.get("/api/career/predict")

        self.assertEqual(response.status_code, 200)
        result = response.get_json()["data"]
        self.assertEqual(result["predicted_domain"], "Data Science & AI")
        self.assertEqual(result["probability"], 0.8)
        self.assertEqual(result["training_data"], "synthetic_demo")
        model.predict.assert_called_once()
        model_features = model.predict.call_args.args[0][0]
        self.assertEqual(model_features[0:2], ["BTech", "Computer Science"])
        self.assertIn("Python", model_features[2])
        self.assertIn("SQL", model_features[2])
        self.assertIn("machine learning", model_features[3])
        self.assertEqual(profile_cursor.execute.call_args.args[1], (123,))
        self.assertEqual(skills_cursor.execute.call_args.args[1], (123,))

    @patch("backend.routes.career_routes.db_cursor")
    @patch("backend.routes.career_routes.get_db_connection")
    def test_prediction_requests_profile_data_when_inputs_are_missing(
        self, get_connection, get_cursor
    ):
        connection = MagicMock()
        profile_cursor = MagicMock()
        profile_cursor.fetchone.return_value = {
            "degree": None,
            "department": None,
            "technical_skills": None,
            "interests": None,
        }
        skills_cursor = MagicMock()
        skills_cursor.fetchall.return_value = []
        get_connection.return_value = nullcontext(connection)
        get_cursor.side_effect = [
            nullcontext(profile_cursor),
            nullcontext(skills_cursor),
        ]
        with self.client.session_transaction() as student_session:
            student_session["student_id"] = 123

        response = self.client.get("/api/career/predict")

        self.assertEqual(response.status_code, 400)
        self.assertIn("Add your degree", response.get_json()["error"])

    @patch("backend.routes.career_routes.db_cursor")
    @patch("backend.routes.career_routes.get_db_connection")
    def test_prediction_uses_saved_pipeline_and_returns_probabilities(
        self, get_connection, get_cursor
    ):
        from backend.ml.career_model import load_career_model

        connection = MagicMock()
        profile_cursor = MagicMock()
        profile_cursor.fetchone.return_value = {
            "degree": "BTech",
            "department": "Computer Science",
            "technical_skills": ["Java", "Python", "algorithms"],
            "interests": ["software engineering", "building web applications"],
        }
        skills_cursor = MagicMock()
        skills_cursor.fetchall.return_value = []
        get_connection.return_value = nullcontext(connection)
        get_cursor.side_effect = [
            nullcontext(profile_cursor),
            nullcontext(skills_cursor),
        ]
        load_career_model.cache_clear()
        with self.client.session_transaction() as student_session:
            student_session["student_id"] = 456

        response = self.client.get("/api/career/predict")

        self.assertEqual(response.status_code, 200)
        result = response.get_json()["data"]
        self.assertEqual(result["predicted_domain"], "Software Development")
        self.assertEqual(len(result["probabilities"]), 5)
        self.assertAlmostEqual(
            sum(option["probability"] for option in result["probabilities"]),
            1.0,
            places=3,
        )
        self.assertIn("not guarantees", result["notice"])

    @patch("backend.routes.career_routes.load_career_model")
    @patch("backend.routes.career_routes.db_cursor")
    @patch("backend.routes.career_routes.get_db_connection")
    def test_prediction_reports_unavailable_model(
        self, get_connection, get_cursor, load_model
    ):
        from backend.ml.career_model import CareerModelUnavailable

        connection = MagicMock()
        profile_cursor = MagicMock()
        profile_cursor.fetchone.return_value = {
            "degree": "BTech",
            "department": "Computer Science",
            "technical_skills": ["Python"],
            "interests": ["software"],
        }
        skills_cursor = MagicMock()
        skills_cursor.fetchall.return_value = []
        get_connection.return_value = nullcontext(connection)
        get_cursor.side_effect = [
            nullcontext(profile_cursor),
            nullcontext(skills_cursor),
        ]
        load_model.side_effect = CareerModelUnavailable("Model is not trained.")
        with self.client.session_transaction() as student_session:
            student_session["student_id"] = 789

        response = self.client.get("/api/career/predict")

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.get_json(), {"error": "Model is not trained."})
