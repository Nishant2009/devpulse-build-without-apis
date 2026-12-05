import json
from store import _read, _write


class EnvDiffer:
    """Compare environment configs across dev/staging/prod — detect drift and missing vars."""

    @staticmethod
    def set_env(environment: str, config_text: str) -> str:
        """Load an environment's config. Pass KEY=VALUE pairs, one per line.
        Example: set_env('production', 'DB_HOST=prod-db.example.com\\nDB_PORT=5432\\nDEBUG=false')"""
        data = _read()
        env = environment.strip().lower()
        pairs: dict[str, str] = {}
        for line in config_text.strip().split("\n"):
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            if "=" in line:
                key, _, val = line.partition("=")
                pairs[key.strip()] = val.strip()
        data["envs"][env] = pairs
        _write(data)
        return f"Environment '{env}' loaded with {len(pairs)} variables."

    @staticmethod
    def list_envs() -> str:
        """List all loaded environments."""
        data = _read()
        if not data["envs"]:
            return "No environments loaded. Use set_env(environment, config_text) to add one."
        lines = ["Loaded environments:"]
        for env, vars_dict in data["envs"].items():
            lines.append(f"  {env}: {len(vars_dict)} variables")
        return "\n".join(lines)

    @staticmethod
    def diff(env_a: str, env_b: str) -> str:
        """Compare two environments and show differences."""
        data = _read()
        a = env_a.strip().lower()
        b = env_b.strip().lower()
        vars_a = data["envs"].get(a)
        vars_b = data["envs"].get(b)
        if vars_a is None:
            return f"Environment '{a}' not found."
        if vars_b is None:
            return f"Environment '{b}' not found."

        all_keys = sorted(set(list(vars_a.keys()) + list(vars_b.keys())))
        only_a = []
        only_b = []
        different = []
        same = 0

        for key in all_keys:
            in_a = key in vars_a
            in_b = key in vars_b
            if in_a and not in_b:
                only_a.append(key)
            elif in_b and not in_a:
                only_b.append(key)
            elif vars_a[key] != vars_b[key]:
                different.append((key, vars_a[key], vars_b[key]))
            else:
                same += 1

        lines = [f"Diff: {a} vs {b}", f"  {same} identical, {len(different)} changed, {len(only_a)} only in {a}, {len(only_b)} only in {b}", ""]

        if different:
            lines.append("Changed values:")
            for key, va, vb in different:
                lines.append(f"  {key}:")
                lines.append(f"    {a}: {va}")
                lines.append(f"    {b}: {vb}")

        if only_a:
            lines.append(f"\nOnly in {a}:")
            for key in only_a:
                lines.append(f"  {key}={vars_a[key]}")

        if only_b:
            lines.append(f"\nOnly in {b}:")
            for key in only_b:
                lines.append(f"  {key}={vars_b[key]}")

        if not different and not only_a and not only_b:
            lines.append("Environments are identical!")

        return "\n".join(lines)

    @staticmethod
    def diff_all() -> str:
        """Compare all environments against each other — spot total drift."""
        data = _read()
        envs = list(data["envs"].keys())
        if len(envs) < 2:
            return "Need at least 2 environments to compare."

        all_keys = set()
        for vars_dict in data["envs"].values():
            all_keys.update(vars_dict.keys())

        lines = [f"Cross-environment comparison ({len(envs)} envs, {len(all_keys)} total keys):", ""]
        lines.append(f"{'Variable':<25s} " + " ".join(f"{e:<15s}" for e in envs))
        lines.append("-" * (25 + 16 * len(envs)))

        drift_count = 0
        for key in sorted(all_keys):
            vals = [data["envs"][e].get(key, "(missing)") for e in envs]
            is_drift = len(set(vals)) > 1
            if is_drift:
                drift_count += 1
                marker = " <-- DRIFT"
            else:
                marker = ""
            # Mask potential secrets
            display_vals = []
            for v in vals:
                if any(s in key.upper() for s in ["SECRET", "PASSWORD", "TOKEN", "KEY", "PRIVATE"]):
                    display_vals.append("****" if v != "(missing)" else "(missing)")
                else:
                    display_vals.append(v[:14] if len(v) > 14 else v)
            lines.append(f"  {key:<23s} " + " ".join(f"{v:<15s}" for v in display_vals) + marker)

        lines.append(f"\n{drift_count} variables have drift across environments.")
        return "\n".join(lines)

    @staticmethod
    def find_missing() -> str:
        """Find variables that exist in some environments but not all."""
        data = _read()
        envs = list(data["envs"].keys())
        if len(envs) < 2:
            return "Need at least 2 environments."

        all_keys = set()
        for vars_dict in data["envs"].values():
            all_keys.update(vars_dict.keys())

        missing = []
        for key in sorted(all_keys):
            present_in = [e for e in envs if key in data["envs"][e]]
            absent_from = [e for e in envs if key not in data["envs"][e]]
            if absent_from:
                missing.append((key, present_in, absent_from))

        if not missing:
            return "All variables present in all environments."

        lines = [f"Missing variables ({len(missing)} found):"]
        for key, present, absent in missing:
            lines.append(f"  {key}: present in [{', '.join(present)}], MISSING from [{', '.join(absent)}]")
        return "\n".join(lines)

    @staticmethod
    def env_matrix() -> str:
        """JSON matrix of every variable across every environment, with drift flags and secrets masked."""
        envs = _read()["envs"]
        names = list(envs.keys())
        keys = sorted({k for vars_ in envs.values() for k in vars_})
        rows = []
        for key in keys:
            secret = any(s in key.upper() for s in ("SECRET", "PASSWORD", "TOKEN", "KEY", "PRIVATE"))
            raw = {e: envs[e].get(key) for e in names}
            present = [v for v in raw.values() if v is not None]
            rows.append({
                "key": key,
                "secret": secret,
                "missing": [e for e, v in raw.items() if v is None],
                "drift": len(set(present)) > 1 or len(present) < len(names),
                "values": {e: ("****" if secret and v is not None else v) for e, v in raw.items()},
            })
        return json.dumps({"envs": names, "rows": rows})
