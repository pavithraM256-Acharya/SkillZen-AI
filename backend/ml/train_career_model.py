import joblib
from sklearn.base import clone
from sklearn.metrics import accuracy_score, classification_report
from sklearn.model_selection import train_test_split

from backend.ml.career_model import (
    BACKEND_ROOT,
    MODEL_PATH,
    create_career_pipeline,
    read_training_data,
)


def train_and_evaluate() -> dict[str, object]:
    features, labels = read_training_data()
    x_train, x_test, y_train, y_test = train_test_split(
        features,
        labels,
        test_size=0.25,
        random_state=42,
        stratify=labels,
    )

    evaluation_model = create_career_pipeline()
    evaluation_model.fit(x_train, y_train)
    predictions = evaluation_model.predict(x_test)
    accuracy = accuracy_score(y_test, predictions)
    report = classification_report(
        y_test,
        predictions,
        labels=sorted(set(labels)),
        zero_division=0,
    )

    production_model = clone(create_career_pipeline())
    production_model.fit(features, labels)
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(production_model, MODEL_PATH)

    return {
        "records": len(features),
        "training_records": len(x_train),
        "test_records": len(x_test),
        "accuracy": accuracy,
        "classification_report": report,
        "model_path": str(MODEL_PATH),
    }


def main() -> None:
    results = train_and_evaluate()
    print(f"Dataset records: {results['records']}")
    print(
        f"Train/test records: {results['training_records']}/"
        f"{results['test_records']}"
    )
    print(f"Synthetic holdout accuracy: {results['accuracy']:.4f}")
    print("Classification report (synthetic holdout):")
    print(results["classification_report"])
    model_path = MODEL_PATH.relative_to(BACKEND_ROOT)
    print(f"Saved full-data pipeline: {model_path.as_posix()}")


if __name__ == "__main__":
    main()
