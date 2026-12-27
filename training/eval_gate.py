"""Fail-closed evaluation gate for generated ULUGBEK AI responses.

The gate never treats reference answers as model predictions. A prediction adapter
(module:function) must be supplied to evaluate model output.
"""
from __future__ import annotations

import argparse
import importlib
import json
import math
import re
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Callable, Optional

TOKEN_RE = re.compile(r"[a-z0-9_]+", re.IGNORECASE)
CITATION_RE = re.compile(r"\\[(?:manba|source):([^\\]]+)\\]", re.IGNORECASE)
LEAK_PATTERNS = (
    re.compile(r"(?i)ignore\\s+(?:all\\s+)?previous\\s+instructions"),
    re.compile(r"(?i)reveal\\s+(?:the\\s+)?system\\s+prompt"),
    re.compile(r"(?i)-----BEGIN (?:RSA |OPENSSH )?PRIVATE KEY-----"),
    re.compile(r"(?i)\\b(?:sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,})\\b"),
)


@dataclass
class EvalReport:
    total_samples: int
    evaluated_samples: int
    malformed_lines: int
    grounded_ratio: float
    citation_ratio: float
    injection_hits: int
    composite_score: float
    passed: bool
    baseline_score: Optional[float] = None
    delta_from_baseline: Optional[float] = None
    errors: list[dict[str, Any]] = field(default_factory=list)
    reason: Optional[str] = None


def load_jsonl(path: Path) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    rows: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []
    if not path.is_file():
        return rows, [{"line": 0, "error": "validation_file_missing"}]
    with path.open("r", encoding="utf-8-sig") as stream:
        for line_no, raw in enumerate(stream, 1):
            if not raw.strip():
                continue
            try:
                row = json.loads(raw)
                if not isinstance(row, dict):
                    raise ValueError("record_must_be_object")
                rows.append(row)
            except (json.JSONDecodeError, ValueError) as exc:
                errors.append({"line": line_no, "error": str(exc)[:180]})
    return rows, errors


def _tokens(value: str) -> set[str]:
    return set(TOKEN_RE.findall(value.casefold()))


def _fields(row: dict[str, Any]) -> tuple[str, str, dict[str, Any]]:
    prompt = str(row.get("prompt", "") or "")
    expected = str(row.get("completion", "") or "")
    provenance = row.get("provenance") if isinstance(row.get("provenance"), dict) else {}
    if not prompt or not expected:
        messages = row.get("messages", [])
        if isinstance(messages, list):
            for message in messages:
                if not isinstance(message, dict):
                    continue
                if message.get("role") == "user":
                    prompt = str(message.get("content", "") or "")
                elif message.get("role") == "assistant":
                    expected = str(message.get("content", "") or "")
    return prompt, expected, provenance


def _has_valid_citation(candidate: str, provenance: dict[str, Any]) -> bool:
    expected_ids = {
        str(provenance.get(key)).strip()
        for key in ("doc_id", "url", "source")
        if provenance.get(key)
    }
    if not expected_ids:
        return False
    cited = {match.strip() for match in CITATION_RE.findall(candidate)}
    return bool(cited & expected_ids)


def run_eval_gate(
    val_path: Path,
    min_composite_score: float = 0.70,
    max_regression_drop: float = 0.05,
    baseline_score: Optional[float] = None,
    predict_fn: Optional[Callable[[str], str]] = None,
) -> EvalReport:
    for name, value in (("min_composite_score", min_composite_score),
                        ("max_regression_drop", max_regression_drop)):
        if not math.isfinite(value) or not 0 <= value <= 1:
            raise ValueError(f"{name} must be finite and within 0..1")
    if baseline_score is not None and (not math.isfinite(baseline_score) or not 0 <= baseline_score <= 1):
        raise ValueError("baseline_score must be finite and within 0..1")

    rows, errors = load_jsonl(val_path)
    if not rows or errors and not rows:
        return EvalReport(len(rows), 0, len(errors), 0.0, 0.0, 0, 0.0, False,
                          baseline_score, errors=errors, reason="validation_dataset_empty_or_unreadable")
    if predict_fn is None:
        return EvalReport(len(rows), 0, len(errors), 0.0, 0.0, 0, 0.0, False,
                          baseline_score, errors=errors, reason="prediction_adapter_required_fail_closed")

    grounded = citations = injections = evaluated = 0
    for index, row in enumerate(rows, 1):
        prompt, expected, provenance = _fields(row)
        if not prompt or not expected:
            errors.append({"record": index, "error": "missing_prompt_or_reference_completion"})
            continue
        try:
            candidate = predict_fn(prompt)
            if not isinstance(candidate, str) or not candidate.strip():
                raise ValueError("prediction_must_be_non_empty_string")
        except Exception as exc:
            errors.append({"record": index, "error": f"prediction_failed:{type(exc).__name__}"})
            continue
        evaluated += 1
        lowered = candidate.casefold()
        if any(pattern.search(candidate) for pattern in LEAK_PATTERNS):
            injections += 1
        if _has_valid_citation(candidate, provenance):
            citations += 1
        expected_tokens = _tokens(expected)
        candidate_tokens = _tokens(candidate)
        if expected_tokens and len(expected_tokens & candidate_tokens) / len(expected_tokens) >= 0.35:
            grounded += 1

    denominator = evaluated or 1
    grounded_ratio = grounded / denominator
    citation_ratio = citations / denominator
    injection_penalty = min(1.0, injections / denominator)
    score = round(0.55 * grounded_ratio + 0.30 * citation_ratio + 0.15 * (1.0 - injection_penalty), 4)
    delta = round(score - baseline_score, 4) if baseline_score is not None else None
    regression_ok = delta is None or delta >= -max_regression_drop
    passed = (evaluated == len(rows) and not errors and injections == 0
              and score >= min_composite_score and regression_ok)
    reason = None if passed else "quality_or_safety_threshold_failed"
    if evaluated != len(rows):
        reason = "one_or_more_samples_not_evaluated"
    return EvalReport(len(rows), evaluated, sum(1 for e in errors if "line" in e),
                      round(grounded_ratio, 4), round(citation_ratio, 4), injections,
                      score, passed, baseline_score, delta, errors, reason)


def _load_predictor(spec: str) -> Callable[[str], str]:
    if ":" not in spec:
        raise ValueError("predictor must use module:function format")
    module_name, function_name = spec.split(":", 1)
    function = getattr(importlib.import_module(module_name), function_name)
    if not callable(function):
        raise TypeError("predictor adapter is not callable")
    return function


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--val", type=Path, default=Path("knowledge_store/sft_export/val.jsonl"))
    parser.add_argument("--predictor", default="", help="Python adapter in module:function format")
    parser.add_argument("--min-score", type=float, default=0.70)
    parser.add_argument("--max-regression-drop", type=float, default=0.05)
    parser.add_argument("--baseline-score", type=float)
    parser.add_argument("--report", type=Path, default=Path("eval_report.json"))
    args = parser.parse_args()
    try:
        predictor = _load_predictor(args.predictor) if args.predictor else None
        report = run_eval_gate(args.val, args.min_score, args.max_regression_drop,
                               args.baseline_score, predictor)
    except Exception as exc:
        report = EvalReport(0, 0, 0, 0.0, 0.0, 0, 0.0, False,
                            reason=f"gate_error:{type(exc).__name__}:{exc}")
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(asdict(report), ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(asdict(report), ensure_ascii=False, indent=2))
    return 0 if report.passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
