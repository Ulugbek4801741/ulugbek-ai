# Evaluation gate and isolated watchdog

This optional layer does not replace the existing Node.js application container.

## Evaluation contract

- training/eval_gate.py reads the generated val.jsonl dataset.
- It requires a real prediction adapter passed as --predictor module:function.
- It never substitutes the expected completion for a model prediction.
- Citations count only when [manba:doc_id] or [source:doc_id] matches a provenance doc_id, source, or URL in that validation record.
- Missing datasets, malformed JSONL rows, adapter errors, missing predictions, unsafe output patterns, quality failures, and baseline regressions fail closed.
- A failed gate exits non-zero and must block model promotion. It does not automatically modify a corpus, model weights, deployment, or rollback state.

## Compose stack

The root Dockerfile is the existing Node.js production image. Do not replace it with a Python image. The optional docker-compose.eval.yml starts that Node service and a separate Python watchdog built from training/Dockerfile.eval.

Commands:

    docker compose -f docker-compose.eval.yml config
    docker compose -f docker-compose.eval.yml up --build

The watchdog checks /api/health and runs evaluation periodically. Its validation data mount is read-only. It observes failures only; it does not kill, restart, or mutate the Node service.

Place a generated validation file at knowledge_store/sft_export/val.jsonl before expecting evaluation to run. Without it, the watchdog reports validation_dataset_missing and remains in observe-only mode.

## Prediction adapter

Set EVAL_PREDICTOR=your_package.predict:generate only after implementing and testing a real adapter. Mount that adapter into the watchdog image or include it in the image and set PYTHONPATH accordingly. Set EVAL_BASELINE_SCORE to the measured score of the currently approved model on the exact same validation set. The function must accept a prompt string and return the model-generated response string. Do not use the reference completion as a prediction.

Without a predictor adapter or baseline score the watchdog deliberately refuses to evaluate and reports a blocked status. The eval gate reports prediction_adapter_required_fail_closed when invoked without a predictor. These are blocked states, not successful evaluations.

## Rollback boundary

The gate is a promotion blocker, not a rollback executor. Automatic rollback requires a separately verified versioned-corpus store and a narrowly scoped orchestrator API with explicit authorization, audit logging, and recovery tests. No guessed rollback_to() API is invoked here.
