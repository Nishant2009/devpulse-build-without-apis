#!/bin/sh
# The Python engine's Graft registry ID changes whenever its gateway restarts,
# so fetch the current one and install the Graft before starting this gateway.
set -e
ENGINE="${PYTHON_ENGINE_HTTP:-http://python-engine:80}"
until REG=$(curl -sf "$ENGINE/registry") && [ -n "$REG" ]; do
  echo "waiting for python engine..."; sleep 2
done
npm install --no-save --no-audit --no-fund --allow-remote=all \
  --registry "https://grft.dev/${REG}__free" @graft/pypi-devpulse-engine
exec gg ./package.json
