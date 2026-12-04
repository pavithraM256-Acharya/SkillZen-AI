from flask import Blueprint, current_app, jsonify

from backend.database import get_db_connection
from backend.ml.career_model import CareerModelUnavailable, load_career_model
from backend.utils.auth import get_student_id, login_required
from backend.utils.career import career_features
from backend.utils.db import db_cursor
from backend.utils.responses import error_response


career_bp = Blueprint("career", __name__, url_prefix="/career")


@career_bp.get("/predict")
@login_required
def predict_career_domain():
    student_id = get_student_id()
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(
                """
                SELECT p.degree, p.department, p.technical_skills, p.interests
                FROM students s
                LEFT JOIN student_profiles p ON p.student_id = s.id
                WHERE s.id = %s
                """,
                (student_id,),
            )
            profile = cursor.fetchone()
        if not profile:
            return error_response("Student profile not found.", 404)

        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(
                """
                SELECT s.name, s.category, ss.proficiency, ss.learning_goal
                FROM student_skills ss
                JOIN skills s ON s.id = ss.skill_id
                WHERE ss.student_id = %s
                ORDER BY s.name
                """,
                (student_id,),
            )
            tracked_skills = cursor.fetchall()

    features = career_features(profile, tracked_skills)
    if not any(value.strip() for value in features):
        return error_response(
            "Add your degree, department, technical skills, or interests to your profile "
            "before requesting a career prediction.",
            400,
        )

    try:
        model = load_career_model()
    except CareerModelUnavailable as error:
        current_app.logger.error("Career prediction model unavailable: %s", error)
        return error_response(str(error), 503)

    try:
        predicted_domain = str(model.predict([features])[0])
        raw_probabilities = model.predict_proba([features])[0]
        probabilities = [
            {"domain": str(domain), "probability": round(float(probability), 4)}
            for domain, probability in zip(model.classes_, raw_probabilities)
        ]
    except (TypeError, ValueError):
        current_app.logger.exception("Career model could not process student features.")
        return error_response(
            "The career model could not process the available profile information.",
            503,
        )

    probabilities.sort(key=lambda result: result["probability"], reverse=True)
    predicted_probability = next(
        (
            result["probability"]
            for result in probabilities
            if result["domain"] == predicted_domain
        ),
        None,
    )
    if predicted_probability is None:
        current_app.logger.error("Career model returned a domain without a probability.")
        return error_response("The career model returned an invalid result.", 503)

    return jsonify(
        {
            "data": {
                "predicted_domain": predicted_domain,
                "probability": predicted_probability,
                "probabilities": probabilities,
                "notice": (
                    "These are model estimates, not guarantees. The model was trained "
                    "on synthetic demonstration records and is not validated on "
                    "real student outcomes."
                ),
                "training_data": "synthetic_demo",
            }
        }
    )
