# DevPulse demo values

Copy-paste values for every form in DevPulse. Run `./scripts/demo.sh` first: it loads the story below, and everything in sections 1 to 6 is meant to be typed live on top of it.

**What `demo.sh` loads:** `checkout-api` is down right after Nishant shipped v2.0.0 to production, and its incident already names that deploy. `Missing page` is degraded (HTTP 404), `search-service` has a hand-opened incident, and there are deploys by Inderjeet, Nishant and Abhishek, logs from two services, and development/staging/production configs.

`checkout-api` is a real stand-in service from the separate folder `../devpulse-checkout-demo`, which `demo.sh` starts when it's there. Switch its health at **http://localhost:8090**.

## 1. Break and fix checkout-api

The best minute of the demo: a real failure, a rollback and a recovery.

1. **Status tab:** `checkout-api` is red. Its incident says *Last deploy before failure: v2.0.0 · production · Nishant*.
2. **Deploys tab:** roll it back.| Service      | Environment | Version | Deployed by | What changed               |
   | ------------ | ----------- | ------- | ----------- | -------------------------- |
   | checkout-api | production  | v1.9.4  | Inderjeet   | Roll back new payment flow |
3. **http://localhost:8090:** click **Healthy**.
4. **Status tab:** click **Run checks**. `checkout-api` turns green and its incident closes itself (the toast says *resolved #…*). Without the click, the scheduled check does the same within a minute.

To break it again, click **Down** (HTTP 503) or **Degraded** (HTTP 429) on the control page, then **Run checks** or wait for the scheduled check.

**Real logs:** on the control page click **Copy logs**, then paste them into **Logs → Ingest logs** with source `checkout-api`.

## 2. Status tab: services to add

| Name         | URL                                          | What you'll see                                   |
| ------------ | -------------------------------------------- | ------------------------------------------------- |
| PyPI         | `https://pypi.org`                         | up                                                |
| npm registry | `https://registry.npmjs.org`               | up                                                |
| Cloudflare   | `https://www.cloudflare.com`               | up                                                |
| orders-api   | `https://orders.devpulse.invalid/health`   | down, the address doesn't exist                   |
| Not found    | `https://api.github.com/devpulse-not-here` | degraded, HTTP 404                                |
| checkout-api | `http://localhost:8090/health`             | follows the control page (only if you removed it) |

Record the `orders-api` deploys in section 5 before you click **Run checks**, so its incident names the deploy.

`localhost` URLs are checked on the machine running Docker, so the same link works in your browser. That reaches ports published on this machine, but not ones bound only to `127.0.0.1` (Vite's default, for example). Other options are a public URL, or a Docker service name on the `devpulse` network (like `http://checkout-api:8080/health`), which DevPulse can reach but your browser can't.

## 3. Logs tab

Source `orders-api`:

```
INFO orders-api v0.9.0 started on :8081
ERROR order 7731 failed: inventory service returned 500
WARNING retry 2 for order 7731
ERROR order 7732 failed: inventory service returned 500
INFO order 7733 completed in 180ms
```

Source `search-service`:

```
WARNING index refresh took 41s (threshold 30s)
ERROR search query failed: shard 3 not available
INFO shard 3 recovered
```

Then filter to **Error** and search `inventory`, or `shard`.

## 4. Environments tab

`demo.sh` loads nine variables. Six match in every environment, so ticking **Only drift** leaves three: `FEATURE_ONE_CLICK_PAY` (missing in production), `SENTRY_DSN` (only in production) and `STRIPE_SECRET_KEY` (differs everywhere, value hidden).

Load as `qa` to add a fourth environment. Its flag is `false`, a new difference that shows up in the same row:

```
DB_HOST=postgres.internal
DB_POOL_SIZE=10
LOG_LEVEL=info
PAYMENT_PROVIDER=stripe
REDIS_URL=redis://cache.internal:6379
REQUEST_TIMEOUT_MS=3000
FEATURE_ONE_CLICK_PAY=false
STRIPE_SECRET_KEY=sk_test_qa000
```

Load as `production` to fix the missing flag. It replaces the current production config, `FEATURE_ONE_CLICK_PAY` stops showing as missing, and the drift count drops from 3 to 2:

```
DB_HOST=postgres.internal
DB_POOL_SIZE=10
LOG_LEVEL=info
PAYMENT_PROVIDER=stripe
REDIS_URL=redis://cache.internal:6379
REQUEST_TIMEOUT_MS=3000
FEATURE_ONE_CLICK_PAY=true
STRIPE_SECRET_KEY=sk_live_prod789
SENTRY_DSN=https://sentry.io/42
```

## 5. Deploys tab

| Service        | Environment | Version | Deployed by | What changed            |
| -------------- | ----------- | ------- | ----------- | ----------------------- |
| search-service | production  | v1.4.0  | Abhishek    | Promote faster indexing |
| orders-api     | staging     | v0.9.0  | Nishant     | First release           |
| orders-api     | production  | v0.9.0  | Nishant     | First release           |

Promoting `search-service` clears its *not in production yet* flag. Each deploy also adds a line to the `deploys` log source.

## 6. Incidents: open by hand

Click **New** in the Incidents panel.

| Service        | Title                          | Severity | Details                          |
| -------------- | ------------------------------ | -------- | -------------------------------- |
| search-service | Shard 3 unavailable            | Critical | Queries failing for 2 minutes    |
| orders-api     | Inventory errors after release | Warning  | 500s from inventory since v0.9.0 |

## Reset

`./scripts/demo.sh` wipes all data, reloads the story and switches `checkout-api` back to down.
