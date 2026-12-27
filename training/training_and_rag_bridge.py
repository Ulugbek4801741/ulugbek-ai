#!/usr/bin/env python3
"""Safe approved-JSONL bridge: local TF-IDF RAG + provenance + QA-only SFT export.

Standard-library only. Never modifies the input corpus or trains/changes model weights.
"""
from __future__ import annotations
import argparse, hashlib, json, math, re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

VERSION = "1.0.0"
TOKEN = re.compile(r"[\w'-]+", re.UNICODE)
TEXT_FIELDS = ("text", "content", "body", "document", "chunk")
QUESTION_FIELDS = ("question", "prompt", "instruction")
ANSWER_FIELDS = ("answer", "response", "output", "completion")


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def file_sha(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def trust_score(value) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError, OverflowError):
        return 0.0
    return min(1.0, max(0.0, number)) if math.isfinite(number) else 0.0


def clean(value) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


def first(record, fields):
    return next((clean(record.get(key)) for key in fields if clean(record.get(key))), "")


def tokenize(value):
    return [x.casefold() for x in TOKEN.findall(clean(value))]


def read_jsonl(path: Path):
    rows, errors = [], []
    with path.open("r", encoding="utf-8-sig") as stream:
        for line_no, raw in enumerate(stream, 1):
            if not raw.strip():
                continue
            try:
                row = json.loads(raw)
                if not isinstance(row, dict):
                    raise ValueError("record_not_object")
                rows.append(row)
            except (json.JSONDecodeError, ValueError) as exc:
                errors.append({"line": line_no, "error": str(exc)[:180]})
    return rows, errors


def is_approved(row):
    status = clean(row.get("status", row.get("review_status", "approved"))).casefold()
    return status in {"approved", "approve", "accepted"} and row.get("approved") is not False and row.get("is_approved") is not False


def provenance(row, text):
    url = first(row, ("url", "source_url", "uri"))
    source = first(row, ("source", "source_id", "source_name")) or url or "unknown"
    doc_id = first(row, ("doc_id", "document_id", "id"))
    digest = sha(text.encode("utf-8"))
    if not doc_id:
        doc_id = sha((source + "\n" + digest).encode("utf-8"))
    return {"doc_id": doc_id, "source": source, "url": url or None,
            "date": first(row, ("date", "published_at", "collected_at", "created_at")) or None,
            "document_sha256": digest}


def eligible_documents(rows, threshold, counts):
    docs, seen = [], set()
    for key in ("eligible_documents", "not_approved", "below_trust_threshold", "missing_document_text", "duplicate_doc_id"):
        counts.setdefault(key, 0)
    for row in rows:
        if not is_approved(row):
            counts["not_approved"] += 1
            continue
        score = trust_score(row.get("trust_score"))
        if score < threshold:
            counts["below_trust_threshold"] += 1
            continue
        text = first(row, TEXT_FIELDS)
        if not text:
            counts["missing_document_text"] += 1
            continue
        meta = provenance(row, text)
        if meta["doc_id"] in seen:
            counts["duplicate_doc_id"] += 1
            continue
        seen.add(meta["doc_id"])
        docs.append({"text": text, "trust_score": score, "provenance": meta})
        counts["eligible_documents"] += 1
    return docs


def tfidf_search(query, documents, top_k=5):
    terms = tokenize(query)
    limit = max(0, int(top_k))
    if not terms or not documents or limit == 0:
        return []
    tokenized = [tokenize(item["text"]) for item in documents]
    df = Counter()
    for doc in tokenized:
        df.update(set(doc))
    n = len(documents)

    def vector(words):
        freq, result = Counter(words), {}
        for word, count in freq.items():
            if word in df:
                result[word] = (1 + math.log(count)) * (math.log(1 + n / (1 + df[word])) + 1)
        return result

    qv = vector(terms)
    qnorm = math.sqrt(sum(x*x for x in qv.values()))
    if not qnorm:
        return []
    hits = []
    for item, words in zip(documents, tokenized):
        dv = vector(words)
        norm = math.sqrt(sum(x*x for x in dv.values()))
        if not norm:
            continue
        lexical_score = sum(v * dv.get(k, 0) for k, v in qv.items()) / (qnorm * norm)
        trust = trust_score(item.get("trust_score", 0.0))
        score = lexical_score * (0.5 + 0.5 * trust)
        if score > 0:
            hits.append({"score": round(score, 6), "lexical_score": round(lexical_score, 6),
                         "trust_score": trust, **item})
    return sorted(hits, key=lambda x: (-x["score"], x["provenance"]["doc_id"]))[:limit]


def split_for(doc_id, seed, validation_percent):
    digest = sha(f"{seed}:{doc_id}".encode("utf-8"))
    return "validation" if int(digest[:8], 16) % 100 < validation_percent else "train"


def write_jsonl(path, rows):
    with path.open("w", encoding="utf-8", newline="\n") as stream:
        for row in rows:
            stream.write(json.dumps(row, ensure_ascii=False, sort_keys=True, allow_nan=False) + "\n")


def run_export(args):
    source, out = args.input.resolve(), args.output_dir.resolve()
    if not source.is_file() or source == out or source in out.parents:
        raise ValueError("Input JSONL mavjud bo‘lishi, output esa alohida katalogda bo‘lishi kerak.")
    if not math.isfinite(args.min_trust) or not 0 <= args.min_trust <= 1:
        raise ValueError("min-trust 0..1 oralig‘ida chekli son bo‘lishi kerak.")
    if not 0 <= args.validation_percent <= 50:
        raise ValueError("validation-percent 0..50 bo‘lishi kerak.")
    top_k_value = getattr(args, "top_k", 5)
    if isinstance(top_k_value, bool) or not isinstance(top_k_value, int) or top_k_value < 0:
        raise ValueError("top-k manfiy bo‘lmagan butun son bo‘lishi kerak.")
    out.mkdir(parents=True, exist_ok=True)
    rows, errors = read_jsonl(source)
    counts = Counter(records_parsed=len(rows), malformed_lines=len(errors))
    docs = eligible_documents(rows, args.min_trust, counts)
    rag_rows = [{"text": d["text"], "trust_score": d["trust_score"], **d["provenance"]} for d in docs]
    write_jsonl(out / "rag_documents.jsonl", rag_rows)
    query = getattr(args, "query", "retrieval augmented generation asyncio")
    top_k = getattr(args, "top_k", 5)
    rag_hits = tfidf_search(query, docs, top_k)
    write_jsonl(out / "rag_results.jsonl", rag_hits)

    train, validation, seen_pairs = [], [], set()
    for row in rows:
        if not is_approved(row) or trust_score(row.get("trust_score")) < args.min_trust:
            continue
        question, answer = first(row, QUESTION_FIELDS), first(row, ANSWER_FIELDS)
        if not question or not answer:
            counts["sft_skipped_not_qa_pair"] += 1
            continue
        pair_hash = sha((question + "\n" + answer).encode("utf-8"))
        if pair_hash in seen_pairs:
            counts["sft_duplicate_pairs"] += 1
            continue
        seen_pairs.add(pair_hash)
        meta = provenance(row, first(row, TEXT_FIELDS) or answer)
        item = {"prompt": question, "completion": answer, "provenance": meta,
                "trust_score": trust_score(row.get("trust_score"))}
        (validation if split_for(meta["doc_id"], args.seed, args.validation_percent) == "validation" else train).append(item)
    counts.update(sft_pairs=len(train)+len(validation), sft_train=len(train), sft_validation=len(validation))
    write_jsonl(out / "train.jsonl", train)
    write_jsonl(out / "val.jsonl", validation)
    (out / "parse_errors.json").write_text(json.dumps(errors, ensure_ascii=False, indent=2), encoding="utf-8")
    names = ("rag_documents.jsonl", "rag_results.jsonl", "train.jsonl", "val.jsonl", "parse_errors.json")
    outputs = {}
    for name in names:
        path = out / name
        with path.open("r", encoding="utf-8") as stream:
            record_count = sum(1 for line in stream if line.strip())
        outputs[name] = {"sha256": file_sha(path), "records": record_count}
    manifest = {
        "bridge_version": VERSION, "created_at": datetime.now(timezone.utc).isoformat(),
        "input": {"path": str(source), "sha256": file_sha(source)},
        "trust_score": {"minimum": args.min_trust, "invalid_or_non_finite": "0", "finite_out_of_range": "clamped_to_0_1"},
        "split": {"method": "sha256(seed:doc_id) modulo 100", "seed": args.seed,
                  "validation_percent": args.validation_percent},
        "counts": dict(counts), "outputs": outputs,
        "rag_index": "local_tfidf", "rag_query": query, "rag_top_k": top_k,
        "sft_policy": "question_answer_pairs_only",
        "training_started": False, "model_weights_modified": False,
    }
    (out / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2, sort_keys=True), encoding="utf-8")
    return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=Path("knowledge_store/approved_corpus.jsonl"))
    parser.add_argument("--output-dir", type=Path, default=Path("knowledge_store/sft_export"))
    parser.add_argument("--query", default="retrieval augmented generation asyncio")
    parser.add_argument("--top-k", type=int, default=5)
    parser.add_argument("--min-trust", type=float, default=0.75)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--validation-percent", type=int, default=10)
    print(json.dumps(run_export(parser.parse_args()), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
