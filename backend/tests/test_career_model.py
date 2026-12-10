import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from backend.ml.career_model import VALID_DOMAINS, read_training_data
from backend.ml.train_career_model import train_and_evaluate


class CareerModelTrainingTestCase(unittest.TestCase):
    def test_dataset_is_labelled_synthetic_and_balanced(self):
        features, labels = read_training_data()
        self.assertEqual(len(features), 110)
        self.assertEqual(set(labels), VALID_DOMAINS)
        self.assertEqual({label: labels.count(label) for label in VALID_DOMAINS}, {
            label: 22 for label in VALID_DOMAINS
        })
        self.assertTrue(all(any(row) for row in features))

    def test_training_evaluates_holdout_and_saves_pipeline(self):
        with TemporaryDirectory() as temp_dir:
            model_path = Path(temp_dir) / "career-model.joblib"
            with patch("backend.ml.train_career_model.MODEL_PATH", model_path):
                results = train_and_evaluate()
            self.assertTrue(model_path.is_file())

        self.assertEqual(results["records"], 110)
        self.assertEqual(results["training_records"], 82)
        self.assertEqual(results["test_records"], 28)
        self.assertGreaterEqual(results["accuracy"], 0)
        self.assertLessEqual(results["accuracy"], 1)
        self.assertIn("macro avg", results["classification_report"])
        self.assertEqual(Path(results["model_path"]), model_path)


if __name__ == "__main__":
    unittest.main()
