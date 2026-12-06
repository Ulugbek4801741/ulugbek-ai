#!/usr/bin/env python3
"""Prepare a rights-cleared Hugging Face dataset for ULUGBEK AI training.

Streams records, redacts common contact data, deduplicates normalized text,
creates a deterministic train/validation split and records dataset provenance.
The operator remains responsible for verifying license and source-level rights.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

EMAIL_RE = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.I)
PHONE_RE = re.compile(r"(?<!\w)(?:\+?\d[\d ()-]{7,}\d)(?!\w)")
SPACE_RE = re.compile(r"\s+")


def normalize_text(value: Any) -> str:
    text = unicodedata.normalize("NFC", str(value or ""))
    text = EMAIL_RE.sub("[EMAIL]", text)
    text = PHONE_RE.sub("[PHONE]", text)
    return SPACE_RE.sub(" ", text).strip()


def combine_fields(item: dict[str, Any], fields: list[str]) -> str:
    """Combine structured question/answer columns without silently dropping either."""
    parts = []
    for field in fields:
        value = normalize_text(item.get(field, ""))
        if value:
            label = "Savol" if field.casefold() in {"question", "prompt"} else (
                "Javob" if field.casefold() in {"text", "answer", "response"} else field
            )
            parts.append(f"{label}: {value}")
    return "\n".join(parts)


def stable_hash(text: str) -> str:
    return hashlib.sha256(text.casefold().encode("utf-8")).hexdigest()


def write_jsonl(path: Path, rows: Iterable[dict[str, Any]]) -> int:
    count = 0
    with path.open("w", encoding="utf-8") as stream:
        for row in rows:
            stream.write(json.dumps(row, ensure_ascii=False) + "\n")
            count += 1
    return count


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", required=True, help="Hugging Face dataset ID")
    parser.add_argument("--split", default="train")
    parser.add_argument("--text-field", default="text", help="Legacy single text column")
    parser.add_argument("--text-fields", nargs="+", default=None,
                        help="Ordered text columns to combine, e.g. question text")
    parser.add_argument("--max-docs", type=int, default=50000)
    parser.add_argument("--min-chars", type=int, default=100)
    parser.add_argument("--max-chars", type=int, default=20000)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--license-id", required=True)
    parser.add_argument("--license-url", required=True)
    parser.add_argument("--attribution", required=True)
    parser.add_argument("--dataset-revision", required=True,
                        help="Immutable Hugging Face dataset commit SHA (7–40 hex chars)")
    parser.add_argument("--rights-cleared", action="store_true",
                        help="Required acknowledgement after source-level rights/privacy review")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if not args.rights_cleared:
        raise SystemExit("STOP: verify dataset terms, underlying-content rights and privacy first; then pass --rights-cleared.")
    if args.max_docs < 1 or args.min_chars < 1 or args.max_chars < args.min_chars:
        raise SystemExit("Invalid document limits.")
    if not re.fullmatch(r"[0-9a-fA-F]{7,40}", args.dataset_revision):
        raise SystemExit("--dataset-revision must be an immutable 7–40 character commit SHA.")
    if not args.license_url.startswith("https://"):
        raise SystemExit("--license-url must be HTTPS.")
    if not args.attribution.strip() or not args.license_id.strip():
        raise SystemExit("--license-id and --attribution must be non-empty.")
    fields = args.text_fields or [args.text_field]
    if not fields or any(not field.strip() for field in fields):
        raise SystemExit("At least one non-empty text field is required.")
    try:
        from datasets import load_dataset
    except ImportError as exc:
        raise SystemExit("Install training/requirements.txt first (datasets package missing).") from exc

    args.output_dir.mkdir(parents=True, exist_ok=True)
    stream = load_dataset(args.dataset, split=args.split, revision=args.dataset_revision, streaming=True)
    seen: set[str] = set()
    scanned = rejected = duplicates = train_count = validation_count = 0
    collected_at = datetime.now(timezone.utc).isoformat()
    train_path = args.output_dir / "train.jsonl"
    validation_path = args.output_dir / "validation.jsonl"

    with train_path.open("w", encoding="utf-8") as train_file, validation_path.open("w", encoding="utf-8") as validation_file:
        for item in stream:
            if scanned >= args.max_docs:
                break
            scanned += 1
            raw = combine_fields(item, fields) if isinstance(item, dict) else ""
            text = normalize_text(raw)
            if len(text) < args.min_chars or len(text) > args.max_chars:
                rejected += 1
                continue
            digest = stable_hash(text)
            if digest in seen:
                duplicates += 1
                continue
            seen.add(digest)
            row = {
                "text": text,
                "source_dataset": args.dataset,
                "source_revision": args.dataset_revision,
                "source_fields": fields,
                "source_license": args.license_id,
                "source_license_url": args.license_url,
                "attribution": args.attribution,
                "content_sha256": digest,
                "collected_at": collected_at,
            }
            if int(digest[:8], 16) % 100 < 5:
                validation_file.write(json.dumps(row, ensure_ascii=False) + "\n")
                validation_count += 1
            else:
                train_file.write(json.dumps(row, ensure_ascii=False) + "\n")
                train_count += 1

    manifest = {
        "dataset": args.dataset,
        "revision": args.dataset_revision,
        "split": args.split,
        "source_fields": fields,
        "license": args.license_id,
        "license_url": args.license_url,
        "attribution": args.attribution,
        "rights_cleared_by_operator": True,
        "scanned": scanned,
        "rejected_by_length": rejected,
        "duplicates": duplicates,
        "train_documents": train_count,
        "validation_documents": validation_count,
        "pii_redaction": ["email", "phone"],
        "created_at": collected_at,
        "note": "Dataset card license and operator approval are recorded; underlying rights/privacy should be reviewed. Preserve attribution and indicate changes.",
    }
    (args.output_dir / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(json.dumps(manifest, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
