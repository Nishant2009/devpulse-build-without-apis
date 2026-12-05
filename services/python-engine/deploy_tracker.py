import json
from datetime import datetime
from store import _read, _write


class DeployTracker:
    """Track deployments across environments — who deployed what, when, and where."""

    @staticmethod
    def record_deploy(service: str, environment: str, version: str, deployed_by: str, changes: str) -> str:
        """Record a deployment.
        Example: record_deploy('api-server', 'production', 'v2.3.1', 'Rahul', 'Fixed auth bug, updated deps')"""
        data = _read()
        deploy = {
            "id": data["next_deploy_id"],
            "service": service.strip(),
            "environment": environment.strip().lower(),
            "version": version.strip(),
            "deployed_by": deployed_by.strip(),
            "changes": changes.strip(),
            "status": "success",
            "timestamp": datetime.now().isoformat(),
        }
        data["deploys"].append(deploy)
        data["next_deploy_id"] += 1
        _write(data)
        return f"Deploy #{deploy['id']} recorded: {service} {version} -> {environment} by {deployed_by}"

    @staticmethod
    def list_deploys(environment: str) -> str:
        """List recent deployments. Pass an environment name, or "" for all."""
        data = _read()
        deploys = data["deploys"]
        if environment.strip():
            deploys = [d for d in deploys if d["environment"] == environment.strip().lower()]
        if not deploys:
            return "No deployments recorded."
        lines = ["Recent Deployments:"]
        for d in deploys[-15:]:
            ts = d["timestamp"][:16].replace("T", " ")
            lines.append(
                f"  #{d['id']} | {d['service']:15s} | {d['version']:10s} | "
                f"{d['environment']:12s} | {d['deployed_by']:10s} | {ts}"
            )
        return "\n".join(lines)

    @staticmethod
    def get_current_versions() -> str:
        """Show what version is currently deployed where (latest deploy per service+env)."""
        data = _read()
        if not data["deploys"]:
            return "No deployments recorded."

        current: dict[str, dict[str, dict]] = {}
        for d in data["deploys"]:
            svc = d["service"]
            env = d["environment"]
            if svc not in current:
                current[svc] = {}
            current[svc][env] = d

        envs = sorted(set(d["environment"] for d in data["deploys"]))
        lines = ["Current Versions:", ""]
        lines.append(f"  {'Service':<20s} " + " ".join(f"{e:<14s}" for e in envs))
        lines.append("  " + "-" * (20 + 15 * len(envs)))

        for svc in sorted(current.keys()):
            vals = []
            for env in envs:
                if env in current[svc]:
                    vals.append(current[svc][env]["version"])
                else:
                    vals.append("-")
            lines.append(f"  {svc:<20s} " + " ".join(f"{v:<14s}" for v in vals))

        return "\n".join(lines)

    @staticmethod
    def get_deploy_frequency() -> str:
        """Show deployment frequency stats per service."""
        data = _read()
        if not data["deploys"]:
            return "No deployments recorded."

        by_service: dict[str, int] = {}
        by_env: dict[str, int] = {}
        by_deployer: dict[str, int] = {}
        for d in data["deploys"]:
            by_service[d["service"]] = by_service.get(d["service"], 0) + 1
            by_env[d["environment"]] = by_env.get(d["environment"], 0) + 1
            by_deployer[d["deployed_by"]] = by_deployer.get(d["deployed_by"], 0) + 1

        lines = [f"Deploy Stats ({len(data['deploys'])} total):", "", "By service:"]
        for svc, count in sorted(by_service.items(), key=lambda x: x[1], reverse=True):
            lines.append(f"  {svc}: {count}")
        lines.append("\nBy environment:")
        for env, count in sorted(by_env.items(), key=lambda x: x[1], reverse=True):
            lines.append(f"  {env}: {count}")
        lines.append("\nBy deployer:")
        for dep, count in sorted(by_deployer.items(), key=lambda x: x[1], reverse=True):
            lines.append(f"  {dep}: {count}")
        return "\n".join(lines)

    @staticmethod
    def rollback_info(service: str, environment: str) -> str:
        """Show the previous version for a service in an environment (what you'd roll back to)."""
        data = _read()
        env = environment.strip().lower()
        svc_deploys = [
            d for d in data["deploys"]
            if d["service"].lower() == service.strip().lower() and d["environment"] == env
        ]
        if len(svc_deploys) < 2:
            return f"Not enough deploy history for {service} in {env} to suggest rollback."
        current = svc_deploys[-1]
        previous = svc_deploys[-2]
        return (
            f"Rollback info for {service} in {env}:\n"
            f"  Current:  {current['version']} (deployed {current['timestamp'][:16]})\n"
            f"  Previous: {previous['version']} (deployed {previous['timestamp'][:16]})\n"
            f"  Changes in current: {current['changes'] or 'not specified'}"
        )

    @staticmethod
    def deploy_board() -> str:
        """JSON view: newest deploys first, plus the version currently live per service and environment."""
        deploys = _read()["deploys"]
        order = ["development", "staging", "production"]
        envs = sorted({d["environment"] for d in deploys}, key=lambda e: (order.index(e) if e in order else 99, e))
        current: dict[str, dict] = {}
        for d in deploys:
            current.setdefault(d["service"], {})[d["environment"]] = {
                "version": d["version"], "by": d["deployed_by"], "at": d["timestamp"],
            }
        return json.dumps({
            "envs": envs,
            "matrix": [{"service": s, "versions": v} for s, v in sorted(current.items())],
            "deploys": list(reversed(deploys))[:50],
        })
