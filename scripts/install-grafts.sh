#!/bin/sh
# Installs the frontend's Grafts from the running gateways. Re-run after a gateway restart
# or a backend API change: registry IDs are per gateway run when no project key is set.
set -e
cd "$(dirname "$0")/../frontend"
PY_REG=$(curl -sf http://localhost:80/registry)
NODE_REG=$(curl -sf http://localhost:81/registry)
npm install --no-audit --no-fund
# Remove first so a regenerated Graft with the same version number isn't served from the lockfile.
npm uninstall --no-audit --no-fund @graft/pypi-devpulse-engine @graft/npm-devpulse-orchestrator
npm install --no-audit --no-fund --allow-remote=all --registry "https://grft.dev/${PY_REG}__free" @graft/pypi-devpulse-engine
npm install --no-audit --no-fund --allow-remote=all --registry "https://grft.dev/${NODE_REG}__free" @graft/npm-devpulse-orchestrator
# Vite caches pre-bundled deps; drop it so the new Grafts are picked up.
rm -rf node_modules/.vite
