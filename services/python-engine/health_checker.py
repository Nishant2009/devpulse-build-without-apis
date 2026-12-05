import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from store import _read, _write


def _key(name: str) -> str:
    return name.strip().lower().replace(" ", "-")


# Checks run inside a container, where "localhost" is the container itself. When this is set
# (docker-compose.yml sets it to host.docker.internal), a localhost URL is checked on the machine
# running Docker instead, so the same URL works in the dashboard's links and in the checks.
LOCALHOST_ALIAS = os.environ.get("DEVPULSE_LOCALHOST_ALIAS", "").strip()
_LOOPBACK = {"localhost", "127.0.0.1", "::1"}


def _target(url: str) -> tuple[str, dict]:
    headers = {"User-Agent": "DevPulse/1.0"}
    parts = urllib.parse.urlsplit(url)
    if not LOCALHOST_ALIAS or (parts.hostname or "").lower() not in _LOOPBACK:
        return url, headers
    headers["Host"] = parts.netloc  # keep "localhost:port", which local servers expect
    netloc = LOCALHOST_ALIAS + (f":{parts.port}" if parts.port else "")
    return urllib.parse.urlunsplit(parts._replace(netloc=netloc)), headers


def _ping(url: str) -> dict:
    start = time.time()
    try:
        target, headers = _target(url)
        req = urllib.request.Request(target, headers=headers)
        with urllib.request.urlopen(req, timeout=8) as resp:
            code, status, error = resp.status, "up", ""
    except urllib.error.HTTPError as e:
        code, status, error = e.code, ("degraded" if e.code < 500 else "down"), str(e.reason)
    except Exception as e:
        code, status, error = 0, "down", re.sub(r"^\[Errno -?\d+\]\s*", "", str(getattr(e, "reason", e)))
    return {
        "time": datetime.now().isoformat(timespec="seconds"),
        "status": status,
        "code": code,
        "response_ms": round((time.time() - start) * 1000),
        "error": error[:120],
    }


def _record(data: dict, key: str, result: dict) -> None:
    history = data["check_history"].setdefault(key, [])
    history.append(result)
    data["check_history"][key] = history[-100:]


class HealthChecker:
    """Monitor service health: ping URLs, measure response times, track uptime."""

    @staticmethod
    def add_service(name: str, url: str) -> str:
        """Register a service to monitor. Example: add_service('GitHub', 'https://github.com')"""
        url = url.strip()
        if not url.startswith(("http://", "https://")):
            return "URL must start with http:// or https://"
        data = _read()
        key = _key(name)
        data["services"][key] = {"name": name.strip(), "url": url, "added": datetime.now().isoformat(timespec="seconds")}
        data["check_history"].setdefault(key, [])
        _write(data)
        return f"Service '{name.strip()}' ({url}) added for monitoring."

    @staticmethod
    def remove_service(name: str) -> str:
        """Stop monitoring a service."""
        data = _read()
        key = _key(name)
        if key not in data["services"]:
            return f"Service '{name}' not found."
        del data["services"][key]
        data["check_history"].pop(key, None)
        _write(data)
        return f"Service '{name}' removed."

    @staticmethod
    def list_services() -> str:
        """List all monitored services with their last known status."""
        data = _read()
        if not data["services"]:
            return "No services registered. Use add_service(name, url) to add one."
        lines = ["Monitored services:"]
        for key, svc in data["services"].items():
            history = data["check_history"].get(key, [])
            last = history[-1]["status"] if history else "unchecked"
            lines.append(f"  {svc['name']} | {svc['url']} | {last}")
        return "\n".join(lines)

    @staticmethod
    def check_service(name: str) -> str:
        """Ping one service now and record the result."""
        data = _read()
        key = _key(name)
        svc = data["services"].get(key)
        if not svc:
            return f"Service '{name}' not found."
        result = _ping(svc["url"])
        _record(data, key, result)
        _write(data)
        suffix = f" ({result['error']})" if result["error"] else ""
        return f"{svc['name']} is {result['status']}: HTTP {result['code']} in {result['response_ms']}ms{suffix}"

    @staticmethod
    def check_all() -> str:
        """Ping every monitored service in parallel and record the results."""
        data = _read()
        if not data["services"]:
            return "No services to check."
        items = list(data["services"].items())
        with ThreadPoolExecutor(max_workers=min(16, len(items))) as pool:
            results = list(pool.map(lambda kv: _ping(kv[1]["url"]), items))
        lines = ["Health check results:"]
        for (key, svc), result in zip(items, results):
            _record(data, key, result)
            lines.append(f"  [{result['status'].upper():8s}] {svc['name']:20s} HTTP {result['code']:>3d}  {result['response_ms']:>5d}ms")
        _write(data)
        return "\n".join(lines)

    @staticmethod
    def get_uptime(name: str) -> str:
        """Uptime percentage and average response time from recorded checks."""
        data = _read()
        history = data["check_history"].get(_key(name), [])
        if not history:
            return f"No check history for '{name}'."
        up = sum(1 for h in history if h["status"] == "up")
        avg = round(sum(h["response_ms"] for h in history) / len(history))
        return f"{name}: {up / len(history) * 100:.1f}% uptime ({up}/{len(history)} checks OK, avg {avg}ms)"

    @staticmethod
    def get_response_history(name: str) -> str:
        """Recent response times for a service."""
        data = _read()
        history = data["check_history"].get(_key(name), [])
        if not history:
            return f"No history for '{name}'."
        lines = [f"Last {min(20, len(history))} checks for '{name}':"]
        for h in history[-20:]:
            lines.append(f"  {h['time'][11:19]}  {h['response_ms']:>5d}ms  {h['status']}")
        return "\n".join(lines)

    @staticmethod
    def status_board() -> str:
        """JSON snapshot of every service: latest status, uptime, and recent response times."""
        data = _read()
        board = []
        for key, svc in data["services"].items():
            history = data["check_history"].get(key, [])
            last = history[-1] if history else None
            up = sum(1 for h in history if h["status"] == "up")
            board.append({
                "name": svc["name"],
                "url": svc["url"],
                "status": last["status"] if last else "unchecked",
                "code": last["code"] if last else None,
                "response_ms": last["response_ms"] if last else None,
                "error": last.get("error", "") if last else "",
                "checked_at": last["time"] if last else None,
                "uptime": round(up / len(history) * 100, 1) if history else None,
                "checks": len(history),
                "history": [{"ms": h["response_ms"], "status": h["status"]} for h in history[-30:]],
            })
        return json.dumps(board)
