import unittest
from contextlib import nullcontext
from unittest.mock import MagicMock, patch
from urllib.parse import urlparse

from mysql.connector import IntegrityError

from backend.app import create_app
from backend.utils.skill_catalog import (
    SKILL_CATALOG,
    SKILL_CATEGORIES,
    analyze_skill_gaps,
)


class SkillCatalogTestCase(unittest.TestCase):
    def test_catalogue_covers_categories_resources_and_project_levels(self):
        self.assertEqual(
            set(SKILL_CATEGORIES),
            {
                "Programming",
                "Web Development",
                "Database",
                "AI/ML",
                "Core Computer Science",
                "Soft Skills",
            },
        )
        self.assertTrue(set(SKILL_CATEGORIES).issubset({skill["category"] for skill in SKILL_CATALOG}))
        for skill in SKILL_CATALOG:
            self.assertTrue(skill["description"])
            self.assertTrue(skill["resources"])
            self.assertEqual(
                {project["difficulty"] for project in skill["projects"]},
                {"Beginner", "Intermediate", "Advanced"},
            )
            for resource in skill["resources"]:
                self.assertTrue(resource["title"])
                self.assertTrue(resource["provider"])
                self.assertTrue(resource["type"])
                self.assertEqual(urlparse(resource["url"]).scheme, "https")
                self.assertTrue(urlparse(resource["url"]).netloc)

    def test_gap_analysis_handles_missing_goal_and_empty_profile(self):
        for career_goal in (None, ""):
            result = analyze_skill_gaps(career_goal, [])
            self.assertEqual(result["status"], "missing_goal")
            self.assertIsNone(result["domain"])
            self.assertEqual(result["skills_to_develop"], [])
            self.assertIn("career goal", result["message"])

    def test_gap_analysis_matches_populated_profile(self):
        result = analyze_skill_gaps("Software Engineer", ["Python", "SQL"])

        self.assertEqual(result["status"], "matched")
        self.assertEqual(result["domain"], "Software Development")
        self.assertEqual(result["tracked_expected_skills"], ["Python", "SQL"])
        self.assertIn("Data Structures & Algorithms", result["skills_to_develop"])
        self.assertNotIn("Python", result["skills_to_develop"])

    def test_gap_analysis_handles_unknown_goal_and_preserves_tracked_skills(self):
        result = analyze_skill_gaps("Marine Biologist", ["Python"])

        self.assertEqual(result["status"], "unknown_goal")
        self.assertIsNone(result["domain"])
        self.assertEqual(result["tracked_skills"], ["Python"])
        self.assertEqual(result["skills_to_develop"], [])


class SkillExplorerRouteTestCase(unittest.TestCase):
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

    def test_explorer_requires_authentication(self):
        response = self.client.get("/api/skills/explorer")

        self.assertEqual(response.status_code, 401)

    @patch("backend.routes.skill_routes.db_cursor")
    @patch("backend.routes.skill_routes.get_db_connection")
    def test_explorer_uses_session_student_profile_and_tracked_skills(
        self, get_connection, get_cursor
    ):
        connection = MagicMock()
        profile_cursor = MagicMock()
        profile_cursor.fetchone.return_value = {"career_goal": "Web Developer"}
        skills_cursor = MagicMock()
        skills_cursor.fetchall.return_value = [{"name": "HTML & CSS"}]
        get_connection.return_value = nullcontext(connection)
        get_cursor.side_effect = [
            nullcontext(profile_cursor),
            nullcontext(skills_cursor),
        ]
        with self.client.session_transaction() as student_session:
            student_session["student_id"] = 234

        response = self.client.get("/api/skills/explorer")

        self.assertEqual(response.status_code, 200)
        data = response.get_json()["data"]
        self.assertEqual(data["gap_analysis"]["domain"], "Web Development")
        self.assertIn("HTML & CSS", data["gap_analysis"]["tracked_expected_skills"])
        self.assertIn("React", data["gap_analysis"]["skills_to_develop"])
        self.assertEqual(data["categories"], list(SKILL_CATEGORIES))
        self.assertTrue(data["skills"])
        self.assertEqual(profile_cursor.execute.call_args.args[1], (234,))
        self.assertEqual(skills_cursor.execute.call_args.args[1], (234,))


class ExistingSkillRoutesTestCase(unittest.TestCase):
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
            student_session["csrf_token"] = "test-csrf-token"
        self.headers = {"X-CSRF-Token": "test-csrf-token"}

    @patch("backend.routes.skill_routes.db_cursor")
    @patch("backend.routes.skill_routes.get_db_connection")
    def test_list_skills_remains_student_scoped(self, get_connection, get_cursor):
        connection = MagicMock()
        cursor = MagicMock()
        cursor.fetchall.return_value = [{"id": 8, "name": "Python", "category": "Programming"}]
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)

        response = self.client.get("/api/skills")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["data"][0]["name"], "Python")
        self.assertEqual(cursor.execute.call_args.args[1], (234,))

    @patch("backend.routes.skill_routes.db_cursor")
    @patch("backend.routes.skill_routes.get_db_connection")
    def test_explored_catalog_skill_uses_existing_create_api(self, get_connection, get_cursor):
        connection = MagicMock()
        cursor = MagicMock()
        cursor.lastrowid = 41
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)
        explored_skill = next(skill for skill in SKILL_CATALOG if skill["id"] == "python")

        response = self.client.post(
            "/api/skills",
            json={
                "name": explored_skill["name"],
                "category": explored_skill["category"],
                "progress": 0,
                "proficiency": "beginner",
                "learning_goal": "",
            },
            headers=self.headers,
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.get_json()["data"]["id"], 41)
        self.assertEqual(response.get_json()["data"]["name"], explored_skill["name"])
        self.assertEqual(cursor.execute.call_args_list[1].args[1][0], 234)
        connection.commit.assert_called_once()

    @patch("backend.routes.skill_routes.db_cursor")
    @patch("backend.routes.skill_routes.get_db_connection")
    def test_create_skill_preserves_duplicate_conflict_response(self, get_connection, get_cursor):
        connection = MagicMock()
        cursor = MagicMock()
        cursor.execute.side_effect = [None, IntegrityError("duplicate")]
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)

        response = self.client.post(
            "/api/skills",
            json={"name": "Python", "category": "Programming", "progress": 0},
            headers=self.headers,
        )

        self.assertEqual(response.status_code, 409)
        self.assertEqual(
            response.get_json(),
            {"error": "This skill is already being tracked."},
        )
        connection.commit.assert_not_called()

    @patch("backend.routes.skill_routes.db_cursor")
    @patch("backend.routes.skill_routes.get_db_connection")
    def test_update_skill_keeps_existing_progress_contract(self, get_connection, get_cursor):
        connection = MagicMock()
        read_cursor = MagicMock()
        read_cursor.fetchone.return_value = {
            "skill_id": 7,
            "name": "Python",
            "category": "Programming",
            "progress": 10,
            "proficiency": "beginner",
            "learning_goal": "Practice",
        }
        write_cursor = MagicMock()
        write_cursor.lastrowid = 7
        get_connection.return_value = nullcontext(connection)
        get_cursor.side_effect = [
            nullcontext(read_cursor),
            nullcontext(write_cursor),
        ]

        response = self.client.put(
            "/api/skills/8",
            json={
                "name": "Python",
                "category": "Programming",
                "progress": 55,
                "proficiency": "intermediate",
                "learning_goal": "Practice",
            },
            headers=self.headers,
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["data"]["progress"], 55)
        self.assertEqual(response.get_json()["data"]["proficiency"], "intermediate")
        self.assertEqual(read_cursor.execute.call_args.args[1], (8, 234))
        connection.commit.assert_called_once()

    @patch("backend.routes.skill_routes.db_cursor")
    @patch("backend.routes.skill_routes.get_db_connection")
    def test_delete_skill_remains_student_scoped(self, get_connection, get_cursor):
        connection = MagicMock()
        cursor = MagicMock()
        cursor.rowcount = 1
        get_connection.return_value = nullcontext(connection)
        get_cursor.return_value = nullcontext(cursor)

        response = self.client.delete("/api/skills/8", headers=self.headers)

        self.assertEqual(response.status_code, 204)
        self.assertEqual(cursor.execute.call_args.args[1], (8, 234))
        connection.commit.assert_called_once()
