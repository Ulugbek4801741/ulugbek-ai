# ULUGBEK AI — free GPU training runbook

This is a manual, resumable notebook workflow. It is not a 24/7 GPU service.
Free notebook runtimes are temporary, quota-limited and may be unavailable.

## Zero-budget architecture

- Render `ulugbek-ai1`: lightweight API, chat, RAG orchestration and health/status only.
- Neon PostgreSQL: persistent source metadata, approved knowledge, dataset manifests and evaluation results.
- Google Colab Free (first choice) or Kaggle Notebooks (fallback): manually started GPU training jobs.
- Google Drive / Kaggle output: checkpoint and adapter artifact storage. Keep a second copy of each completed adapter.
- Inference: do not promise always-on neural inference for $0. Render Free is not a suitable GPU host. Keep the current retrieval/statistical fallback active until a genuinely free inference host is available, or let the administrator temporarily run a small quantized model locally. Do not route production chat to an untested endpoint.

## Free runtime rules

Google Colab's free GPU availability and usage limits vary. Its managed free runtime is interactive; it must not be repurposed as a remote web-serving backend or persistent worker. Sessions can end, so checkpoints must be saved to Drive. Kaggle is a second manual notebook option; check the current account quota in the notebook UI. Neither is a guaranteed 24/7 service.

## Before any training

1. Verify the dataset card, underlying source rights, privacy terms, attribution requirements and immutable dataset revision.
2. Do not treat ODC-BY database licensing as blanket permission for all included books, web pages, public Telegram posts or other underlying works.
3. Do not train on the Digitaluz corpus until its source-level rights have been checked and recorded by the administrator.
4. Use only content cleared for model training. The script requires `--rights-cleared` as an explicit operator acknowledgement.
5. Keep held-out evaluation questions out of the training data.

## Prepare a rights-cleared corpus

In a Colab GPU notebook, clone the repository branch and install the training requirements:

```bash
!git clone --branch feature/ulugbek-neural-learning-roadmap-2026-12 https://github.com/Ulugbek4801741/ulugbek-ai.git
%cd ulugbek-ai
!pip install -r training/requirements.txt
```

Mount Google Drive and choose a durable output folder:

```python
from google.colab import drive
drive.mount('/content/drive')
OUT = '/content/drive/MyDrive/ulugbek-ai-training'
```

Only after a dataset's source-level rights are reviewed, obtain its immutable 40-character commit SHA from its Hugging Face revision history. Then run the preparation tool with the actual license and attribution details. Do not copy example values blindly:

```bash
!python training/prepare_corpus.py \
  --dataset YOUR_REVIEWED_DATASET_ID \
  --dataset-revision YOUR_40_CHARACTER_DATASET_COMMIT \
  --license-id YOUR_VERIFIED_LICENSE \
  --license-url YOUR_VERIFIED_LICENSE_URL \
  --attribution "YOUR_REQUIRED_ATTRIBUTION" \
  --max-docs 10000 \
  --output-dir "$OUT/corpus" \
  --rights-cleared
```

The final flag is an administrator attestation, not an automatic license check. If the source rights are uncertain, do not pass it.

## Run a short, resumable LoRA experiment

Pin the model to the reviewed immutable Hugging Face commit below. Qwen2.5-0.5B is the Apache-2.0 0.49B base/pretrained checkpoint intended for raw-text continued pretraining; do not substitute the Instruct checkpoint here. This is not a GPT-class model:

```bash
!python training/continue_pretrain_lora.py \
  --data-dir "$OUT/corpus" \
  --model Qwen/Qwen2.5-0.5B \
  --revision 060db64 \
  --output "$OUT/run-01" \
  --max-steps 200 \
  --save-steps 50
```

The script saves a checkpoint every 50 steps. If the notebook disconnects, reconnect the same Drive and resume from the latest complete checkpoint:

```bash
!python training/continue_pretrain_lora.py \
  --data-dir "$OUT/corpus" \
  --model Qwen/Qwen2.5-0.5B \
  --revision 060db64 \
  --output "$OUT/run-01" \
  --max-steps 200 \
  --save-steps 50 \
  --resume-from-checkpoint "$OUT/run-01/checkpoint-100"
```

Replace `checkpoint-100` with the latest checkpoint directory that actually exists. Do not resume from an incomplete/corrupt checkpoint.

## Acceptance gate

A run is not "trained and ready" just because the script exits. Save:
- training manifest and exact base-model revision;
- dataset manifest, license and attribution;
- adapter checksum and checkpoint;
- validation loss and a separate held-out Uzbek benchmark;
- base-vs-adapter comparison, safety checks and human review.

Do not upload an adapter to the production server until it passes evaluation, a compatible inference host exists, and an administrator approves release.
