import json
import tempfile
import unittest
from pathlib import Path

from training.prepare_corpus import combine_fields, normalize_text, stable_hash, write_jsonl


class CorpusPreparationTests(unittest.TestCase):
    def test_normalization_redacts_contact_details_and_normalizes_unicode(self):
        value = "  Salom   cafe\u0301! email: person@example.com phone +1 202 555 0188  "
        result = normalize_text(value)
        self.assertIn("café", result)
        self.assertIn("[EMAIL]", result)
        self.assertIn("[PHONE]", result)
        self.assertNotIn("person@example.com", result)

    def test_hash_is_stable_and_case_insensitive(self):
        self.assertEqual(stable_hash("Salom"), stable_hash("salom"))

    def test_combine_question_and_answer_fields(self):
        result = combine_fields({
            "question": "Sun’iy intellekt nima?",
            "text": "Sun’iy intellekt — mashinalarning aqlli vazifalarni bajarish qobiliyati."
        }, ["question", "text"])
        self.assertIn("Savol: Sun’iy intellekt nima?", result)
        self.assertIn("Javob: Sun’iy intellekt", result)

    def test_combine_fields_omits_empty_values(self):
        self.assertEqual(combine_fields({"question": "", "text": "Javob"}, ["question", "text"]), "Javob: Javob")

    def test_jsonl_writer_writes_utf8_records(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "rows.jsonl"
            count = write_jsonl(target, [{"text": "O‘zbekcha salom"}])
            self.assertEqual(count, 1)
            rows = [json.loads(line) for line in target.read_text(encoding="utf-8").splitlines()]
            self.assertEqual(rows[0]["text"], "O‘zbekcha salom")


if __name__ == "__main__":
    unittest.main()
