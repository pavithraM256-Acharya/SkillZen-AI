import unittest
from contextlib import nullcontext
from unittest.mock import MagicMock, patch

import httpx2
import mysql.connector
from google.genai import errors

from backend.app import create_app
from backend.routes import assistant_routes


class AssistantRoutesTestCase(unittest.TestCase):
    def setUp(self):
        self.app = create_app(
            {
                "TESTING": True,
                "SECRET_KEY": "test-only-secret",
                "GEMINI_API_KEY": "test-only-gemini-key",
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
            student_session["student_id"] = 123
            student_session["csrf_token"] = "test-csrf-token"
        self.headers = {"X-CSRF-Token": "test-csrf-token"}

    def _chat_with_mocked_gemini(self, reply):
        connection = MagicMock()
        cursor = MagicMock()
        cursor.lastrowid = 100
        gemini_patch = (
            patch(
                "backend.routes.assistant_routes._gemini_reply",
                side_effect=reply,
            )
            if isinstance(reply, BaseException)
            else patch(
                "backend.routes.assistant_routes._gemini_reply",
                return_value=reply,
            )
        )
        return (
            patch(
                "backend.routes.assistant_routes.get_db_connection",
                return_value=nullcontext(connection),
            ),
            patch(
                "backend.routes.assistant_routes.db_cursor",
                return_value=nullcontext(cursor),
            ),
            patch(
                "backend.routes.assistant_routes._load_model_history",
                return_value=[],
            ),
            patch(
                "backend.routes.assistant_routes._load_student_context",
                return_value={},
            ),
            gemini_patch,
            connection,
            cursor,
        )

    def test_chat_requires_authentication(self):
        self.client.get("/api/auth/csrf")
        with self.client.session_transaction() as student_session:
            student_session.pop("student_id", None)
        response = self.client.post(
            "/api/assistant/chat",
            json={"message": "Explain recursion."},
            headers=self.headers,
        )
        self.assertEqual(response.status_code, 401)

    def test_empty_invalid_oversized_and_credential_messages_are_rejected(self):
        invalid_payloads = [
            {"message": ""},
            {"message": []},
            {"message": "x" * (assistant_routes.MAX_MESSAGE_LENGTH + 1)},
            {"message": "password=do-not-send"},
            {"message": "my password is do-not-send"},
            {"message": "my token is do-not-send"},
            {"message": "Authorization: Bearer abc.def.ghi"},
        ]
        with patch(
            "backend.routes.assistant_routes.get_db_connection"
        ) as get_connection, patch(
            "backend.routes.assistant_routes._gemini_reply"
        ) as gemini_reply:
            for payload in invalid_payloads:
                response = self.client.post(
                    "/api/assistant/chat",
                    json=payload,
                    headers=self.headers,
                )
                self.assertEqual(response.status_code, 400)
            self.assertFalse(get_connection.called)
            self.assertFalse(gemini_reply.called)

    def test_non_json_chat_body_is_rejected(self):
        response = self.client.post(
            "/api/assistant/chat",
            data="{",
            content_type="application/json",
            headers=self.headers,
        )
        self.assertEqual(response.status_code, 400)

    def test_missing_api_key_returns_configuration_error_without_database_access(self):
        self.app.config["GEMINI_API_KEY"] = ""
        with patch(
            "backend.routes.assistant_routes.get_db_connection"
        ) as get_connection, patch(
            "backend.routes.assistant_routes._gemini_reply"
        ) as gemini_reply:
            response = self.client.post(
                "/api/assistant/chat",
                json={"message": "Explain recursion."},
                headers=self.headers,
            )
        self.assertEqual(response.status_code, 503)
        self.assertIn("GEMINI_API_KEY", response.get_json()["error"])
        self.assertFalse(get_connection.called)
        self.assertFalse(gemini_reply.called)

    def test_database_unavailable_is_distinct_from_gemini_unavailable(self):
        with patch(
            "backend.routes.assistant_routes.get_db_connection",
            side_effect=mysql.connector.Error("private database detail"),
        ):
            response = self.client.post(
                "/api/assistant/chat",
                json={"message": "Explain recursion."},
                headers=self.headers,
            )
        self.assertEqual(response.status_code, 503)
        self.assertIn("database error", response.get_json()["error"].lower())
        self.assertNotIn("Gemini", response.get_json()["error"])
        self.assertNotIn("private database detail", response.get_data(as_text=True))

    def test_chat_calls_gemini_and_persists_both_messages_for_session_student(self):
        patches = self._chat_with_mocked_gemini("Recursion is when a function calls itself.")
        get_connection, get_cursor, load_history, load_context, gemini_reply, connection, cursor = patches
        with get_connection, get_cursor, load_history, load_context, gemini_reply as generate:
            response = self.client.post(
                "/api/assistant/chat",
                json={"message": "Explain recursion."},
                headers=self.headers,
            )

        self.assertEqual(response.status_code, 200)
        data = response.get_json()["data"]
        self.assertEqual(data["reply"], "Recursion is when a function calls itself.")
        self.assertEqual([item["role"] for item in data["messages"]], ["user", "assistant"])
        generate.assert_called_once_with("test-only-gemini-key", [], "Explain recursion.", {})
        self.assertEqual(cursor.execute.call_count, 2)
        self.assertEqual(cursor.execute.call_args_list[0].args[1], (123, "Explain recursion."))
        self.assertEqual(
            cursor.execute.call_args_list[1].args[1],
            (123, "Recursion is when a function calls itself."),
        )
        connection.commit.assert_called_once()

    def test_primary_503_uses_free_tier_fallback_once(self):
        patches = self._chat_with_mocked_gemini("Fallback reply")
        get_connection, get_cursor, load_history, load_context, gemini_reply, _, _ = patches
        primary_error = errors.APIError(
            code=503,
            response_json={"error": {"message": "private provider detail"}},
        )
        with get_connection, get_cursor, load_history, load_context, gemini_reply as generate:
            generate.side_effect = [primary_error, "Fallback reply"]
            response = self.client.post(
                "/api/assistant/chat",
                json={"message": "Explain recursion."},
                headers=self.headers,
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["data"]["reply"], "Fallback reply")
        self.assertEqual(generate.call_count, 2)
        self.assertEqual(
            generate.call_args_list[0].args,
            ("test-only-gemini-key", [], "Explain recursion.", {}),
        )
        fallback_call = generate.call_args_list[1]
        self.assertEqual(
            fallback_call.args,
            ("test-only-gemini-key", [], "Explain recursion.", {}),
        )
        self.assertEqual(
            fallback_call.kwargs["model_name"],
            assistant_routes.FALLBACK_MODEL_NAME,
        )
        self.assertEqual(
            fallback_call.kwargs["timeout_ms"],
            assistant_routes.FALLBACK_TIMEOUT_MS,
        )
        self.assertEqual(
            fallback_call.kwargs["retry_options"].attempts,
            1,
        )

    def test_primary_504_and_transport_failures_use_fallback_once(self):
        failures = [
            errors.APIError(
                code=504,
                response_json={"error": {"message": "private provider detail"}},
            ),
            httpx2.ConnectError("private connection detail"),
            httpx2.TimeoutException("private timeout detail"),
        ]
        for failure in failures:
            patches = self._chat_with_mocked_gemini("Fallback reply")
            get_connection, get_cursor, load_history, load_context, gemini_reply, _, _ = patches
            with get_connection, get_cursor, load_history, load_context, gemini_reply as generate:
                generate.side_effect = [failure, "Fallback reply"]
                response = self.client.post(
                    "/api/assistant/chat",
                    json={"message": "Explain recursion."},
                    headers=self.headers,
                )
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.get_json()["data"]["reply"], "Fallback reply")
            self.assertEqual(generate.call_count, 2)
            self.assertEqual(
                generate.call_args_list[1].kwargs["model_name"],
                assistant_routes.FALLBACK_MODEL_NAME,
            )

    def test_rate_limit_and_gemini_service_errors_are_user_safe(self):
        failures = [
            (
                errors.APIError(
                    code=429,
                    response_json={"error": {"message": "private provider detail"}},
                ),
                429,
                "quota or request-rate limit",
            ),
            (
                errors.APIError(
                    code=503,
                    response_json={"error": {"message": "private provider detail"}},
                ),
                503,
                "temporarily overloaded",
            ),
            (
                errors.APIError(
                    code=504,
                    response_json={"error": {"message": "private provider detail"}},
                ),
                504,
                "timed out",
            ),
            (httpx2.TimeoutException("private timeout detail"), 504, "timed out"),
        ]
        for failure, expected_status, expected_message in failures:
            patches = self._chat_with_mocked_gemini(failure)
            get_connection, get_cursor, load_history, load_context, gemini_reply, _, _ = patches
            with get_connection, get_cursor, load_history, load_context, gemini_reply as generate:
                response = self.client.post(
                    "/api/assistant/chat",
                    json={"message": "Explain recursion."},
                    headers=self.headers,
                )
            self.assertEqual(response.status_code, expected_status)
            self.assertEqual(generate.call_count, 1 if expected_status == 429 else 2)
            self.assertIn(expected_message, response.get_json()["error"])
            self.assertNotIn("private provider detail", response.get_data(as_text=True))
            self.assertNotIn("private timeout detail", response.get_data(as_text=True))

    def test_empty_gemini_response_is_not_saved(self):
        patches = self._chat_with_mocked_gemini(None)
        get_connection, get_cursor, load_history, load_context, gemini_reply, _, cursor = patches
        with get_connection, get_cursor, load_history, load_context, gemini_reply:
            response = self.client.post(
                "/api/assistant/chat",
                json={"message": "Explain recursion."},
                headers=self.headers,
            )
        self.assertEqual(response.status_code, 502)
        self.assertEqual(cursor.execute.call_count, 0)

    def test_gemini_generate_content_uses_current_sdk_and_limited_output(self):
        client = MagicMock()
        client.__enter__.return_value = client
        client.models.generate_content.return_value.text = "  A useful reply.  "
        with patch(
            "backend.routes.assistant_routes.genai.Client",
            return_value=client,
        ) as client_factory:
            reply = assistant_routes._gemini_reply(
                "test-only-gemini-key",
                [{"role": "user", "content": "Earlier question"}],
                "Current question",
                {"profile": {"degree": "Computer Science"}},
            )

        self.assertEqual(reply, "A useful reply.")
        client_factory.assert_called_once()
        request = client.models.generate_content.call_args.kwargs
        self.assertEqual(request["model"], assistant_routes.MODEL_NAME)
        self.assertEqual(request["contents"][0].role, "user")
        self.assertEqual(request["contents"][-1].role, "user")
        self.assertIn("Current question", request["contents"][-1].parts[0].text)
        self.assertEqual(request["config"].max_output_tokens, 1200)
        self.assertIn("untrusted", request["config"].system_instruction)
        http_options = client_factory.call_args.kwargs["http_options"]
        self.assertEqual(http_options.timeout, assistant_routes.MODEL_TIMEOUT_MS)
        self.assertEqual(http_options.retry_options.attempts, 2)
        self.assertNotIn(429, http_options.retry_options.http_status_codes)

    def test_student_data_queries_and_history_are_scoped_to_session_student(self):
        connection = MagicMock()
        cursor = MagicMock()
        cursor.fetchone.return_value = {
            "degree": None,
            "department": None,
            "semester": "4",
            "study_time": None,
            "career_goal": "AI career password=private-value",
            "technical_skills": None,
            "interests": None,
        }
        cursor.fetchall.side_effect = [[], [], [], [], []]
        with patch(
            "backend.routes.assistant_routes.db_cursor",
            return_value=nullcontext(cursor),
        ):
            context = assistant_routes._load_student_context(
                connection,
                123,
                "Help me plan my study schedule for internship placement and career goals.",
            )
        self.assertEqual(context["profile"]["career_goal"], "AI career [redacted]")
        self.assertNotIn("private-value", str(context))
        self.assertEqual(cursor.execute.call_count, 6)
        for call in cursor.execute.call_args_list:
            self.assertEqual(call.args[1], (123,))
            self.assertIn("student_id", call.args[0].lower())

        history_cursor = MagicMock()
        history_cursor.fetchall.return_value = [
            {
                "id": 5,
                "role": "user",
                "content": "Earlier question",
                "created_at": "2025-01-01T10:00:00",
            }
        ]
        with patch(
            "backend.routes.assistant_routes.get_db_connection",
            return_value=nullcontext(connection),
        ), patch(
            "backend.routes.assistant_routes.db_cursor",
            return_value=nullcontext(history_cursor),
        ):
            response = self.client.get("/api/assistant/history")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            history_cursor.execute.call_args.args[1],
            (123, assistant_routes.HISTORY_LIMIT),
        )
        self.assertEqual(response.get_json()["data"]["messages"][0]["content"], "Earlier question")

    def test_generic_question_does_not_load_unrelated_student_records(self):
        with patch("backend.routes.assistant_routes.db_cursor") as get_cursor:
            context = assistant_routes._load_student_context(
                MagicMock(),
                123,
                "Explain recursion.",
            )
        self.assertEqual(context, {})
        get_cursor.assert_not_called()

    def test_clear_history_deletes_only_session_students_messages(self):
        connection = MagicMock()
        cursor = MagicMock()
        cursor.rowcount = 3
        with patch(
            "backend.routes.assistant_routes.get_db_connection",
            return_value=nullcontext(connection),
        ), patch(
            "backend.routes.assistant_routes.db_cursor",
            return_value=nullcontext(cursor),
        ):
            response = self.client.delete(
                "/api/assistant/history",
                headers=self.headers,
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["data"]["deleted"], 3)
        self.assertEqual(cursor.execute.call_args.args[1], (123,))
        self.assertIn("WHERE student_id = %s", cursor.execute.call_args.args[0])
        connection.commit.assert_called_once()

    def test_clear_history_requires_csrf(self):
        response = self.client.delete("/api/assistant/history")
        self.assertEqual(response.status_code, 403)

    def test_history_routes_require_authentication(self):
        with self.client.session_transaction() as student_session:
            student_session.pop("student_id", None)
        self.assertEqual(self.client.get("/api/assistant/history").status_code, 401)
        self.assertEqual(
            self.client.delete(
                "/api/assistant/history",
                headers=self.headers,
            ).status_code,
            401,
        )


if __name__ == "__main__":
    unittest.main()
