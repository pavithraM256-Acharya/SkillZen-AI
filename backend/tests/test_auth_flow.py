import unittest
from contextlib import nullcontext
from unittest.mock import MagicMock, patch

import mysql.connector
from werkzeug.security import check_password_hash, generate_password_hash

from backend.app import create_app


class AuthenticationFlowTestCase(unittest.TestCase):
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

    def csrf_token(self):
        response = self.client.get("/api/auth/csrf")
        self.assertEqual(response.status_code, 200)
        return response.get_json()["csrf_token"]

    def test_registration_hashes_password_and_reports_duplicate_email(self):
        connection = MagicMock()
        cursor = MagicMock()
        cursor.lastrowid = 41
        get_connection = patch(
            "backend.routes.auth_routes.get_db_connection",
            return_value=nullcontext(connection),
        )
        get_cursor = patch(
            "backend.routes.auth_routes.db_cursor",
            return_value=nullcontext(cursor),
        )
        with get_connection, get_cursor:
            response = self.client.post(
                "/api/auth/register",
                json={
                    "name": "New Student",
                    "email": "new-student@example.com",
                    "password": "valid-password-123",
                },
                headers={"X-CSRF-Token": self.csrf_token()},
            )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(cursor.execute.call_count, 2)
        stored_hash = cursor.execute.call_args_list[0].args[1][2]
        self.assertNotEqual(stored_hash, "valid-password-123")
        self.assertTrue(check_password_hash(stored_hash, "valid-password-123"))
        connection.commit.assert_called_once()

        duplicate_cursor = MagicMock()
        duplicate_cursor.execute.side_effect = mysql.connector.IntegrityError(
            msg="duplicate email"
        )
        with patch(
            "backend.routes.auth_routes.get_db_connection",
            return_value=nullcontext(connection),
        ), patch(
            "backend.routes.auth_routes.db_cursor",
            return_value=nullcontext(duplicate_cursor),
        ):
            duplicate = self.client.post(
                "/api/auth/register",
                json={
                    "name": "New Student",
                    "email": "new-student@example.com",
                    "password": "valid-password-123",
                },
                headers={"X-CSRF-Token": self.csrf_token()},
            )
        self.assertEqual(duplicate.status_code, 409)
        self.assertIn("already exists", duplicate.get_json()["error"])

    def test_login_logout_and_login_again_preserve_session_authentication(self):
        password = "valid-password-123"
        student = {
            "id": 41,
            "name": "New Student",
            "email": "new-student@example.com",
            "password_hash": generate_password_hash(password),
        }
        connection = MagicMock()
        cursor = MagicMock()
        cursor.fetchone.return_value = student

        with patch(
            "backend.routes.auth_routes.get_db_connection",
            return_value=nullcontext(connection),
        ), patch(
            "backend.routes.auth_routes.db_cursor",
            return_value=nullcontext(cursor),
        ):
            login = self.client.post(
                "/api/auth/login",
                json={"email": student["email"], "password": password},
                headers={"X-CSRF-Token": self.csrf_token()},
            )
            self.assertEqual(login.status_code, 200)
            self.assertEqual(self.client.get("/api/auth/me").get_json()["data"]["id"], 41)

            logout = self.client.post(
                "/api/auth/logout",
                json={},
                headers={"X-CSRF-Token": self.csrf_token()},
            )
            self.assertEqual(logout.status_code, 200)
            self.assertEqual(self.client.get("/api/auth/me").status_code, 401)

            login_again = self.client.post(
                "/api/auth/login",
                json={"email": student["email"], "password": password},
                headers={"X-CSRF-Token": self.csrf_token()},
            )
            self.assertEqual(login_again.status_code, 200)
            current_user = self.client.get("/api/auth/me")
            self.assertEqual(current_user.status_code, 200)
            self.assertEqual(current_user.get_json()["data"]["email"], student["email"])

    def test_invalid_login_is_rejected(self):
        connection = MagicMock()
        cursor = MagicMock()
        cursor.fetchone.return_value = None
        with patch(
            "backend.routes.auth_routes.get_db_connection",
            return_value=nullcontext(connection),
        ), patch(
            "backend.routes.auth_routes.db_cursor",
            return_value=nullcontext(cursor),
        ):
            response = self.client.post(
                "/api/auth/login",
                json={
                    "email": "new-student@example.com",
                    "password": "incorrect-password",
                },
                headers={"X-CSRF-Token": self.csrf_token()},
            )
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.get_json()["error"], "Email or password is incorrect.")

    def test_health_endpoint_explains_database_unavailability(self):
        with patch(
            "backend.app.get_db_connection",
            side_effect=mysql.connector.Error("database unavailable"),
        ):
            response = self.client.get("/api/health")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.get_json()["database"], "unavailable")
        self.assertIn("MYSQL_* settings", response.get_json()["error"])


if __name__ == "__main__":
    unittest.main()
