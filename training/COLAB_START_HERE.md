# ULUGBEK AI neural training — Colab

1. Open the notebook: [ULUGBEK_AI_COLAB_NEURAL_TRAINING.ipynb](./ULUGBEK_AI_COLAB_NEURAL_TRAINING.ipynb).
2. In Google Colab, select **Runtime → Change runtime type → T4 GPU** (if available).
3. Run the first setup cells and mount Google Drive.
4. Before training, choose a Hugging Face dataset with a fixed 40-character revision. Review the dataset card, underlying source works, privacy, license and attribution obligations. Do not use a dataset merely because its database card says ODC-BY or another license.
5. Fill in the dataset/license/attribution fields. Set `RIGHTS_CLEARED = True` only after the review is complete.
6. The notebook rejects small corpora (<1,000 train documents, <50 validation documents or <1,000,000 train characters). Increase the corpus only with reviewed material.
7. Run the preparation and training cells. Checkpoints, model cache, adapter and checksums are stored in Google Drive. Rerun after a disconnected session to resume from the newest checkpoint.

## What this creates

A LoRA adapter for the pinned `Qwen/Qwen2.5-0.5B` base model (revision `060db64`). It is not a newly trained foundation model and is not ChatGPT-class. The current Render Free service is only the lightweight API/RAG host; it is not the GPU trainer.

## Release gate

Do not set `neuralWeightsTrained=true` in production merely because a training process ended. Require a complete adapter, training manifest, held-out Uzbek/English/Russian benchmark, base-vs-adapter comparison, safety review, artifact checksum and an approved inference host. Production integration must be a separate reviewed change. The current n-gram model remains the fallback.

Free Colab GPU availability and session duration are variable. This notebook automates preparation/training/checkpointing **inside a started Colab session**; it cannot start or keep a free GPU session running 24/7.
