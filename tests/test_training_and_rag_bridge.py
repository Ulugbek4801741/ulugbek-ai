import json, math, tempfile, unittest
from argparse import Namespace
from pathlib import Path
from training.training_and_rag_bridge import eligible_documents, read_jsonl, run_export, split_for, tfidf_search, trust_score


class BridgeTests(unittest.TestCase):
    def test_trust_score_nan_inf_invalid_and_clamp(self):
        self.assertEqual(trust_score(float("nan")), 0)
        self.assertEqual(trust_score(float("inf")), 0)
        self.assertEqual(trust_score("bad"), 0)
        self.assertEqual(trust_score(2), 1)
        self.assertEqual(trust_score(-1), 0)
        self.assertTrue(math.isfinite(trust_score(.8)))

    def test_split_is_deterministic(self):
        self.assertEqual(split_for("doc-1", 42, 10), split_for("doc-1", 42, 10))
        self.assertIn(split_for("doc-1", 42, 10), {"train", "validation"})

    def test_rag_search_returns_provenance(self):
        docs = [
            {"text": "Buxoro tarixiy shahar me'moriy obidalar", "trust_score": .9,
             "provenance": {"doc_id": "a", "source": "wiki", "url": "https://example.org/a", "date": "2026-01-01", "document_sha256": "abc"}},
            {"text": "Python dasturlash tili va kod yozish", "trust_score": .8,
             "provenance": {"doc_id": "b", "source": "docs", "url": None, "date": None, "document_sha256": "def"}},
        ]
        hit = tfidf_search("Buxoro tarixiy", docs)[0]
        self.assertEqual(hit["provenance"]["doc_id"], "a")
        self.assertIn("url", hit["provenance"])

    def test_malformed_json_does_not_stop_and_article_not_sft(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); src = root / "approved_corpus.jsonl"
            src.write_text("\n".join([
                '{"doc_id":"article","text":"Maqola matni RAG uchun foydali.","trust_score":0.9,"status":"approved","url":"https://example.org/a"}',
                '{bad json',
                '{"doc_id":"qa","question":"AI nima?","answer":"AI aqlli vazifalarni bajaradi.","trust_score":0.95,"status":"approved","url":"https://example.org/q"}',
                '{"doc_id":"low","text":"Past ishonchli matn.","trust_score":0.2,"status":"approved"}',
            ]) + "\n", encoding="utf-8")
            result = run_export(Namespace(input=src, output_dir=root/"out", min_trust=.75, seed=42, validation_percent=10))
            self.assertEqual(result["counts"]["malformed_lines"], 1)
            self.assertEqual(result["counts"]["below_trust_threshold"], 1)
            rag = [json.loads(x) for x in (root/"out"/"rag_documents.jsonl").read_text().splitlines() if x]
            qa = [json.loads(x) for name in ("train.jsonl","val.jsonl") for x in (root/"out"/name).read_text().splitlines() if x]
            self.assertEqual(len(rag), 1)
            self.assertTrue((root/"out"/"rag_results.jsonl").exists())
            self.assertEqual(len(qa), 1)
            self.assertEqual(qa[0]["prompt"], "AI nima?")
            self.assertEqual(qa[0]["completion"], "AI aqlli vazifalarni bajaradi.")
            self.assertIn("document_sha256", qa[0]["provenance"])
            self.assertFalse(result["model_weights_modified"])
            self.assertTrue((root/"out"/"parse_errors.json").exists())


    def test_rag_trust_weight_and_top_k(self):
        docs = [
            {"text": "Buxoro tarixiy shahar", "trust_score": 0.2,
             "provenance": {"doc_id": "low", "source": "a"}},
            {"text": "Buxoro tarixiy shahar", "trust_score": 0.95,
             "provenance": {"doc_id": "high", "source": "b"}},
        ]
        hits = tfidf_search("Buxoro tarixiy", docs, top_k=2)
        self.assertEqual(hits[0]["provenance"]["doc_id"], "high")
        self.assertEqual(tfidf_search("Buxoro", docs, top_k=0), [])

    def test_export_rejects_non_finite_min_trust(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            src = root / "corpus.jsonl"
            src.write_text('{"doc_id":"x","text":"x","trust_score":1,"status":"approved"}\\n', encoding="utf-8")
            with self.assertRaises(ValueError):
                run_export(Namespace(input=src, output_dir=root/"out", min_trust=float("nan"),
                                     seed=42, validation_percent=10, top_k=5))
\n    def test_non_object_and_pending_are_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp)/"corpus.jsonl"
            src.write_text('{"doc_id":"pending","text":"Pending text","trust_score":1,"status":"pending-review"}\n[]\n', encoding="utf-8")
            rows, errors = read_jsonl(src)
            counts = {}
            docs = eligible_documents(rows, .75, counts)
            self.assertEqual(docs, [])
            self.assertEqual(counts["eligible_documents"], 0)
            self.assertEqual(errors[0]["line"], 2)


if __name__ == "__main__":
    unittest.main()
