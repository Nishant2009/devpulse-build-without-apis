import json
import os

_DATA_FILE = os.environ.get("DEVPULSE_DATA", "/data/devpulse.json")

_EMPTY = {
    "services": {},
    "check_history": {},
    "logs": [],
    "envs": {},
    "deploys": [],
    "next_log_id": 1,
    "next_deploy_id": 1,
}


def _read() -> dict:
    if os.path.exists(_DATA_FILE):
        with open(_DATA_FILE) as f:
            return json.load(f)
    return json.loads(json.dumps(_EMPTY))


def _write(data: dict) -> None:
    os.makedirs(os.path.dirname(_DATA_FILE), exist_ok=True)
    with open(_DATA_FILE, "w") as f:
        json.dump(data, f, indent=2)
