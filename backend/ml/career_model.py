import csv
import pickle
from functools import lru_cache
from pathlib import Path

import joblib
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder


BACKEND_ROOT = Path(__file__).resolve().parents[1]
DATASET_PATH = BACKEND_ROOT / "data" / "career_domain_training.csv"
MODEL_PATH = BACKEND_ROOT / "models" / "career_domain_pipeline.joblib"
FEATURE_COLUMNS = ("degree", "department", "technical_skills", "interests")
VALID_DOMAINS = {
    "Software Development",
    "Data Science & AI",
    "Cybersecurity",
    "UI/UX Design",
    "Product & Project Management",
}


class CareerModelUnavailable(RuntimeError):
    """Raised when the trained career model cannot be loaded."""


def create_career_pipeline() -> Pipeline:
    preprocessor = ColumnTransformer(
        transformers=[
            ("categories", OneHotEncoder(handle_unknown="ignore"), [0, 1]),
            (
                "skills",
                TfidfVectorizer(ngram_range=(1, 2), strip_accents="unicode"),
                2,
            ),
            (
                "interests",
                TfidfVectorizer(ngram_range=(1, 2), strip_accents="unicode"),
                3,
            ),
        ]
    )
    return Pipeline(
        steps=[
            ("preprocessing", preprocessor),
            (
                "classifier",
                RandomForestClassifier(
                    n_estimators=300,
                    class_weight="balanced",
                    random_state=42,
                    n_jobs=-1,
                ),
            ),
        ]
    )


def read_training_data(
    dataset_path: Path = DATASET_PATH,
) -> tuple[list[list[str]], list[str]]:
    features: list[list[str]] = []
    labels: list[str] = []
    with dataset_path.open(encoding="utf-8", newline="") as dataset_file:
        reader = csv.DictReader(dataset_file)
        expected_columns = {"source", *FEATURE_COLUMNS, "career_domain"}
        if not reader.fieldnames or not expected_columns.issubset(reader.fieldnames):
            raise ValueError("The career training dataset has an invalid header.")

        for line_number, row in enumerate(reader, start=2):
            if row["source"] != "synthetic_demo":
                raise ValueError(
                    f"Dataset row {line_number} is not marked synthetic_demo."
                )
            domain = row["career_domain"]
            if domain not in VALID_DOMAINS:
                raise ValueError(
                    f"Dataset row {line_number} has an unsupported career domain."
                )
            feature_row = [row[column].strip() for column in FEATURE_COLUMNS]
            if not any(feature_row):
                raise ValueError(f"Dataset row {line_number} has no input features.")
            features.append(feature_row)
            labels.append(domain)

    if not features:
        raise ValueError("The career training dataset is empty.")
    return features, labels


@lru_cache(maxsize=1)
def load_career_model() -> Pipeline:
    try:
        model = joblib.load(MODEL_PATH)
    except FileNotFoundError as error:
        raise CareerModelUnavailable(
            "The career model has not been trained. Run "
            "`python -m backend.ml.train_career_model`."
        ) from error
    except (
        OSError,
        ValueError,
        ImportError,
        AttributeError,
        EOFError,
        pickle.UnpicklingError,
    ) as error:
        raise CareerModelUnavailable(
            "The saved career model could not be loaded."
        ) from error

    if not hasattr(model, "predict_proba") or not hasattr(model, "classes_"):
        raise CareerModelUnavailable("The saved career model is invalid.")
    return model
