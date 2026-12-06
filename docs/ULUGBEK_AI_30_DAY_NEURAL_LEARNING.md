# ULUGBEK AI: 30-day Uzbek-first neural learning plan

Status: architecture and execution plan. This document does not claim that a neural model has already been trained or deployed.

## Current verified baseline (2026-12-06)

- Production web service: `ulugbek-ai1` on Render, currently Free plan, one instance.
- Main app repository: `Ulugbek4801741/ulugbek-ai`, default branch `main`.
- Runtime health supplied by the administrator: 163 corpus sources, 368 unique sentences, 275 sampled training sentences, 1,117 Uzbek vocabulary items, and `neuralWeightsTrained: false`.
- Current statistical model: `local-word-ngram-language-model`. It learns token co-occurrence statistics, not GPT-style semantic representations.
- The repository already contains a LoRA SFT starter: `training/train_lora.py`, based on `Qwen/Qwen2.5-0.5B-Instruct`. It requires at least 50 reviewed instruction examples and recommends 1,000+; it is not currently a completed training run.
- Corpus storage is integrated with Neon PostgreSQL. Model weights/adapters are separate artifacts and must not be stored in the web service's ephemeral filesystem.

## Why the current learner appears busy but makes little progress

1. `modules/open-language-sources.js` sets a one-hour source refresh interval.
2. Tatoeba uses six fixed keyword queries per language and caps the current intake at 120 Uzbek, 50 English, and 30 Russian sentences per sync.
3. Wikipedia article collection is limited to three fixed article titles per language.
4. A source sync that finds only duplicates adds no new training examples.
5. The language cognition engine caps its in-memory training corpus at 4,000 sources, 30,000 sentences, and 300,000 tokens.
6. The resulting n-gram model explicitly reports `neuralWeightsTrained: false`. Repeating its training cycle cannot turn it into a neural LLM.

## Target architecture

### A. Production inference (Render web service)

Keep the existing production web service lightweight. It should provide:
- authentication, chat API, rate limits, provider routing and safety policy;
- RAG retrieval from Neon PostgreSQL (approved knowledge only for factual claims);
- model gateway to a separately hosted inference endpoint;
- model/version/latency/error telemetry;
- graceful fallback when the inference provider is unavailable.

Do not download or train a multi-billion-parameter model inside the Free Render web service.

### B. Model serving (separate GPU-capable host)

Serve a pinned, licensed open-weight instruction model behind an authenticated HTTPS endpoint. Initial candidate:
- `Qwen/Qwen2.5-0.5B-Instruct`, Apache-2.0, as a low-cost technical baseline.
- Evaluate a 1.5B–3B candidate only after measuring Uzbek quality and GPU memory. Do not assume a small model will match GPT, Gemini, Claude or DeepSeek.

The existing provider router supports OpenAI-compatible endpoints. The inference host should expose that protocol, so the app can use it without putting model weights on Render.

### C. Data pipeline

Separate the following data types:
1. Raw language text for continued pretraining (only after rights and privacy review).
2. Reviewed instruction/answer pairs for supervised fine-tuning.
3. Approved factual documents for RAG.
4. Held-out evaluation examples that are never used for training.

Every record must retain dataset name, exact source URL/revision, author/attribution when supplied, license identifier and URL, language, collection timestamp, content hash, and review state. Deduplicate before tokenization. Never auto-approve factual claims just because text was used for language training.

Candidate corpus requiring rights review:
- Hugging Face dataset `Digitaluz/uzbek-language-corpus` reports 5,637,052 documents and about 6.06 billion words, with ODC-BY metadata. This is a promising lead, not an automatic ingestion approval. ODC-BY covers database rights and does not automatically clear copyright/privacy rights in each underlying work. Verify the dataset card, source-level rights, terms, and attribution before using any substantial content for model training.
- Tatoeba remains useful for sentence patterns and language examples. Preserve its per-sentence CC BY 2.0 FR / CC0 attribution metadata.
- Other corpora (OPUS, Universal Dependencies, Leipzig, Common Voice, FLEURS) must be reviewed dataset-by-dataset; do not treat a catalog entry as a blanket license.

### D. Training stages

1. **Continued pretraining (optional, GPU required):** adapt the base model to high-quality Uzbek text using a causal language-model objective. Use LoRA/QLoRA first; keep the base weights immutable.
2. **Supervised fine-tuning:** use curated Uzbek-first instruction examples (initial target: 1,000–5,000 reviewed examples; 60/25/15 language mix where multilingual training is used).
3. **Evaluation:** compare the base model and adapter on a fixed held-out Uzbek benchmark. Measure instruction following, spelling, factuality, reasoning, refusal quality, latency, and regression in English/Russian.
4. **Release gate:** deploy an adapter only if it improves the held-out score without safety or factuality regressions. Keep rollback to the prior adapter.

Do not train on model-generated answers as ground truth without human review. Do not scrape private systems or bypass robots, authentication, paywalls, or source restrictions.

## 30-day execution plan

### Days 1–3: baseline and rights
- Pin base-model revision and verify its license.
- Build a 200–500 question Uzbek evaluation set, with separate train/validation/test splits.
- Inspect candidate datasets and record source-level rights.
- Measure the current base model before any training.

### Days 4–7: ingestion and storage
- Add streaming corpus preparation with deterministic deduplication, PII filtering, language/script metadata, attribution, and manifest.
- Store raw source metadata and corpus manifests in Neon; store large training shards and adapter artifacts in durable object storage or a versioned artifact store.
- Keep factual approval separate from training eligibility.

### Days 8–14: first training run
- Run a small LoRA continued-pretraining experiment on a rights-cleared subset.
- Run SFT on at least 1,000 reviewed instruction examples if the dataset is ready.
- Save adapter, tokenizer revision, dataset manifest, hyperparameters, GPU type, and evaluation results.

### Days 15–21: quality and reliability
- Compare base vs adapter on held-out tests.
- Fix data contamination, duplication, script imbalance, hallucinations, and Uzbek morphology issues.
- Add model endpoint health checks, timeout/retry limits, rate limits, and provider fallback.

### Days 22–30: controlled release
- Deploy to a staging endpoint first.
- Run chat, load, latency, safety, and rollback tests.
- Release only after an administrator approves the candidate and all checks pass.
- Display the real model name, revision, parameter count, adapter version, and last successful evaluation in Admin Console.

## Realistic 30-day outcome

A realistic goal is a working Uzbek-first assistant using an existing pretrained model, RAG over the persistent knowledge store, and a measured LoRA adapter if enough licensed data and GPU time are available. A new GPT/Gemini/Claude-scale foundation model from scratch in one month is not realistic with the current Render Free service and the current corpus.

## Zero-budget execution mode\n\nA zero-dollar budget changes the training and serving design:\n- Use manually started Google Colab Free sessions first, Kaggle Notebooks as a fallback. Their GPU availability is temporary and quota-limited; they are training workspaces, not persistent GPU servers.\n- Save checkpoints and final adapters to durable user-controlled storage such as Google Drive, then keep a second verified copy.\n- Train in short chunks with checkpoint resume; do not depend on a single long session.\n- Keep Render as a lightweight API/RAG service. Do not attempt to load a 0.5B+ model into the production Free web instance or run a free notebook as a public inference server.\n- With $0 budget, always-on neural inference cannot be guaranteed. Keep the current safe fallback until an actually available, free inference host or user-controlled local runtime is verified.\n- Hugging Face Inference Providers are not a dependable zero-cost production solution; check the current account credit balance and provider billing before enabling.\n\n## Required infrastructure

- Existing Render web service remains the lightweight API/orchestrator.
- Neon PostgreSQL remains the source of truth for corpus metadata, approved knowledge, and training manifests.
- Durable object storage for dataset shards and model adapters.
- Separate GPU training and inference compute. A phone or Free Render instance is not an appropriate training host.
- API keys/tokens are stored only as Render secrets; never in GitHub files or client code.

## Acceptance criteria

- [ ] Current base-model benchmark saved before training.
- [ ] Dataset rights and attribution verified for every imported dataset.
- [ ] At least 1,000 reviewed Uzbek instruction examples, or an explicit documented reason why the first run is smaller.
- [ ] Training run completed on GPU and adapter artifact checksum recorded.
- [ ] Held-out evaluation shows measurable improvement over the base model.
- [ ] Chat uses the neural model endpoint, not the n-gram model, for generated responses.
- [ ] RAG citations point to approved sources only.
- [ ] Production deploy and rollback tested on the intended service only.
- [ ] Admin status distinguishes n-gram statistics, base neural model, adapter training, and inference readiness.

## Safety and change control

- Work on a feature branch and open a pull request.
- Do not write directly to `main`.
- Do not deploy or alter other Render services as part of this work.
- Do not expose secrets, credentials, private user data, or training examples containing personal information.
- Keep all new source material pending review until license, privacy, and quality checks pass.
