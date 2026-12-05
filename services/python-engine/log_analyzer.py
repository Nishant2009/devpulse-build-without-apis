import json
import re
from datetime import datetime
from store import _read, _write

_SEVERITY_PATTERNS = {
    "error": re.compile(r"\b(error|exception|fail|fatal|panic|crash|traceback)\b", re.I),
    "warning": re.compile(r"\b(warn|warning|deprecated|timeout|retry)\b", re.I),
    "info": re.compile(r"\b(info|success|ok|started|completed|ready|connected)\b", re.I),
}


class LogAnalyzer:
    """Parse, classify, and analyze application logs."""

    @staticmethod
    def ingest(source: str, log_text: str) -> str:
        """Ingest a block of log text from a source. Each line becomes a log entry.
        Example: ingest('api-server', '2024-01-01 ERROR db connection failed\\n...')"""
        data = _read()
        lines = [l.strip() for l in log_text.strip().split("\n") if l.strip()]
        added = 0
        for line in lines:
            severity = "info"
            for sev, pattern in _SEVERITY_PATTERNS.items():
                if pattern.search(line):
                    severity = sev
                    break

            entry = {
                "id": data["next_log_id"],
                "source": source.strip(),
                "message": line,
                "severity": severity,
                "timestamp": datetime.now().isoformat(),
            }
            data["logs"].append(entry)
            data["next_log_id"] += 1
            added += 1

        data["logs"] = data["logs"][-500:]
        _write(data)
        return f"Ingested {added} log entries from '{source}'."

    @staticmethod
    def search(keyword: str) -> str:
        """Search logs by keyword."""
        data = _read()
        matches = [l for l in data["logs"] if keyword.lower() in l["message"].lower()]
        if not matches:
            return f"No logs matching '{keyword}'."
        lines = [f"Found {len(matches)} logs matching '{keyword}':"]
        for l in matches[-20:]:
            sev = l["severity"].upper()
            lines.append(f"  [{sev:7s}] [{l['source']}] {l['message'][:120]}")
        return "\n".join(lines)

    @staticmethod
    def filter_by_severity(severity: str) -> str:
        """Get logs filtered by severity: error, warning, or info."""
        data = _read()
        sev = severity.strip().lower()
        matches = [l for l in data["logs"] if l["severity"] == sev]
        if not matches:
            return f"No {sev} logs found."
        lines = [f"{sev.upper()} logs ({len(matches)} total):"]
        for l in matches[-25:]:
            lines.append(f"  [{l['source']}] {l['message'][:120]}")
        return "\n".join(lines)

    @staticmethod
    def get_error_summary() -> str:
        """Summarize errors — top error patterns grouped by frequency."""
        data = _read()
        errors = [l for l in data["logs"] if l["severity"] == "error"]
        if not errors:
            return "No errors in logs."

        # Group similar errors
        patterns: dict[str, int] = {}
        for e in errors:
            msg = e["message"][:80].strip()
            # Normalize numbers and IDs
            normalized = re.sub(r"\d+", "N", msg)
            normalized = re.sub(r"[0-9a-f]{8,}", "ID", normalized)
            patterns[normalized] = patterns.get(normalized, 0) + 1

        sorted_patterns = sorted(patterns.items(), key=lambda x: x[1], reverse=True)
        lines = [f"Error Summary ({len(errors)} total errors, {len(patterns)} patterns):"]
        for pattern, count in sorted_patterns[:10]:
            lines.append(f"  {count:>3d}x  {pattern}")
        return "\n".join(lines)

    @staticmethod
    def get_stats() -> str:
        """Get log statistics — counts by severity and source."""
        data = _read()
        logs = data["logs"]
        if not logs:
            return "No logs ingested yet."

        by_severity: dict[str, int] = {}
        by_source: dict[str, int] = {}
        for l in logs:
            by_severity[l["severity"]] = by_severity.get(l["severity"], 0) + 1
            by_source[l["source"]] = by_source.get(l["source"], 0) + 1

        lines = [f"Log Stats ({len(logs)} total entries):", "", "By severity:"]
        for sev in ["error", "warning", "info"]:
            count = by_severity.get(sev, 0)
            pct = round(count / len(logs) * 100) if logs else 0
            lines.append(f"  {sev:>8s}: {count:>4d} ({pct}%)")

        lines.append("\nBy source:")
        for src, count in sorted(by_source.items(), key=lambda x: x[1], reverse=True):
            lines.append(f"  {src:>15s}: {count:>4d}")
        return "\n".join(lines)

    @staticmethod
    def log_board(severity: str, keyword: str) -> str:
        """JSON view of logs: counts per severity and source, plus the newest 200 matching entries. Pass "" or "all" for no filter."""
        logs = _read()["logs"]
        counts = {"error": 0, "warning": 0, "info": 0}
        sources: dict[str, int] = {}
        for l in logs:
            counts[l["severity"]] = counts.get(l["severity"], 0) + 1
            sources[l["source"]] = sources.get(l["source"], 0) + 1
        sev = severity.strip().lower()
        kw = keyword.strip().lower()
        entries = [
            l for l in reversed(logs)
            if (not sev or sev == "all" or l["severity"] == sev) and (not kw or kw in l["message"].lower())
        ][:200]
        return json.dumps({"total": len(logs), "counts": counts, "sources": sources, "entries": entries})
