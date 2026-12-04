import json
from typing import Any


def _json_text_list(value: Any) -> list[str]:
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except json.JSONDecodeError:
            return []
    if not isinstance(value, list):
        return []
    return [item.strip() for item in value if isinstance(item, str) and item.strip()]


def career_features(profile: dict, tracked_skills: list[dict]) -> list[str]:
    profile_skills = _json_text_list(profile.get("technical_skills"))
    interests = _json_text_list(profile.get("interests"))
    skill_descriptions = [
        " ".join(
            value.strip()
            for value in (
                skill.get("name"),
                skill.get("category"),
                skill.get("proficiency"),
                skill.get("learning_goal"),
            )
            if isinstance(value, str) and value.strip()
        )
        for skill in tracked_skills
    ]
    all_skills = profile_skills + [value for value in skill_descriptions if value]
    return [
        profile.get("degree") if isinstance(profile.get("degree"), str) else "",
        profile.get("department") if isinstance(profile.get("department"), str) else "",
        " ".join(dict.fromkeys(all_skills)),
        " ".join(interests),
    ]
