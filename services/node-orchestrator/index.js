// DevPulse orchestrator (Node.js).
// Calls the Python engine through its Graft package: plain method calls, no HTTP client, no REST routes.
const fs = require("fs");
const path = require("path");

const DATA_FILE = process.env.DEVPULSE_INCIDENTS || "/data/incidents.json";
const ENGINE_HOST = process.env.PYTHON_ENGINE_WS || "ws://python-engine:80/ws";

let engine = null;
function py() {
  if (!engine) {
    engine = require("@graft/pypi-devpulse-engine");
    engine.GraftConfig.host = ENGINE_HOST;
  }
  return engine;
}

function load() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  } catch {
    return { nextId: 1, incidents: [] };
  }
}

function save(db) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
}

function open(db, { service, title, severity, description, auto, suspect }) {
  const incident = {
    id: db.nextId++,
    service,
    title,
    severity: ["critical", "warning", "info"].includes(severity) ? severity : "warning",
    description: description || "",
    status: "open",
    auto: Boolean(auto),
    suspect: suspect || null,
    created: new Date().toISOString(),
    updates: [],
  };
  db.incidents.push(incident);
  return incident;
}

function close(incident, message) {
  incident.status = "resolved";
  incident.resolved = new Date().toISOString();
  incident.updates.push({ status: "resolved", message, time: incident.resolved });
}

function lastDeployFor(board, service) {
  const name = service.toLowerCase();
  return board.deploys.find((d) => d.service.toLowerCase() === name) || null;
}

class IncidentManager {
  static createIncident(service, title, severity, description) {
    const db = load();
    const incident = open(db, { service, title, severity, description });
    save(db);
    return `Incident #${incident.id} opened: ${title} (${service}, ${incident.severity})`;
  }

  static updateIncident(id, status, message) {
    const db = load();
    const incident = db.incidents.find((i) => i.id === Number(id));
    if (!incident) return `Incident #${id} not found.`;
    incident.status = status;
    incident.updates.push({ status, message, time: new Date().toISOString() });
    save(db);
    return `Incident #${id} is now '${status}': ${message}`;
  }

  static resolveIncident(id, message) {
    const db = load();
    const incident = db.incidents.find((i) => i.id === Number(id));
    if (!incident) return `Incident #${id} not found.`;
    close(incident, message || "Resolved");
    save(db);
    return `Incident #${id} resolved.`;
  }

  static listIncidents(status) {
    const db = load();
    const rows = status ? db.incidents.filter((i) => i.status === status) : db.incidents;
    if (!rows.length) return status ? `No ${status} incidents.` : "No incidents recorded.";
    return [`Incidents (${rows.length}):`]
      .concat(rows.map((i) => `  #${i.id} ${i.title} | ${i.service} | ${i.severity} | ${i.status}`))
      .join("\n");
  }

  static getIncident(id) {
    const incident = load().incidents.find((i) => i.id === Number(id));
    return incident ? JSON.stringify(incident, null, 2) : `Incident #${id} not found.`;
  }

  static incidentBoard() {
    const db = load();
    return JSON.stringify([...db.incidents].reverse().slice(0, 50));
  }
}

// Checks run one at a time: a scheduled run and a Run checks press queue behind each other
// instead of sweeping every service twice at once.
let checkQueue = Promise.resolve();
function oneAtATime(task) {
  const run = checkQueue.then(task, task);
  checkQueue = run.catch(() => {});
  return run;
}

// Runs health checks in the Python engine, then opens incidents for failing services and
// resolves auto-opened ones that recovered. New incidents mention the service's latest deploy.
async function checkServices() {
  const { HealthChecker, DeployTracker } = py();
  await HealthChecker.checkAll();
  const board = JSON.parse(await HealthChecker.statusBoard());
  const deploys = JSON.parse(await DeployTracker.deployBoard());

  const db = load();
  const opened = [];
  const resolved = [];
  for (const svc of board) {
    const active = db.incidents.find((i) => i.service === svc.name && i.status !== "resolved" && i.auto);
    const failing = svc.status === "down" || svc.status === "degraded";
    if (failing && !active) {
      const deploy = lastDeployFor(deploys, svc.name);
      const detail = svc.error || `HTTP ${svc.code}`;
      const incident = open(db, {
        service: svc.name,
        title: `${svc.name} is ${svc.status}`,
        severity: svc.status === "down" ? "critical" : "warning",
        description: `Health check failed: ${detail}`,
        auto: true,
        suspect: deploy && { version: deploy.version, environment: deploy.environment, by: deploy.deployed_by, at: deploy.timestamp },
      });
      opened.push(incident.id);
    } else if (!failing && active) {
      close(active, `Recovered: HTTP ${svc.code} in ${svc.response_ms}ms`);
      resolved.push(active.id);
    }
  }
  save(db);
  return JSON.stringify({ services: board, opened, resolved });
}

class Ops {
  // The Run checks button. The same workflow also runs on a timer (see scheduleChecks).
  static async runChecks() {
    return oneAtATime(checkServices);
  }

  // One call for the dashboard header: pulls from all four Python modules plus local incidents.
  static async overview() {
    const { HealthChecker, LogAnalyzer, EnvDiffer, DeployTracker } = py();
    const [board, logs, envs, deploys] = await Promise.all([
      HealthChecker.statusBoard(),
      LogAnalyzer.logBoard("", ""),
      EnvDiffer.envMatrix(),
      DeployTracker.deployBoard(),
    ]).then((r) => r.map((s) => JSON.parse(s)));

    const incidents = load().incidents;
    return JSON.stringify({
      services: { total: board.length, up: board.filter((s) => s.status === "up").length },
      incidents: {
        open: incidents.filter((i) => i.status !== "resolved").length,
        critical: incidents.filter((i) => i.status !== "resolved" && i.severity === "critical").length,
      },
      logs: { total: logs.total, errors: logs.counts.error || 0 },
      envs: { count: envs.envs.length, drift: envs.rows.filter((r) => r.drift).length },
      deploys: { total: deploys.deploys.length, latest: deploys.deploys[0] || null },
    });
  }

  // Records a deploy in the Python engine and writes a matching line into the log stream.
  static async deploy(service, environment, version, deployedBy, changes) {
    const { DeployTracker, LogAnalyzer } = py();
    const result = await DeployTracker.recordDeploy(service, environment, version, deployedBy, changes || "");
    await LogAnalyzer.ingest("deploys", `INFO deployed ${service} ${version} to ${environment} by ${deployedBy}`);
    return result;
  }
}

// Scheduled checks, so a failure is caught without anyone pressing Run checks.
// DEVPULSE_CHECK_INTERVAL is in seconds; 0 turns the schedule off.
const CHECK_INTERVAL = Number(process.env.DEVPULSE_CHECK_INTERVAL ?? 60);

function scheduleChecks() {
  if (!(CHECK_INTERVAL > 0) || globalThis.devpulseChecksScheduled) return;
  globalThis.devpulseChecksScheduled = true;
  const next = () => setTimeout(tick, CHECK_INTERVAL * 1000).unref?.();
  async function tick() {
    try {
      const { opened, resolved } = JSON.parse(await Ops.runChecks());
      if (opened.length || resolved.length) {
        console.log(`scheduled check: opened [${opened.join(", ")}] resolved [${resolved.join(", ")}]`);
      }
    } catch (err) {
      console.error(`scheduled check failed: ${err.message}`);
    } finally {
      next();
    }
  }
  next();
  console.log(`DevPulse checks every service every ${CHECK_INTERVAL}s`);
}

scheduleChecks();

module.exports = { IncidentManager, Ops };
