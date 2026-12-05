# DevPulse: developer operations hub, built without APIs

One dashboard for the four things a dev team checks every day: **is it up**, **what broke in the logs**, **why staging and prod behave differently**, and **what's deployed where**. Failing services open incidents automatically, linked to the deploy that most likely caused them.

It's built for the *Build Without APIs* hackathon. Two backends in two languages talk to each other and to the browser through Graftcode. No REST routes, controllers, DTOs, HTTP clients or `fetch()` calls are written anywhere.

- **Live demo:** https://devpulse.edcloud.dpdns.org (served from the presenter's machine during the hackathon, so it may be offline later)
- **Slides:** [Google Slides](https://docs.google.com/presentation/d/1q-qkmT9YDmNbpoUo3QA8DonDYdx1P9gt3pbA-gc2SX4/edit?usp=sharing) · [`presentation/DevPulse.pptx`](presentation/DevPulse.pptx) ([download](presentation/DevPulse.pptx?raw=true)), the pitch deck with a step-by-step usage guide and speaker notes
- **Video:** [DevPulse explained in 5 minutes](https://drive.google.com/file/d/1flHpw3_5TvQ-SnfbuUgPDygEHKMiPmPy/view?usp=sharing), a narrated overview made with Gemini Notebook from this repo and the deck

```
Browser ──Graft──▶ Node.js orchestrator ──Graft──▶ Python engine
   └──────────────────────Graft─────────────────────────┘
```

| Service | Language | What it owns |
|---|---|---|
| `services/python-engine` | Python | `HealthChecker` (parallel URL checks, uptime), `LogAnalyzer` (severity detection, search), `EnvDiffer` (drift and missing vars, secrets masked), `DeployTracker` (version matrix, rollback info) |
| `services/node-orchestrator` | Node.js | `IncidentManager`, plus `Ops`: workflows that call the Python engine through its Graft (`runChecks`, `overview`, `deploy`) |
| `frontend` | JS (Vite) | Imports both Grafts and calls their methods directly |

Each backend is plain classes with public methods. Graftcode Gateway (`gg`) discovers them and serves them as:
- **Grafts**: typed npm/pip/NuGet/Maven packages that call the methods over WebSocket
- **MCP tools**: AI agents can drive DevPulse with no extra code (`.mcp.json` is included)
- **Vision**: a browsable, try-it-out view at `/GV`

## Run it

Needs Docker, Node.js and Python 3.

```bash
./scripts/demo.sh                 # build both gateways, reset data, load demo data
cd frontend && npm run dev        # http://localhost:3000
```

`demo.sh` installs the frontend's Grafts on first run. Re-run `./scripts/install-grafts.sh` after you change a backend method's signature. Without a Graftcode project key, the package registry ID changes each time a gateway restarts. The Node container handles this itself in `start.sh` by fetching the current ID before installing.

- Python engine: `ws://localhost:80/ws` · Vision `http://localhost:80/GV` · MCP `http://localhost:80/mcp`
- Node orchestrator: `ws://localhost:81/ws` · Vision `http://localhost:81/GV` · MCP `http://localhost:81/mcp`

DevPulse checks every service once a minute on its own, and **Run checks** does it immediately. Set `DEVPULSE_CHECK_INTERVAL` (seconds, `0` turns it off) before `demo.sh` or `docker compose up` to change that. The dashboard refreshes every 15 seconds.

Data lives in the `devpulse-data` Docker volume and survives rebuilds. `demo.sh` wipes it.

To open the dashboard through a tunnel or another hostname, list it in `frontend/.env.local` (not committed): `DEVPULSE_ALLOWED_HOSTS=devpulse.example.com`. The page reaches both gateways through the dev server, so only port 3000 needs exposing.

Copy-paste values for every form, and a break-and-fix walkthrough, are in [DEMO-VALUES.md](DEMO-VALUES.md).

The demo's `checkout-api` is a stand-in service kept outside this project, in `../devpulse-checkout-demo`, so DevPulse itself has no demo code in it. `demo.sh` starts it when that folder exists; switch its health at http://localhost:8090. DevPulse's Docker network is named `devpulse` so services like it can join and be checked by name. A `localhost` URL is checked on the machine running Docker (through `host.docker.internal`), so the demo's services use `localhost` addresses that also open in your browser.

## Slides

[`presentation/DevPulse.pptx`](presentation/DevPulse.pptx) is the pitch deck with a step-by-step usage guide and speaker notes, also on [Google Slides](https://docs.google.com/presentation/d/1q-qkmT9YDmNbpoUo3QA8DonDYdx1P9gt3pbA-gc2SX4/edit?usp=sharing). To rebuild it after changing screenshots in `presentation/screenshots/`: `cd presentation && npm install && npm run build`.

The deck is built for large screens. Icons and the QR code are SVG, and screenshots are captured at 3× (4800×2700, close-ups at 4–5×). Callout positions in `marks.json` are fractions of the page width, so they work at any capture size.

## What the code looks like

Python, the whole "API" for health checks:
```python
class HealthChecker:
    @staticmethod
    def check_all() -> str: ...
    @staticmethod
    def status_board() -> str: ...
```

Node.js calling Python, with no HTTP client:
```js
const { HealthChecker, DeployTracker } = require("@graft/pypi-devpulse-engine");
await HealthChecker.checkAll();
const board = JSON.parse(await HealthChecker.statusBoard());
```

Browser calling both:
```js
import { HealthChecker } from "@graft/pypi-devpulse-engine";
import { Ops } from "@graft/npm-devpulse-orchestrator";
const result = JSON.parse(await Ops.runChecks());
```

## 3-minute demo

1. **Status tab.** `checkout-api` is red, with an auto-detected critical incident on the right. The incident names the suspect deploy (*v2.0.0 to production by Nishant*). That came from one click: browser → Node → Python → back. `Missing page` is amber with its own warning incident (HTTP 404).
2. **Add a service live**, e.g. `https://pypi.org`, then press **Run checks** and show the toast.
3. **Logs tab.** Filter to errors, then search `payment`. The card-processor 502s all come from `checkout-api` v2.0.0.
4. **Environments tab.** Tick *Only drift*: production is missing `FEATURE_ONE_CLICK_PAY`, `SENTRY_DSN` exists only in production, and the Stripe key differs everywhere without being shown.
5. **Deploys tab.** `search-service` v1.4.0 is in staging but not production yet. Roll back: record `checkout-api`, production, `v1.9.4`, by Inderjeet. It appears in the matrix *and* in the log stream (the Node orchestrator wrote both through Python). Then click **Healthy** at http://localhost:8090 and **Run checks** (or wait for the next scheduled check, at most a minute): the incident closes itself.
6. **Open `http://localhost:80/GV`.** Every method shows up with typed install commands for npm, pip, NuGet, Maven, gem and composer. Nothing was written to make that happen.
7. **Optional:** with `.mcp.json`, ask Claude Code *"which services are down and what was deployed to them last?"* and it calls the same methods as tools.
