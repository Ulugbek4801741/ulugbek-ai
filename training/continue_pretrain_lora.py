#!/usr/bin/env python3
"""LoRA continued-pretraining for a pinned base model on prepared raw text.

This updates adapter weights only. It does not train a foundation model from
scratch and must run on a GPU machine, never inside the Render web service.
"""
from __future__ import annotations

import argparse
import json
import os
import re
from pathlib import Path

import torch
from datasets import load_dataset
from peft import LoraConfig, TaskType, get_peft_model
from transformers import (
    AutoModelForCausalLM,
    AutoTokenizer,
    DataCollatorForLanguageModeling,
    Trainer,
    TrainingArguments,
)

DEFAULT_MODEL = "Qwen/Qwen2.5-0.5B"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, required=True)
    parser.add_argument("--model", default=os.getenv("BASE_MODEL", DEFAULT_MODEL))
    parser.add_argument("--revision", required=True, help="Immutable 40-character Hugging Face model commit SHA")
    parser.add_argument("--output", type=Path, default=Path("training/output/uzbek-continued-pretrain"))
    parser.add_argument("--epochs", type=float, default=1.0)
    parser.add_argument("--max-length", type=int, default=1024)
    parser.add_argument("--max-steps", type=int, default=200, help="Short bounded run for free notebook sessions")
    parser.add_argument("--save-steps", type=int, default=50)
    parser.add_argument("--resume-from-checkpoint", default=None, help="Checkpoint directory restored from durable Google Drive storage")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if not re.fullmatch(r"[0-9a-fA-F]{7,40}", args.revision):
        raise SystemExit("--revision must be an immutable Hugging Face commit SHA (7–40 hexadecimal characters).")
    if "instruct" in args.model.casefold():
        raise SystemExit("Raw-text continued pretraining must use a base/pretrained checkpoint, not an Instruct model. Use the separate SFT pipeline for instruction tuning.")
    if not torch.cuda.is_available():
        raise SystemExit("GPU/CUDA is required for a real training run; CPU is supported only for debugging.")
    train_file = args.data_dir / "train.jsonl"
    eval_file = args.data_dir / "validation.jsonl"
    manifest_file = args.data_dir / "manifest.json"
    for path in (train_file, eval_file, manifest_file):
        if not path.is_file():
            raise SystemExit(f"Missing prepared dataset artifact: {path}")
    manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
    if not manifest.get("rights_cleared_by_operator") or not manifest.get("license_url"):
        raise SystemExit("Dataset manifest lacks explicit rights review and license provenance.")

    raw = load_dataset("json", data_files={
        "train": str(train_file), "validation": str(eval_file)
    })
    if len(raw["train"]) < 100 or len(raw["validation"]) < 5:
        raise SystemExit("Need at least 100 unique train documents and 5 validation documents.")

    tokenizer = AutoTokenizer.from_pretrained(args.model, revision=args.revision, use_fast=True)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token
    model = AutoModelForCausalLM.from_pretrained(
        args.model,
        revision=args.revision,
        torch_dtype=torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16,
    )
    model.config.use_cache = False
    model.gradient_checkpointing_enable()
    if hasattr(model, "enable_input_require_grads"):
        model.enable_input_require_grads()
    model = get_peft_model(model, LoraConfig(
        task_type=TaskType.CAUSAL_LM,
        r=16,
        lora_alpha=32,
        lora_dropout=0.05,
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
        bias="none",
    ))
    model.print_trainable_parameters()

    def tokenize(batch):
        return tokenizer(batch["text"], truncation=True, max_length=args.max_length)

    tokenized = raw.map(tokenize, batched=True, remove_columns=raw["train"].column_names)
    collator = DataCollatorForLanguageModeling(tokenizer=tokenizer, mlm=False)
    args.output.mkdir(parents=True, exist_ok=True)
    training = TrainingArguments(
        output_dir=str(args.output),
        num_train_epochs=args.epochs,
        max_steps=args.max_steps,
        per_device_train_batch_size=1,
        per_device_eval_batch_size=1,
        gradient_accumulation_steps=16,
        learning_rate=1e-4,
        warmup_ratio=0.03,
        logging_steps=10,
        eval_strategy="steps",
        eval_steps=args.save_steps,
        save_strategy="steps",
        save_steps=args.save_steps,
        save_total_limit=3,
        bf16=torch.cuda.is_bf16_supported(),
        fp16=not torch.cuda.is_bf16_supported(),
        gradient_checkpointing=True,
        report_to="none",
        load_best_model_at_end=True,
        metric_for_best_model="eval_loss",
        greater_is_better=False,
    )
    trainer = Trainer(
        model=model,
        args=training,
        train_dataset=tokenized["train"],
        eval_dataset=tokenized["validation"],
        data_collator=collator,
    )
    trainer.train(resume_from_checkpoint=args.resume_from_checkpoint)
    adapter_dir = args.output / "adapter"
    trainer.save_model(str(adapter_dir))
    tokenizer.save_pretrained(str(adapter_dir))
    result = {
        "base_model": args.model,
        "base_model_revision": args.revision,
        "adapter_type": "LoRA continued-pretraining",
        "dataset_manifest": str(manifest_file),
        "dataset": manifest.get("dataset"),
        "dataset_revision": manifest.get("revision"),
        "license": manifest.get("license"),
        "train_documents": len(raw["train"]),
        "validation_documents": len(raw["validation"]),
        "epochs": args.epochs,
        "max_length": args.max_length,
        "gpu": torch.cuda.get_device_name(0),
        "eval_metrics": trainer.evaluate(),
        "note": "Adapter only. Compare against the unmodified base on a separate held-out benchmark before deployment.",
    }
    (args.output / "training-manifest.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
