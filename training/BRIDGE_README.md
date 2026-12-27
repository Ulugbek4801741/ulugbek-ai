# Approved corpus → local RAG / SFT bridge

This is an offline export utility, not a training worker. It does not change the source corpus, start training, or modify model weights.

## Run

```bash
python -m unittest discover -s tests -p 'test_training_and_rag_bridge.py' -v
python training/training_and_rag_bridge.py --input data/approved_corpus.jsonl --output-dir data/bridge-export
```

The input corpus is not currently committed to this repository. Supply the real, reviewed JSONL path at runtime; do not add private corpus data to Git.

## Rules

- RAG includes approved records with finite effective `trust_score >= 0.75`.
- Invalid / NaN / infinite trust scores become 0; finite values are clamped to 0–1.
- Malformed JSONL rows are skipped and recorded with line numbers in `parse_errors.json`.
- Local TF-IDF results include source, URL, date, doc_id and SHA-256 provenance.
- SFT exports only explicit question/prompt/instruction + answer/response/output pairs. Article text alone is never an assistant completion.
- Train/validation assignment is deterministic by SHA-256(seed + doc_id).
- `manifest.json` records input/output hashes, counts, split settings and bridge version.
- LoRA training remains a separate, manually approved process.
