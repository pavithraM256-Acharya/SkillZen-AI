import unittest

from backend.utils.validation import bounded_number, valid_date


class ValidationTestCase(unittest.TestCase):
    def test_valid_date_requires_calendar_date_format(self):
        self.assertTrue(valid_date("2026-12-08"))
        self.assertTrue(valid_date(None, optional=True))
        self.assertFalse(valid_date("20261208"))
        self.assertFalse(valid_date("2026-W50-2"))
        self.assertFalse(valid_date("2026-02-30"))

    def test_bounded_number_rejects_non_finite_values(self):
        self.assertEqual(bounded_number("1.5", minimum=0, maximum=24), 1.5)
        self.assertIsNone(bounded_number("nan", minimum=0, maximum=24))
        self.assertIsNone(bounded_number(float("inf"), minimum=0, maximum=24))


if __name__ == "__main__":
    unittest.main()
