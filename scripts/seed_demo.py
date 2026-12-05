"""Load demo data through the gateways' MCP endpoints. Usage: python3 scripts/seed_demo.py

The story: checkout-api breaks right after Nishant ships v2.0.0 to production.
checkout-api is the stand-in service in ../devpulse-checkout-demo; it is switched to
"down" here and can be fixed live from http://localhost:8090. Without it, checkout-api
simply stays down.
demo.sh runs this on an empty store; running it again adds the deploys, log lines
and incidents a second time.
"""
import time
import urllib.parse
import urllib.request

from gateways import ENGINE, ORCHESTRATOR, connect

SAMPLE_CONTROL = "http://localhost:8090/mode"


def set_checkout_health(mode):
    data = urllib.parse.urlencode({"mode": mode}).encode()
    for _ in range(15):
        try:
            urllib.request.urlopen(SAMPLE_CONTROL, data=data, timeout=5)
            print(f"checkout-api health: {mode}")
            return
        except OSError:
            time.sleep(1)
    print("checkout-api stand-in not running on http://localhost:8090; it will show as down")


engine = connect(ENGINE)
orchestrator = connect(ORCHESTRATOR)

# Deploys first, so the checkout-api incident can name its last deploy.
for service, environment, version, by, changes in [
    ("checkout-api", "staging", "v2.0.0", "Inderjeet", "New payment flow"),
    ("checkout-api", "production", "v2.0.0", "Nishant", "New payment flow"),
    ("search-service", "staging", "v1.4.0", "Abhishek", "Faster indexing"),
    ("search-service", "production", "v1.3.2", "Abhishek", "Bug fixes"),
]:
    orchestrator("deploy", service=service, environment=environment, version=version, deployedBy=by, changes=changes)

for name, url in [
    ("Example site", "https://example.com"),
    ("GitHub API", "https://api.github.com"),
    ("Missing page", "https://api.github.com/devpulse-missing"),
    ("checkout-api", "http://localhost:8090/health"),
    ("Python engine", "http://localhost:80/status"),
    ("Node orchestrator", "http://localhost:81/status"),
]:
    engine("add_service", name=name, url=url)

engine("ingest", source="checkout-api", log_text="\n".join([
    "INFO checkout-api v2.0.0 started on :8080",
    "INFO connected to payments gateway",
    "ERROR payment 5521 failed: card processor returned 502",
    "WARNING retry 1 for payment 5521",
    "ERROR payment 5522 failed: card processor returned 502",
    "WARNING request timeout after 10000ms on /cart",
    "INFO order 9931 completed in 240ms",
    "ERROR unhandled exception in checkout handler",
]))
engine("ingest", source="search-service", log_text="\n".join([
    "INFO search-service v1.3.2 ready",
    'WARNING deprecated query parameter "q2" used by client 77',
    "INFO indexed 1200 documents in 3.1s",
]))

# Most settings match in every environment (each runs in its own network, so a shared name like
# postgres.internal reaches that environment's own database). Only three variables drift:
# the one-click-pay flag is missing in production, Sentry is only set up in production, and the
# Stripe key differs everywhere (masked as a secret).
SHARED_CONFIG = [
    "DB_HOST=postgres.internal", "DB_POOL_SIZE=10", "LOG_LEVEL=info", "PAYMENT_PROVIDER=stripe",
    "REDIS_URL=redis://cache.internal:6379", "REQUEST_TIMEOUT_MS=3000",
]
engine("set_env", environment="development", config_text="\n".join(SHARED_CONFIG + [
    "FEATURE_ONE_CLICK_PAY=true", "STRIPE_SECRET_KEY=sk_test_dev123",
]))
engine("set_env", environment="staging", config_text="\n".join(SHARED_CONFIG + [
    "FEATURE_ONE_CLICK_PAY=true", "STRIPE_SECRET_KEY=sk_test_stg456",
]))
engine("set_env", environment="production", config_text="\n".join(SHARED_CONFIG + [
    "STRIPE_SECRET_KEY=sk_live_prod789", "SENTRY_DSN=https://sentry.io/42",
]))

orchestrator("createIncident", service="search-service", title="Search results are stale",
             severity="warning", description="Index last refreshed 6 hours ago")

# Checks go through the orchestrator so failing services open incidents. A few rounds
# give every service some history on its tick strip.
set_checkout_health("down")
for _ in range(3):
    orchestrator("runChecks")
