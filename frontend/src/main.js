import "./style.css";
import {
  HealthChecker, LogAnalyzer, EnvDiffer, DeployTracker,
  GraftConfig as EngineConfig,
} from "@graft/pypi-devpulse-engine";
import { Ops, IncidentManager, GraftConfig as OrchestratorConfig } from "@graft/npm-devpulse-orchestrator";

// Same origin as the page; vite.config.js forwards these paths to the gateways.
const gateway = (route) => `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/${route}`;
EngineConfig.host = import.meta.env.VITE_ENGINE_WS || gateway("engine");
OrchestratorConfig.host = import.meta.env.VITE_ORCHESTRATOR_WS || gateway("orchestrator");

const state = { logSeverity: "all", logQuery: "", onlyDrift: false, envs: null };

// ── helpers ──────────────────────────────────────────────
const ICON = {
  x: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
  commit: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><line x1="3" x2="9" y1="12" y2="12"/><line x1="15" x2="21" y1="12" y2="12"/></svg>',
};
const $ = (sel) => document.querySelector(sel);
const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function ago(ts) {
  if (!ts) return "never";
  const t = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(ts) ? ts : ts + "Z").getTime();
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

function toast(message, kind = "ok") {
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = message;
  $("#toasts").append(el);
  setTimeout(() => el.remove(), 5000);
}

function link(id, ok) {
  $(`#link-${id}`).className = `link ${ok ? "ok" : "bad"}`;
}

// Wraps a Graft call so the header shows which backend answered or failed.
async function via(linkId, call) {
  try {
    const result = await call();
    link(linkId, true);
    return result;
  } catch (err) {
    link(linkId, false);
    toast(`${linkId === "engine" ? "Python engine" : "Node.js orchestrator"}: ${err?.message || err}`, "err");
    throw err;
  }
}
const engine = (call) => via("engine", call);
const orchestrator = (call) => via("orchestrator", call);
const parsed = async (promise) => JSON.parse(await promise);

async function busy(button, work) {
  button.disabled = true;
  button.classList.add("busy");
  try { return await work(); } finally { button.disabled = false; button.classList.remove("busy"); }
}

function formData(form) {
  return Object.fromEntries(new FormData(form).entries());
}

// ── theme ────────────────────────────────────────────────
const THEME_KEY = "devpulse-theme";
const themeButton = $("#theme-toggle");
const systemLight = matchMedia("(prefers-color-scheme: light)");

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const label = `Switch to ${theme === "dark" ? "light" : "dark"} mode`;
  themeButton.setAttribute("aria-label", label);
  themeButton.title = label;
}

function savedTheme() {
  try { return localStorage.getItem(THEME_KEY); } catch { return null; }
}

applyTheme(document.documentElement.dataset.theme || "dark");
themeButton.addEventListener("click", () => {
  const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(theme);
  try { localStorage.setItem(THEME_KEY, theme); } catch {}
});
// Follow the system setting until a theme has been picked here.
systemLight.addEventListener("change", (e) => {
  if (!savedTheme()) applyTheme(e.matches ? "light" : "dark");
});

// ── overview ─────────────────────────────────────────────
async function loadOverview() {
  const o = await orchestrator(() => parsed(Ops.overview()));
  // Only the note under a figure takes a colour, and only when something is wrong.
  const set = (id, value, sub, tone = "", kind = "") => {
    $(`#kpi-${id}`).textContent = value;
    const note = $(`#kpi-${id}-sub`);
    note.textContent = sub;
    note.className = tone;
    $(`#kpi-${id}`).parentElement.className = `kpi ${kind}`;
  };
  const down = o.services.total - o.services.up;
  set("services", `${o.services.up}/${o.services.total}`, down ? `${down} failing` : "all healthy", down ? "bad" : "");
  set("incidents", o.incidents.open, o.incidents.critical ? `${o.incidents.critical} critical` : "none critical", o.incidents.critical ? "bad" : o.incidents.open ? "warn" : "");
  set("errors", o.logs.errors, `of ${o.logs.total} log lines`);
  set("drift", o.envs.drift, `across ${o.envs.count} environments`);
  const d = o.deploys.latest;
  set("deploy", d ? `${d.service} ${d.version}` : "–", d ? `${d.environment} · ${d.deployed_by} · ${ago(d.timestamp)}` : "no deploys yet", "", "text");
}

// ── status ───────────────────────────────────────────────
// One tick per health check, newest on the right. Down checks run full height; empty slots stay flat.
function ticks(history) {
  const slots = 30, step = 6, bar = 3, h = 32;
  const max = Math.max(1, ...history.filter((p) => p.status !== "down").map((p) => p.ms));
  const offset = slots - history.length;
  const marks = [];
  for (let i = 0; i < slots; i++) {
    const p = history[i - offset];
    if (!p) {
      marks.push(`<rect class="t-empty" x="${i * step}" y="${h - 2}" width="${bar}" height="2" rx="1"/>`);
      continue;
    }
    const th = p.status === "down" ? h : Math.max(4, Math.round((p.ms / max) * h));
    marks.push(`<rect class="t-${esc(p.status)}" x="${i * step}" y="${h - th}" width="${bar}" height="${th}" rx="1"/>`);
  }
  return `<svg class="ticks" viewBox="0 0 ${slots * step - (step - bar)} ${h}" preserveAspectRatio="none" role="img" aria-label="Last ${history.length} checks">${marks.join("")}</svg>`;
}

// Pulse, the 3D mascot, loads on its own so the dashboard never waits for it.
const pulse = import("./pulse.js").then((m) => m.mountPulse($("#pulse"))).catch(() => null);

function renderServices(board) {
  pulse.then((p) => p?.react(board));
  const grid = $("#services");
  if (!board.length) {
    grid.innerHTML = `<div class="card empty">No services yet. Add a URL above to start monitoring it.</div>`;
    return;
  }
  const rank = { down: 0, degraded: 1, unchecked: 2, up: 3 };
  grid.innerHTML = [...board].sort((a, b) => rank[a.status] - rank[b.status]).map((s) => {
    let host = s.url;
    try { host = new URL(s.url).host + new URL(s.url).pathname.replace(/\/$/, ""); } catch {}
    return `
      <article class="svc ${esc(s.status)}">
        <div class="svc-head">
          <span class="dot"></span>
          <h3 title="${esc(s.name)}">${esc(s.name)}</h3>
          <span class="state">${esc(s.status)}</span>
        </div>
        <div class="svc-sub">
          <a class="svc-url" href="${esc(s.url)}" target="_blank" rel="noreferrer">${esc(host)}</a>
          <button class="icon-btn" data-remove="${esc(s.name)}" title="Stop monitoring" aria-label="Stop monitoring ${esc(s.name)}">${ICON.x}</button>
        </div>
        <div class="metrics">
          <div><b>${s.response_ms ?? "–"}<small>${s.response_ms != null ? "ms" : ""}</small></b><span>Response</span></div>
          <div><b>${s.uptime ?? "–"}<small>${s.uptime != null ? "%" : ""}</small></b><span>Uptime</span></div>
          <div><b>${s.code || "–"}</b><span>HTTP status</span></div>
        </div>
        ${ticks(s.history)}
        ${s.error ? `<div class="svc-error">${esc(s.error)}</div>` : ""}
        <div class="svc-foot"><span>Last ${s.checks < 30 ? s.checks : 30} check${s.checks === 1 ? "" : "s"}</span><span>${ago(s.checked_at)}</span></div>
      </article>`;
  }).join("");
}

async function loadServices() {
  renderServices(await engine(() => parsed(HealthChecker.statusBoard())));
}

$("#btn-run-checks").addEventListener("click", (e) => busy(e.currentTarget, async () => {
  const result = await orchestrator(() => parsed(Ops.runChecks()));
  renderServices(result.services);
  const failing = result.services.filter((s) => s.status !== "up").length;
  const notes = [`Checked ${result.services.length} services`];
  if (result.opened.length) notes.push(`opened incident ${result.opened.map((id) => "#" + id).join(", ")}`);
  if (result.resolved.length) notes.push(`resolved ${result.resolved.map((id) => "#" + id).join(", ")}`);
  if (!result.opened.length && !result.resolved.length) notes.push(failing ? `${failing} still failing` : "all healthy");
  toast(notes.join(" · "), failing ? "err" : "ok");
  await Promise.all([loadIncidents(), loadOverview()]);
}));

$("#form-service").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const { name, url } = formData(form);
  const msg = await engine(() => HealthChecker.addService(name, url));
  if (!msg.startsWith("Service")) return toast(msg, "err");
  form.reset();
  toast(await engine(() => HealthChecker.checkService(name)));
  await Promise.all([loadServices(), loadOverview()]);
});

$("#services").addEventListener("click", async (e) => {
  const name = e.target.closest("[data-remove]")?.dataset.remove;
  if (!name) return;
  toast(await engine(() => HealthChecker.removeService(name)));
  await Promise.all([loadServices(), loadOverview()]);
});

// ── logs ─────────────────────────────────────────────────
function highlight(text, query) {
  const safe = esc(text);
  if (!query) return safe;
  const pattern = new RegExp(esc(query).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
  return safe.replace(pattern, (m) => `<mark>${m}</mark>`);
}

let logRequest = 0;
async function loadLogs() {
  const ticket = ++logRequest;
  const board = await engine(() => parsed(LogAnalyzer.logBoard(state.logSeverity, state.logQuery)));
  if (ticket !== logRequest) return; // a newer filter or search is already in flight
  $("#cnt-all").textContent = board.total;
  for (const sev of ["error", "warning", "info"]) $(`#cnt-${sev}`).textContent = board.counts[sev] || 0;

  $("#log-list").innerHTML = board.entries.length
    ? board.entries.map((l) => `
        <div class="log">
          <span class="sev ${esc(l.severity)}">${esc(l.severity)}</span>
          <span class="src" title="${esc(l.source)}">${esc(l.source)}</span>
          <span class="msg">${highlight(l.message, state.logQuery)}</span>
        </div>`).join("")
    : `<div class="empty">No log lines match.</div>`;

  const sources = Object.entries(board.sources).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...sources.map(([, n]) => n));
  $("#log-sources").innerHTML = sources.length
    ? sources.map(([src, n]) => `
        <div class="bar-row"><span>${esc(src)}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${(n / max) * 100}%"></div></div><b>${n}</b></div>`).join("")
    : `<div class="empty">Nothing ingested yet.</div>`;
}

$("#log-filters").addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  document.querySelectorAll("#log-filters .chip").forEach((c) => c.classList.toggle("active", c === chip));
  state.logSeverity = chip.dataset.sev;
  loadLogs();
});

let searchTimer;
$("#log-search").addEventListener("input", (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { state.logQuery = e.target.value.trim(); loadLogs(); }, 250);
});

$("#form-ingest").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const { source, text } = formData(form);
  toast(await engine(() => LogAnalyzer.ingest(source, text)));
  form.reset();
  await Promise.all([loadLogs(), loadOverview()]);
});

// ── environments ─────────────────────────────────────────
function renderEnvs() {
  const m = state.envs;
  if (!m) return;
  const table = $("#env-matrix");
  if (!m.envs.length) {
    table.innerHTML = `<tr><td class="empty">Load at least two environments to compare them.</td></tr>`;
    $("#env-summary").textContent = "";
    return;
  }
  const drift = m.rows.filter((r) => r.drift);
  const missing = m.rows.filter((r) => r.missing.length);
  $("#env-summary").textContent =
    `${m.rows.length} variables · ${drift.length} differ between environments · ${missing.length} missing somewhere`;
  const rows = state.onlyDrift ? drift : m.rows;
  table.innerHTML = `
    <thead><tr><th>Variable</th>${m.envs.map((e) => `<th>${esc(e)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((r) => {
      const counts = {};
      for (const v of Object.values(r.values)) if (v !== null) counts[v] = (counts[v] || 0) + 1;
      const [common, top] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0] || [null, 0];
      return `<tr class="${r.drift ? "drift" : ""}">
        <td class="key">${esc(r.key)}${r.secret ? `<span class="tag">secret</span>` : ""}</td>
        ${m.envs.map((env) => {
          const v = r.values[env];
          if (v === null) return `<td class="missing">missing</td>`;
          const differs = r.drift && !r.secret && (top === 1 || v !== common);
          return `<td class="${differs ? "differs" : ""}">${v === "" ? "<em>empty</em>" : `<code>${esc(v)}</code>`}</td>`;
        }).join("")}
      </tr>`;
    }).join("")}</tbody>`;
}

async function loadEnvs() {
  state.envs = await engine(() => parsed(EnvDiffer.envMatrix()));
  renderEnvs();
}

$("#only-drift").addEventListener("change", (e) => { state.onlyDrift = e.target.checked; renderEnvs(); });

$("#form-env").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const { env, text } = formData(form);
  toast(await engine(() => EnvDiffer.setEnv(env, text)));
  form.reset();
  await Promise.all([loadEnvs(), loadOverview()]);
});

// ── deploys ──────────────────────────────────────────────
async function loadDeploys() {
  const b = await engine(() => parsed(DeployTracker.deployBoard()));
  const table = $("#deploy-matrix");
  if (!b.matrix.length) {
    table.innerHTML = `<tr><td class="empty">No deploys recorded yet.</td></tr>`;
    $("#deploy-timeline").innerHTML = "";
    return;
  }
  table.innerHTML = `
    <thead><tr><th>Service</th>${b.envs.map((e) => `<th>${esc(e)}</th>`).join("")}</tr></thead>
    <tbody>${b.matrix.map((row) => `
      <tr><td class="key">${esc(row.service)}</td>
        ${b.envs.map((env) => {
          const v = row.versions[env];
          if (!v) return `<td><em>not deployed</em></td>`;
          const prod = row.versions.production;
          const ahead = env !== "production" && prod && prod.version !== v.version;
          return `<td class="${ahead ? "ahead" : ""}"><span class="ver">${esc(v.version)}</span>
            <span class="ver-by">${esc(v.by)} · ${ago(v.at)}</span></td>`;
        }).join("")}
      </tr>`).join("")}</tbody>`;

  $("#deploy-timeline").innerHTML = b.deploys.slice(0, 12).map((d) => `
    <li>
      <span class="tl-dot ${esc(d.environment)}"></span>
      <div class="tl-main">
        <b>${esc(d.service)}</b><span class="ver">${esc(d.version)}</span><span class="env-pill">${esc(d.environment)}</span>
        <p>${esc(d.deployed_by)}${d.changes ? ` · ${esc(d.changes)}` : ""}</p>
      </div>
      <span class="tl-time">${ago(d.timestamp)}</span>
    </li>`).join("");
}

$("#form-deploy").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const f = formData(form);
  toast(await orchestrator(() => Ops.deploy(f.service, f.environment, f.version, f.by, f.changes)));
  form.reset();
  await Promise.all([loadDeploys(), loadLogs(), loadOverview()]);
});

// ── incidents ────────────────────────────────────────────
function incidentCard(i) {
  const s = i.suspect;
  const when = i.status === "resolved" ? `resolved ${ago(i.resolved)}` : `opened ${ago(i.created)}`;
  return `
    <div class="inc ${esc(i.severity)} ${i.status === "resolved" ? "resolved" : ""}">
      <span class="dot"></span>
      <div class="inc-body">
        <div class="inc-top"><b>#${i.id} ${esc(i.title)}</b><span class="inc-sev">${esc(i.severity)}</span></div>
        <div class="inc-meta">${esc(i.service)} · ${when}${i.auto ? ` · <span class="auto">auto-detected</span>` : ""}</div>
        ${i.description ? `<p>${esc(i.description)}</p>` : ""}
        ${s ? `<div class="suspect" title="Most recent deploy of ${esc(i.service)} before the failure">
          <span class="suspect-label">${ICON.commit}Last deploy before failure</span>
          <span class="suspect-ref"><b>${esc(s.version)}</b> ${esc(s.environment)} · ${esc(s.by)} · ${ago(s.at)}</span>
        </div>` : ""}
        ${i.status !== "resolved" ? `<button class="btn ghost sm" data-resolve="${i.id}">Resolve</button>` : ""}
      </div>
    </div>`;
}

async function loadIncidents() {
  const all = await orchestrator(() => parsed(IncidentManager.incidentBoard()));
  const open = all.filter((i) => i.status !== "resolved");
  const closed = all.filter((i) => i.status === "resolved").slice(0, 5);
  const count = $("#inc-count");
  count.textContent = open.length;
  count.className = `count ${open.some((i) => i.severity === "critical") ? "hot" : ""}`;
  $("#incidents").innerHTML =
    (open.length ? open.map(incidentCard).join("") : `<div class="empty">No open incidents.</div>`) +
    (closed.length ? `<div class="rail-divider">Recently resolved</div>${closed.map(incidentCard).join("")}` : "");
}

$("#btn-new-incident").addEventListener("click", () => $("#form-incident").classList.toggle("hidden"));

$("#form-incident").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const f = formData(form);
  toast(await orchestrator(() => IncidentManager.createIncident(f.service, f.title, f.severity, f.description)));
  form.reset();
  form.classList.add("hidden");
  await Promise.all([loadIncidents(), loadOverview()]);
});

$("#incidents").addEventListener("click", async (e) => {
  const id = e.target.closest("[data-resolve]")?.dataset.resolve;
  if (!id) return;
  toast(await orchestrator(() => IncidentManager.resolveIncident(Number(id), "Resolved from dashboard")));
  await Promise.all([loadIncidents(), loadOverview()]);
});

// ── tabs & boot ──────────────────────────────────────────
const loaders = { status: loadServices, logs: loadLogs, envs: loadEnvs, deploys: loadDeploys };

document.querySelector(".tabs").addEventListener("click", (e) => {
  const tab = e.target.closest(".tab");
  if (!tab) return;
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("hidden", p.id !== `tab-${tab.dataset.tab}`));
  loaders[tab.dataset.tab]().catch(() => {});
});

await Promise.allSettled([loadOverview(), loadServices(), loadIncidents()]);
// The orchestrator also checks every service on a schedule, so keep the cards (and Pulse),
// the header and the incidents current without a reload.
setInterval(() => Promise.allSettled([loadOverview(), loadServices(), loadIncidents()]), 15000);
