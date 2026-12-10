import json
import unittest
from contextlib import nullcontext
from unittest.mock import MagicMock, patch

from backend.app import create_app


class RouteRegistrationTestCase(unittest.TestCase):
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

    def test_feature_blueprints_have_distinct_api_paths(self):
        rules = {rule.rule for rule in self.app.url_map.iter_rules()}
        expected = {
            "/api/auth/csrf",
            "/api/auth/register",
            "/api/auth/login",
            "/api/assistant/chat",
            "/api/assistant/history",
            "/api/profile",
            "/api/tasks",
            "/api/tasks/<int:task_id>",
            "/api/planner",
            "/api/planner/<int:session_id>",
            "/api/skills",
            "/api/skills/explorer",
            "/api/skills/<int:student_skill_id>",
            "/api/internships",
            "/api/internships/<int:internship_id>",
            "/api/placement",
            "/api/placement/<int:record_id>",
            "/api/notifications",
            "/api/notifications/<int:notification_id>",
            "/api/analytics/dashboard",
            "/api/career/predict",
        }
        self.assertTrue(expected.issubset(rules))

    def test_csrf_endpoint_is_available(self):
        response = self.client.get("/api/auth/csrf")
        self.assertEqual(response.status_code, 200)
        self.assertIn("csrf_token", response.get_json())

    def test_protected_endpoint_requires_login(self):
        response = self.client.get("/api/tasks")
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.get_json(), {"error": "Authentication required."})

    @patch("backend.routes.profile_routes.db_cursor")
    @patch("backend.routes.profile_routes.get_db_connection")
    def test_profile_loading_uses_authenticated_student_id(self, get_connection, get_cursor):
        connection = MagicMock()
        cursor = MagicMock()
        cursor.fetchone.return_value = {
            "id": 123,
            "name": "Profile Student",
            "email": "profile-student@example.com",
            "college": "SkillZen College",
            "degree": "BTech",
            "department": "Computer Science",
            "semester": "5",
            "study_time": "2 hours daily",
            "career_goal": "Software Engineer",
            "technical_skills": ["Python", "SQL"],
            "interests": ["AI"],
        }
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)
        with self.client.session_transaction() as student_session:
            student_session["student_id"] = 123

        response = self.client.get("/api/profile")

        self.assertEqual(response.status_code, 200)
        profile = response.get_json()["data"]
        self.assertEqual(profile["study_time"], "2 hours daily")
        self.assertEqual(profile["career_goal"], "Software Engineer")
        self.assertEqual(profile["technical_skills"], ["Python", "SQL"])
        cursor.execute.assert_called_once()
        self.assertIn("WHERE s.id = %s", cursor.execute.call_args[0][0])
        self.assertEqual(cursor.execute.call_args[0][1], (123,))

    def test_profile_creation_and_update_map_fields_and_use_session_owner(self):
        payload = {
            "name": "Updated Student",
            "email": "not-used@example.com",
            "student_id": 999,
            "college": "SkillZen College",
            "degree": "BTech",
            "department": "Computer Science",
            "semester": "6",
            "study_time": "3 hours daily",
            "career_goal": "Data Scientist",
            "technical_skills": ["Python", "SQL"],
            "interests": ["AI", "Data"],
        }

        for method in ("post", "put"):
            with self.subTest(method=method):
                connection = MagicMock()
                cursor = MagicMock()
                get_connection = patch(
                    "backend.routes.profile_routes.get_db_connection",
                    return_value=nullcontext(connection),
                )
                get_cursor = patch(
                    "backend.routes.profile_routes.db_cursor",
                    return_value=nullcontext(cursor),
                )
                with get_connection, get_cursor:
                    with self.client.session_transaction() as student_session:
                        student_session["student_id"] = 123
                        student_session["csrf_token"] = "profile-csrf-token"

                    response = getattr(self.client, method)(
                        "/api/profile",
                        json=payload,
                        headers={"X-CSRF-Token": "profile-csrf-token"},
                    )

                self.assertEqual(response.status_code, 200)
                self.assertEqual(cursor.execute.call_count, 2)
                self.assertEqual(cursor.execute.call_args_list[0][0][1], ("Updated Student", 123))
                saved_profile = cursor.execute.call_args_list[1][0][1]
                self.assertEqual(saved_profile[0], 123)
                self.assertEqual(saved_profile[5], "3 hours daily")
                self.assertEqual(saved_profile[6], "Data Scientist")
                self.assertEqual(json.loads(saved_profile[7]), ["Python", "SQL"])
                self.assertEqual(json.loads(saved_profile[8]), ["AI", "Data"])
                connection.commit.assert_called_once()

    @patch("backend.routes.auth_routes.db_cursor")
    @patch("backend.routes.auth_routes.get_db_connection")
    def test_registration_does_not_create_authenticated_session(self, get_connection, get_cursor):
        connection = MagicMock()
        cursor = MagicMock()
        cursor.lastrowid = 123
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)

        csrf = self.client.get("/api/auth/csrf").get_json()["csrf_token"]
        response = self.client.post(
            "/api/auth/register",
            json={
                "name": "New Student",
                "email": "new-student@example.com",
                "password": "valid-password-123",
            },
            headers={"X-CSRF-Token": csrf},
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)


if __name__ == "__main__":
    unittest.main()
