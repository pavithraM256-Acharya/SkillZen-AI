import re
import secrets

from flask import Blueprint, jsonify, request, session
from mysql.connector import IntegrityError
from werkzeug.security import check_password_hash, generate_password_hash

from backend.database import get_db_connection
from backend.utils.auth import login_required
from backend.utils.db import db_cursor
from backend.utils.responses import error_response
from backend.utils.validation import clean_text, json_object


auth_bp = Blueprint("auth", __name__, url_prefix="/auth")
EMAIL_PATTERN = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


@auth_bp.get("/csrf")
def csrf_token():
    token = session.get("csrf_token")
    if not token:
        token = secrets.token_urlsafe(32)
        session["csrf_token"] = token
    return jsonify({"csrf_token": token})


@auth_bp.post("/register")
def register():
    payload = json_object()
    if payload is None:
        return error_response("A JSON request body is required.", 400)
    name = clean_text(payload.get("name"), maximum=120, required=True)
    email = clean_text(payload.get("email"), maximum=254, required=True)
    password = payload.get("password")
    if not name or not email or not EMAIL_PATTERN.fullmatch(email):
        return error_response("A valid name and email address are required.", 400)
    if not isinstance(password, str) or len(password) < 10 or len(password) > 128:
        return error_response("Password must contain between 10 and 128 characters.", 400)

    try:
        with get_db_connection() as connection:
            with db_cursor(connection) as cursor:
                cursor.execute(
                    "INSERT INTO students (name, email, password_hash) VALUES (%s, %s, %s)",
                    (name, email.lower(), generate_password_hash(password)),
                )
                student_id = cursor.lastrowid
                cursor.execute(
                    "INSERT INTO student_profiles (student_id) VALUES (%s)",
                    (student_id,),
                )
            connection.commit()
    except IntegrityError:
        return error_response("An account with this email already exists.", 409)

    session.clear()
    session["student_id"] = student_id
    session["csrf_token"] = secrets.token_urlsafe(32)
    return jsonify({"data": {"id": student_id, "name": name, "email": email.lower()}}), 201


@auth_bp.post("/login")
def login():
    payload = json_object()
    if payload is None:
        return error_response("A JSON request body is required.", 400)
    email = clean_text(payload.get("email"), maximum=254, required=True)
    password = payload.get("password")
    if not email or not EMAIL_PATTERN.fullmatch(email) or not isinstance(password, str):
        return error_response("A valid email address and password are required.", 400)

    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(
                "SELECT id, name, email, password_hash FROM students WHERE email = %s",
                (email.lower(),),
            )
            student = cursor.fetchone()
    if not student or not check_password_hash(student["password_hash"], password):
        return error_response("Email or password is incorrect.", 401)

    session.clear()
    session["student_id"] = student["id"]
    session["csrf_token"] = secrets.token_urlsafe(32)
    return jsonify({"data": {"id": student["id"], "name": student["name"], "email": student["email"]}})


@auth_bp.post("/logout")
@login_required
def logout():
    session.clear()
    return jsonify({"data": {"message": "Logged out."}})


@auth_bp.get("/me")
@login_required
def current_user():
    with get_db_connection() as connection:
        with db_cursor(connection, dictionary=True) as cursor:
            cursor.execute(
                "SELECT id, name, email FROM students WHERE id = %s",
                (session["student_id"],),
            )
            student = cursor.fetchone()
    if not student:
        session.clear()
        return error_response("The student account no longer exists.", 401)
    return jsonify({"data": student})
