# Approved corpus → local RAG / SFT bridge

This is an offline utility, not a training worker. It never mutates the source corpus, starts LoRA, or modifies model weights.

## Existing project paths

- Input: `knowledge_store/approved_corpus.jsonl`
- Output: `knowledge_store/sft_export/`
- SFT splits: `train.jsonl` and `val.jsonl`
- RAG export and retrieval: `rag_documents.jsonl`, `rag_results.jsonl`
- Audit: `parse_errors.json`, `manifest.json`

## Run

Defaults use the paths above:

```bash
python -m unittest discover -s tests -p 'test_training_and_rag_bridge.py' -v
python training/training_and_rag_bridge.py
```

Override the query or paths when needed:

```bash
python training/training_and_rag_bridge.py --input knowledge_store/approved_corpus.jsonl --output-dir knowledge_store/sft_export --query "retrieval augmented generation asyncio" --top-k 5
```

The input corpus is not currently committed to this repository. Supply the real reviewed file at runtime; do not add private corpus data to Git.

## Rules

- RAG includes approved records with effective finite `trust_score >= 0.75`.
- Invalid / NaN / infinite trust scores become 0; finite values are clamped to 0–1.
- Malformed JSONL rows are skipped and recorded with line numbers.
- Local TF-IDF search returns source, URL, date, doc_id and SHA-256 provenance.
- SFT exports only explicit question/prompt/instruction + answer/response/output pairs. Article text alone is never an assistant completion.
- Train/validation assignment is deterministic by SHA-256(seed + doc_id).
- Manifest records input/output hashes, counts, query, split settings and bridge version.
- LoRA training remains a separate, manually approved process.
