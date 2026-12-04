import hmac
import logging
import secrets

import mysql.connector
from flask import Flask, jsonify, request, session
from flask_cors import CORS
from werkzeug.exceptions import HTTPException

from backend.config import Config
from backend.database import get_db_connection
from backend.routes.analytics_routes import analytics_bp
from backend.routes.assistant_routes import assistant_bp
from backend.routes.auth_routes import auth_bp
from backend.routes.career_routes import career_bp
from backend.routes.internship_routes import internships_bp
from backend.routes.notification_routes import notifications_bp
from backend.routes.placement_routes import placement_bp
from backend.routes.planner_routes import planner_bp
from backend.routes.profile_routes import profile_bp
from backend.routes.skill_routes import skills_bp
from backend.routes.task_routes import tasks_bp


def create_app(test_config: dict | None = None) -> Flask:
    app = Flask(__name__)
    app.config.from_object(Config)
    if test_config:
        app.config.update(test_config)
    if not app.config.get("SECRET_KEY"):
        if app.config["APP_ENV"] == "production":
            raise RuntimeError("FLASK_SECRET_KEY must be configured in production.")
        app.config["SECRET_KEY"] = secrets.token_hex(32)
        app.logger.warning("Using an ephemeral development session key.")

    CORS(
        app,
        resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}},
        supports_credentials=True,
        allow_headers=["Content-Type", "X-CSRF-Token"],
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    )

    api_blueprints = (
        (auth_bp, "/api/auth"),
        (assistant_bp, "/api/assistant"),
        (profile_bp, "/api/profile"),
        (tasks_bp, "/api/tasks"),
        (planner_bp, "/api/planner"),
        (skills_bp, "/api/skills"),
        (internships_bp, "/api/internships"),
        (placement_bp, "/api/placement"),
        (notifications_bp, "/api/notifications"),
        (analytics_bp, "/api/analytics"),
        (career_bp, "/api/career"),
    )
    for blueprint, url_prefix in api_blueprints:
        app.register_blueprint(blueprint, url_prefix=url_prefix)

    @app.before_request
    def protect_state_changes():
        if request.path.startswith("/api/") and request.method in {"POST", "PUT", "PATCH", "DELETE"}:
            expected = session.get("csrf_token", "")
            supplied = request.headers.get("X-CSRF-Token", "")
            if not expected or not hmac.compare_digest(expected, supplied):
                return jsonify({"error": "A valid CSRF token is required."}), 403
        return None

    @app.get("/api/health")
    def health():
        try:
            with get_db_connection() as connection:
                with connection.cursor() as cursor:
                    cursor.execute("SELECT 1")
                    cursor.fetchone()
        except mysql.connector.Error:
            app.logger.exception("Database health check failed.")
            return jsonify(
                {
                    "status": "unavailable",
                    "database": "unavailable",
                    "error": (
                        "The database health check failed. Verify that MySQL is running "
                        "and the MYSQL_* settings in .env are correct."
                    ),
                }
            ), 503
        return jsonify({"status": "ok", "database": "connected"}), 200

    @app.errorhandler(mysql.connector.Error)
    def handle_database_error(error):
        app.logger.exception("A database operation failed.", exc_info=error)
        return jsonify(
            {
                "error": (
                    "A database error prevented this request. Verify that MySQL is running "
                    "and the MYSQL_* settings in .env are correct."
                )
            }
        ), 503

    @app.errorhandler(404)
    def handle_not_found(_error):
        return jsonify({"error": "The requested resource was not found."}), 404

    @app.errorhandler(HTTPException)
    def handle_http_error(error):
        return jsonify({"error": error.description}), error.code

    @app.errorhandler(Exception)
    def handle_unexpected_error(error):
        app.logger.exception("An unexpected API error occurred.")
        return jsonify({"error": "An unexpected server error occurred."}), 500

    return app


app = create_app()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    app.run(
        host="127.0.0.1",
        port=int(__import__("os").getenv("FLASK_PORT", "5000")),
        debug=app.config["APP_ENV"] == "development",
    )
