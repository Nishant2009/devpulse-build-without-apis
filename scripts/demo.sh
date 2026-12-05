#!/bin/sh
# Fresh demo: rebuild both gateways with empty data, load sample data, run the first checks.
# The stand-in checkout-api lives in its own folder (default ../devpulse-checkout-demo) and
# is started here only if that folder exists.
set -e
cd "$(dirname "$0")/.."
CHECKOUT_DEMO="${CHECKOUT_DEMO_DIR:-../devpulse-checkout-demo}"
HAS_CHECKOUT=$([ -f "$CHECKOUT_DEMO/docker-compose.yml" ] && echo yes || true)

# It joins DevPulse's network, so stop it first or the network can't be removed.
[ "$HAS_CHECKOUT" ] && docker compose -f "$CHECKOUT_DEMO/docker-compose.yml" down
docker compose down -v
docker compose up --build -d
[ "$HAS_CHECKOUT" ] && docker compose -f "$CHECKOUT_DEMO/docker-compose.yml" up --build -d

for c in devpulse_python devpulse_node; do
  printf "waiting for %s" "$c"
  until docker logs "$c" 2>&1 | grep -q "ready to connect"; do printf "."; sleep 2; done
  echo " ready"
done
python3 scripts/seed_demo.py
[ -d frontend/node_modules/@graft/pypi-devpulse-engine ] || ./scripts/install-grafts.sh
echo
echo "Dashboard:      cd frontend && npm run dev   ->  http://localhost:3000"
echo "Python Vision:  http://localhost:80/GV"
echo "Node Vision:    http://localhost:81/GV"
[ "$HAS_CHECKOUT" ] && echo "checkout-api:   http://localhost:8090 (switch its health here)" || echo "checkout-api:   not found at $CHECKOUT_DEMO, so it stays down and cannot recover"
