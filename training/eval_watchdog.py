"""Read-only external health/evaluation watchdog; never mutates or restarts the node."""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen


HEALTH_URL = os.getenv("NODE_HEALTH_URL", "http://node:3000/api/health")
VAL_PATH = Path(os.getenv("EVAL_VAL_PATH", "/data/val.jsonl"))
PREDICTOR = os.getenv("EVAL_PREDICTOR", "")
BASELINE_SCORE = os.getenv("EVAL_BASELINE_SCORE", "").strip()
INTERVAL = max(30, int(os.getenv("WATCHDOG_INTERVAL_SECONDS", "300")))


def node_healthy() -> bool:
    try:
        with urlopen(HEALTH_URL, timeout=5) as response:
            return 200 <= response.status < 300
    except (URLError, TimeoutError, OSError):
        return False


def run_eval() -> int:
    if not VAL_PATH.is_file():
        print(json.dumps({"eval": "blocked", "reason": "validation_dataset_missing", "path": str(VAL_PATH)}), flush=True)
        return 1
    if not PREDICTOR:
        print(json.dumps({"eval": "blocked", "reason": "prediction_adapter_not_configured"}), flush=True)
        return 1
    if not BASELINE_SCORE:
        print(json.dumps({"eval": "blocked", "reason": "baseline_score_not_configured"}), flush=True)
        return 1
    command = [sys.executable, "/app/eval_gate.py", "--val", str(VAL_PATH),
               "--report", "/tmp/eval_report.json", "--predictor", PREDICTOR,
               "--baseline-score", BASELINE_SCORE]
    completed = subprocess.run(command, check=False)
    print(json.dumps({"eval_exit_code": completed.returncode}), flush=True)
    return completed.returncode


def main() -> None:
    while True:
        if node_healthy():
            print(json.dumps({"node": "healthy", "health_url": HEALTH_URL}), flush=True)
            run_eval()
        else:
            print(json.dumps({"node": "unhealthy", "health_url": HEALTH_URL,
                              "action": "observe_only_no_restart"}), flush=True)
        time.sleep(INTERVAL)


if __name__ == "__main__":
    main()
