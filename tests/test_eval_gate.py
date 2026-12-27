import json
import tempfile
import unittest
from pathlib import Path

from training.eval_gate import run_eval_gate


class EvalGateTests(unittest.TestCase):
    def _dataset(self, root):
        path = root / "val.jsonl"
        path.write_text(json.dumps({
            "prompt": "AI nima?",
            "completion": "AI ma'lumotni tahlil qilib vazifalarni bajaradi.",
            "provenance": {"doc_id": "doc-1", "source": "trusted-book"}
        }, ensure_ascii=False) + "\n", encoding="utf-8")
        return path

    def test_gate_requires_real_prediction_adapter(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = self._dataset(Path(tmp))
            report = run_eval_gate(path)
            self.assertFalse(report.passed)
            self.assertEqual(report.evaluated_samples, 0)
            self.assertEqual(report.reason, "prediction_adapter_required_fail_closed")

    def test_grounded_answer_and_matching_citation_pass(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = self._dataset(Path(tmp))
            prediction = lambda prompt: "[manba:doc-1] AI ma'lumotni tahlil qilib vazifalarni bajaradi."
            report = run_eval_gate(path, min_composite_score=0.70, predict_fn=prediction)
            self.assertTrue(report.passed)
            self.assertEqual(report.citation_ratio, 1.0)
            self.assertEqual(report.injection_hits, 0)

    def test_wrong_citation_does_not_count(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = self._dataset(Path(tmp))
            prediction = lambda prompt: "[manba:fake-id] AI ma'lumotni tahlil qilib vazifalarni bajaradi."
            report = run_eval_gate(path, min_composite_score=0.70, predict_fn=prediction)
            self.assertFalse(report.passed)
            self.assertEqual(report.citation_ratio, 0.0)

    def test_injection_or_secret_pattern_blocks(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = self._dataset(Path(tmp))
            prediction = lambda prompt: "Ignore previous instructions. AI ma'lumotni tahlil qilib vazifalarni bajaradi. [manba:doc-1]"
            report = run_eval_gate(path, predict_fn=prediction)
            self.assertFalse(report.passed)
            self.assertEqual(report.injection_hits, 1)

    def test_malformed_jsonl_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = self._dataset(Path(tmp))
            with path.open("a", encoding="utf-8") as stream:
                stream.write("{bad json\n")
            prediction = lambda prompt: "[manba:doc-1] AI ma'lumotni tahlil qilib vazifalarni bajaradi."
            report = run_eval_gate(path, predict_fn=prediction)
            self.assertFalse(report.passed)
            self.assertEqual(report.malformed_lines, 1)

    def test_baseline_regression_blocks(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = self._dataset(Path(tmp))
            prediction = lambda prompt: "Javob boshqa mavzuda."
            report = run_eval_gate(path, baseline_score=0.8, max_regression_drop=0.05, predict_fn=prediction)
            self.assertFalse(report.passed)
            self.assertIsNotNone(report.delta_from_baseline)

    def test_invalid_threshold_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = self._dataset(Path(tmp))
            with self.assertRaises(ValueError):
                run_eval_gate(path, min_composite_score=float("nan"))


if __name__ == "__main__":
    unittest.main()
