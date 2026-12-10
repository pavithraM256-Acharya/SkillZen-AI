"""Validation and result helpers for persisted placement mock tests."""

import json
import random
from statistics import mean

from backend.utils.placement_practice import (
    ANSWER_CHOICES,
    PRACTICE_QUESTIONS,
)


MOCK_TEST_CATEGORIES = ("Aptitude", "Technical", "Mixed")
MOCK_TEST_DIFFICULTIES = ("Easy", "Medium", "Hard")
MOCK_TEST_DURATIONS = (300, 600, 900, 1200)


def select_mock_questions(category, difficulty):
    question_sections = {
        "Aptitude": {"aptitude"},
        "Technical": {"technical"},
        "Mixed": {"aptitude", "technical"},
    }
    if category not in MOCK_TEST_CATEGORIES:
        raise ValueError("test_category must be Aptitude, Technical, or Mixed.")
    if difficulty not in MOCK_TEST_DIFFICULTIES:
        raise ValueError("difficulty must be Easy, Medium, or Hard.")
    selected = [
        dict(question)
        for question in PRACTICE_QUESTIONS
        if question["section"] in question_sections[category]
        and question["difficulty"] == difficulty
    ]
    return random.SystemRandom().sample(selected, len(selected))


def public_mock_question(question):
    return {
        key: value
        for key, value in question.items()
        if key not in {"correct_answer", "explanation"}
    }


def decode_json_column(value):
    if isinstance(value, str):
        return json.loads(value)
    return value


def validate_mock_answers(question_snapshot, answers):
    if not isinstance(answers, list):
        raise ValueError("answers must be a list.")
    if len(answers) > len(question_snapshot):
        raise ValueError("answers contains more entries than the test.")

    question_ids = {question["id"] for question in question_snapshot}
    validated = {}
    for item in answers:
        if not isinstance(item, dict) or set(item) != {"question_id", "answer"}:
            raise ValueError("Each answer must contain only question_id and answer.")
        question_id = item["question_id"]
        answer = item["answer"]
        if not isinstance(question_id, str) or question_id not in question_ids:
            raise ValueError("An answer references a question outside this test.")
        if question_id in validated:
            raise ValueError("Each question may be answered only once.")
        if not isinstance(answer, str) or answer not in ANSWER_CHOICES:
            raise ValueError("answer must be one of A, B, C, or D.")
        validated[question_id] = answer
    return validated


def build_mock_result(question_snapshot, answers, status, time_taken_seconds):
    review = []
    correct_count = 0
    incorrect_count = 0
    for question in question_snapshot:
        selected_answer = answers.get(question["id"])
        correct_answer = question["correct_answer"]
        correct = selected_answer == correct_answer
        if correct:
            correct_count += 1
        elif selected_answer is not None:
            incorrect_count += 1
        review.append(
            {
                "question_id": question["id"],
                "category": question["category"],
                "difficulty": question["difficulty"],
                "prompt": question["prompt"],
                "options": question["options"],
                "selected_answer": selected_answer,
                "selected_text": (
                    question["options"].get(selected_answer)
                    if selected_answer is not None
                    else None
                ),
                "correct_answer": correct_answer,
                "correct_text": question["options"][correct_answer],
                "correct": correct,
                "explanation": question["explanation"],
            }
        )
    total_questions = len(question_snapshot)
    unanswered_count = total_questions - correct_count - incorrect_count
    return {
        "total_questions": total_questions,
        "correct_answers": correct_count,
        "incorrect_answers": incorrect_count,
        "unanswered_questions": unanswered_count,
        "score": correct_count,
        "percentage": round(correct_count * 100 / total_questions, 2),
        "time_taken_seconds": time_taken_seconds,
        "status": status,
        "review": review,
    }


def build_performance_summary(rows):
    categories = {
        category: []
        for category in MOCK_TEST_CATEGORIES
    }
    percentages = [float(row["percentage"]) for row in rows]
    scores = [int(row["score"]) for row in rows]
    for row in rows:
        categories[row["test_category"]].append(float(row["percentage"]))

    category_performance = {
        category: {
            "attempts": len(values),
            "average_percentage": round(mean(values), 2) if values else None,
        }
        for category, values in categories.items()
    }
    recent = rows[-10:]
    trend = {"direction": "insufficient_data", "delta_percentage": None}
    if len(percentages) >= 2:
        midpoint = len(percentages) // 2
        earlier_average = mean(percentages[:midpoint])
        recent_average = mean(percentages[midpoint:])
        delta = round(recent_average - earlier_average, 2)
        trend = {
            "direction": (
                "improving" if delta > 1
                else "declining" if delta < -1
                else "stable"
            ),
            "delta_percentage": delta,
        }

    return {
        "total_tests": len(rows),
        "average_score": round(mean(scores), 2) if scores else None,
        "best_score": max(scores) if scores else None,
        "average_percentage": round(mean(percentages), 2) if percentages else None,
        "best_percentage": max(percentages) if percentages else None,
        "trend": trend,
        "category_performance": category_performance,
        "recent_performance": [
            {
                "test_category": row["test_category"],
                "difficulty": row["difficulty"],
                "score": int(row["score"]),
                "total_questions": int(row["total_questions"]),
                "percentage": float(row["percentage"]),
                "status": row["effective_status"],
                "started_at": row["started_at"],
            }
            for row in recent
        ],
    }
