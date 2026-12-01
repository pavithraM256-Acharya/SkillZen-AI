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
            "/api/profile",
            "/api/tasks",
            "/api/tasks/<int:task_id>",
            "/api/planner",
            "/api/planner/<int:session_id>",
            "/api/skills",
            "/api/skills/<int:student_skill_id>",
            "/api/internships",
            "/api/internships/<int:internship_id>",
            "/api/placement",
            "/api/placement/<int:record_id>",
            "/api/notifications",
            "/api/notifications/<int:notification_id>",
            "/api/analytics/dashboard",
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
