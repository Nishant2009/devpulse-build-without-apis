// Builds DevPulse.pptx from the screenshots in ./screenshots. Usage: npm run build
const fs = require("fs");
const path = require("path");
const pptxgen = require("pptxgenjs");
const sharp = require("sharp");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const lu = require("react-icons/lu");
const QRCode = require("qrcode");

const REPO_URL = "https://github.com/Nishant2009/devpulse-build-without-apis";

const SKILL_DIR =
  process.env.PPTX_SKILL_DIR ||
  "/home/nishant/.claude/skills/synced/3ced7c2e-016d-4fbc-89bb-bcec6bfb06bc_c0a3c7f2-1643-47b6-ab54-7aa34bc43708/pptx";
const { applyTheme } = require(path.join(SKILL_DIR, "scripts/apply_theme.js"));

const SHOTS = path.join(__dirname, "screenshots");
// Callout boxes recorded from the live page while the screenshots were taken.
const MARKS = require(path.join(SHOTS, "marks.json"));
const CLOSEUPS = require(path.join(SHOTS, "marks-closeups.json"));
const OUT = path.join(__dirname, "DevPulse.pptx");

const THEME = {
  name: "DevPulse",
  headFontFace: "Calibri",
  bodyFontFace: "Calibri",
  colors: {
    dk1: "141415", // slide background (graphite, matches the app)
    lt1: "EDEDED", // primary text
    dk2: "19191B", // cards and panels
    lt2: "A1A1A6", // secondary text
    accent1: "6CB6FF", // signal blue, the app accent
    accent2: "4CC38A", // check passed
    accent3: "E5484D", // check failed
    accent4: "FBBF24", // slide callouts
    accent5: "8FA3BF", // Python
    accent6: "7FC9A0", // Node.js
    hlink: "6CB6FF",
    folHlink: "A9D3FF",
  },
};
const HEX = THEME.colors;

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE";
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = "DevPulse: developer operations hub, built without APIs";
pres.subject = "Build Without APIs hackathon";
pres.author = "DevPulse team";

const C = pres.SchemeColor;
const BG = C.text1;
const TEXT = C.background1;
const MUTED = C.background2;
const PANEL = C.text2;
const S = pres.shapes;

const W = 13.333;
const M = 0.6;
const CONTENT_W = W - 2 * M;
const CODE_FONT = "Courier New";

// ── layouts ──────────────────────────────────────────────
const footer = {
  text: {
    text: "DevPulse · Build Without APIs Hackathon",
    options: { x: M, y: 7.0, w: 6, h: 0.3, fontSize: 10, color: MUTED, margin: 0, valign: "middle" },
  },
};
const slideNumber = { x: W - M - 0.8, y: 7.0, w: 0.8, h: 0.3, fontSize: 10, color: MUTED, align: "right" };

pres.defineSlideMaster({
  title: "DP_TITLE",
  background: { color: BG },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: M, y: 2.35, w: 5.6, h: 1.1, fontSize: 60, bold: true, color: TEXT, align: "left", valign: "bottom", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", x: M, y: 3.6, w: 5.4, h: 1.45, fontSize: 20, color: MUTED, valign: "top", margin: 0 }, text: "" } },
  ],
});

pres.defineSlideMaster({
  title: "DP_SECTION",
  background: { color: BG },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: M, y: 1.9, w: CONTENT_W, h: 1.0, fontSize: 48, bold: true, color: TEXT, align: "left", valign: "bottom", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", x: M, y: 3.0, w: CONTENT_W, h: 0.6, fontSize: 20, color: MUTED, valign: "top", margin: 0 }, text: "" } },
    footer,
  ],
  slideNumber,
});

pres.defineSlideMaster({
  title: "DP_CONTENT",
  background: { color: BG },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: M, y: 0.45, w: CONTENT_W, h: 0.8, fontSize: 36, bold: true, color: TEXT, align: "left", valign: "middle", margin: 0 }, text: "" } },
    footer,
  ],
  slideNumber,
});

pres.defineSlideMaster({
  title: "DP_STEP",
  background: { color: BG },
  objects: [
    { placeholder: { options: { name: "kicker", type: "body", x: M, y: 0.4, w: 8, h: 0.3, fontSize: 12, bold: true, color: C.accent4, valign: "middle", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "title", type: "title", x: M, y: 0.72, w: CONTENT_W, h: 0.75, fontSize: 36, bold: true, color: TEXT, align: "left", valign: "middle", margin: 0 }, text: "" } },
    footer,
  ],
  slideNumber,
});

// ── helpers ──────────────────────────────────────────────
const shadow = () => ({ type: "outer", color: "000000", opacity: 0.45, blur: 14, offset: 4, angle: 90 });

async function icon(name, hex, size = 256) {
  const Comp = lu[name];
  if (!Comp) throw new Error(`unknown icon ${name}`);
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(Comp, { size, color: "#" + hex })).replaceAll("currentColor", "#" + hex);
  return "image/svg+xml;base64," + Buffer.from(svg).toString("base64");
}

// Screenshots are captured at several times their 1600px layout width, so they stay sharp on
// large screens. Crops are given in 1600px layout units and scaled to the capture.
async function shot(file, crop) {
  const full = path.join(SHOTS, file);
  const meta = await sharp(full).metadata();
  const k = meta.width / 1600;
  const area = crop && { left: Math.round(crop.left * k), top: Math.round(crop.top * k), width: Math.round(crop.width * k), height: Math.round(crop.height * k) };
  const img = area ? sharp(full).extract(area) : sharp(full);
  const buf = await img.png({ compressionLevel: 9 }).toBuffer();
  return {
    data: "image/png;base64," + buf.toString("base64"),
    pw: area ? area.width : meta.width, ph: area ? area.height : meta.height,
    left: area ? area.left : 0, top: area ? area.top : 0,
    fullW: meta.width, fullH: meta.height,
  };
}

// Callouts on full-page captures are stored as fractions of the page width.
const layoutPx = (frac, img) => frac.map((v) => v * img.fullW);

// A horizontal band of a screenshot, from top to bottom as fractions of its height.
async function shotRegion(file, top, bottom) {
  const full = path.join(SHOTS, file);
  const meta = await sharp(full).metadata();
  const area = { left: 0, top: Math.round(top * meta.height), width: meta.width, height: Math.round((bottom - top) * meta.height) };
  const buf = await sharp(full).extract(area).png({ compressionLevel: 9 }).toBuffer();
  return { data: "image/png;base64," + buf.toString("base64"), pw: area.width, ph: area.height, left: 0, top: area.top, fullW: meta.width, fullH: meta.height };
}

// Dark rounded disc with an icon: the deck's recurring motif next to headings.
async function iconDisc(slide, name, hex, x, y, d, label) {
  slide.addShape(S.OVAL, { x, y, w: d, h: d, fill: { color: hex === HEX.lt1 ? C.accent1 : schemeFor(hex), transparency: 82 }, line: { type: "none" }, objectName: `${label} icon disc` });
  slide.addImage({ data: await icon(name, hex), x: x + d * 0.24, y: y + d * 0.24, w: d * 0.52, h: d * 0.52, altText: `${label} icon`, objectName: `${label} icon` });
}

function schemeFor(hex) {
  const entry = Object.entries(HEX).find(([, v]) => v === hex);
  const map = { accent1: C.accent1, accent2: C.accent2, accent3: C.accent3, accent4: C.accent4, accent5: C.accent5, accent6: C.accent6 };
  return entry && map[entry[0]] ? map[entry[0]] : C.accent1;
}

// Screenshot inside a browser-window frame. Returns the geometry needed to place callouts on it.
function addWindow(slide, img, x, y, w, url, label) {
  const pad = 0.06;
  const bar = 0.3;
  const iw = w - 2 * pad;
  const ih = (iw * img.ph) / img.pw;
  const h = bar + ih + pad;
  slide.addShape(S.ROUNDED_RECTANGLE, {
    x, y, w, h, rectRadius: 0.08,
    fill: { color: PANEL }, line: { color: MUTED, transparency: 78, width: 0.75 },
    shadow: shadow(), objectName: `${label} window`,
  });
  [C.accent3, C.accent4, C.accent2].forEach((color, i) => {
    slide.addShape(S.OVAL, { x: x + 0.16 + i * 0.17, y: y + 0.1, w: 0.1, h: 0.1, fill: { color }, line: { type: "none" }, objectName: `${label} window dot ${i + 1}` });
  });
  slide.addText(url, { x: x + 0.75, y: y + 0.03, w: 3, h: 0.24, fontSize: 10, color: MUTED, margin: 0, valign: "middle", isTextBox: true, objectName: `${label} url` });
  slide.addImage({ data: img.data, x: x + pad, y: y + bar, w: iw, h: ih, altText: label, objectName: `${label} screenshot` });
  return { x: x + pad, y: y + bar, w: iw, h: ih, scale: iw / img.pw, left: img.left, top: img.top, bottom: y + h };
}

function badge(slide, x, y, n, d = 0.3) {
  slide.addShape(S.OVAL, { x, y, w: d, h: d, fill: { color: C.accent4 }, line: { color: BG, width: 1.5 }, objectName: `callout ${n} badge` });
  slide.addText(String(n), { x, y, w: d, h: d, fontSize: 13, bold: true, color: BG, align: "center", valign: "middle", margin: 0, isTextBox: true, objectName: `callout ${n} number` });
}

// pptxgenjs embeds each SVG with a placeholder PNG fallback when run under Node. PowerPoint
// draws the SVG itself; apps without SVG support show the fallback, so render a real one.
async function fillSvgFallbacks(file) {
  const JSZip = require(require.resolve("jszip", { paths: [require.resolve("pptxgenjs")] }));
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const svgs = Object.keys(zip.files).filter((n) => /^ppt\/media\/image-\d+-\d+\.svg$/.test(n));
  for (const name of svgs) {
    const [, slideNum, idx] = name.match(/image-(\d+)-(\d+)\.svg$/);
    const fallback = `ppt/media/image-${slideNum}-${Number(idx) - 1}.png`;
    if (!zip.files[fallback]) throw new Error(`no fallback found for ${name}`);
    const svg = await zip.file(name).async("nodebuffer");
    zip.file(fallback, await sharp(svg, { density: 300 }).resize({ width: 1200 }).png().toBuffer());
  }
  // Folder entries make some cloud viewers refuse the file; the zip only needs file entries.
  for (const [name, entry] of Object.entries(zip.files)) if (entry.dir) delete zip.files[name];
  fs.writeFileSync(file, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  return svgs.length;
}

// Close-up callouts are stored as fractions of the element that was captured.
const fracBox = ([a, b, c, d], img) => [a * img.pw, b * img.ph, c * img.pw, d * img.ph];

// The app's mark: three rising ticks, one per health check.
function addLogo(slide, x, y) {
  [[0, 0.33, 0.3], [0.34, 0.2, 0.5], [0.68, 0.07, 0.7]].forEach(([dx, dy, h], i) => {
    slide.addShape(S.ROUNDED_RECTANGLE, { x: x + dx * 0.9, y: y + dy * 0.9 + 0.1, w: 0.2, h: h * 0.9, rectRadius: 0.05, fill: { color: TEXT }, line: { type: "none" }, objectName: `logo tick ${i + 1}` });
  });
}

// Outline a region of the screenshot, given in the screenshot's own pixel coordinates.
function mark(slide, win, [x1, y1, x2, y2], n, corner = "tl") {
  const x = win.x + (x1 - win.left) * win.scale;
  const y = win.y + (y1 - win.top) * win.scale;
  const w = (x2 - x1) * win.scale;
  const h = (y2 - y1) * win.scale;
  slide.addShape(S.ROUNDED_RECTANGLE, {
    x, y, w, h, rectRadius: 0.04,
    fill: { color: C.accent4, transparency: 100 }, line: { color: C.accent4, width: 2.25 },
    objectName: `callout ${n ?? "highlight"} outline`,
  });
  const at = {
    tl: [x - 0.24, y - 0.24],
    tr: [x + w - 0.06, y - 0.24],
    l: [x - 0.36, y + h / 2 - 0.15],
  }[corner];
  if (n != null) badge(slide, at[0], at[1], n);
}

// Numbered instructions matching the callouts. Heights are estimated from text length.
function instructions(slide, items, x, y, w) {
  const textW = w - 0.5;
  const charsPerLine = Math.floor(textW / 0.08);
  let cy = y;
  for (const it of items) {
    const lines = 1 + (it.lines || Math.ceil(it.body.length / charsPerLine));
    const h = lines * 0.26 + 0.08;
    badge(slide, x, cy, it.n);
    slide.addText(
      [
        { text: it.head, options: { bold: true, color: TEXT, fontSize: 16, breakLine: true } },
        { text: it.body, options: { color: MUTED, fontSize: 14 } },
      ],
      { x: x + 0.5, y: cy - 0.02, w: textW, h, valign: "top", margin: 0, paraSpaceAfter: 2, isTextBox: true, objectName: `instruction ${it.n}` }
    );
    cy += h + 0.22;
  }
  return cy;
}

function note(slide, text, x, y, w, h = 0.6) {
  slide.addText(text, { x, y, w, h, fontSize: 12, italic: true, color: MUTED, valign: "top", margin: 0, isTextBox: true, objectName: "under the hood note" });
}

function codePanel(slide, { x, y, w, h, label, lines, label2 }) {
  slide.addShape(S.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.1, fill: { color: PANEL }, line: { color: MUTED, transparency: 80, width: 0.75 }, shadow: shadow(), objectName: `${label} panel` });
  slide.addText(label, { x: x + 0.3, y: y + 0.2, w: w - 0.6, h: 0.35, fontSize: 14, bold: true, color: label2 || C.accent1, margin: 0, valign: "middle", isTextBox: true, objectName: `${label} label` });
  const runs = [];
  lines.forEach((line, i) => {
    const parts = Array.isArray(line) ? line : [[line, TEXT]];
    parts.forEach(([text, color], j) => {
      runs.push({ text, options: { color, breakLine: j === parts.length - 1 && i < lines.length - 1 } });
    });
  });
  slide.addText(runs, { x: x + 0.3, y: y + 0.7, w: w - 0.6, h: h - 0.9, fontFace: CODE_FONT, fontSize: 14, valign: "top", margin: 0, isTextBox: true, objectName: `${label} code` });
}

// Crops: drop the empty margins around the app so the UI reads larger on the slide.
const CROP_APP = { left: 96, top: 0, width: 1408, height: 880 };
const CROP_APP_TOAST = { left: 96, top: 0, width: 1496, height: 880 };

(async () => {
  const img = {
    dashboard: await shot("01-dashboard.png", CROP_APP),
    add: await shot("02-add-service.png", CROP_APP),
    run: await shot("03-run-checks.png", CROP_APP_TOAST),
    // Trim the top edge: it carries the divider line of the row above.
    incident: await shotRegion("04-incident-closeup.png", 0.04, 1),
    logs: await shot("05-logs.png", CROP_APP),
    envs: await shot("06-environments.png", CROP_APP),
    deploys: await shot("07-deploys.png", CROP_APP_TOAST),
    railOpen: await shotRegion("08-incidents.png", 0, 0.365),
    railResolved: await shotRegion("08-incidents.png", 0.695, 1),
    vision: await shot("09-vision.png"),
  };
  // 3D render of the DevPulse status monitor (Tripo3D model, rendered locally with a transparent background).
  const heroFile = path.join(SHOTS, "hero-monitor.png");
  const heroMeta = await sharp(heroFile).metadata();
  const heroAspect = heroMeta.width / heroMeta.height;
  const hero = async (height) => "image/png;base64," + (await sharp(heroFile).resize({ height }).png({ compressionLevel: 9 }).toBuffer()).toString("base64");

  // ── 1. Title ─────────────────────────────────────────
  pres.addSection({ title: "Pitch" });
  let s = pres.addSlide({ masterName: "DP_TITLE", sectionTitle: "Pitch" });
  addLogo(s, M, 1.3);
  s.addText("DevPulse", { placeholder: "title" });
  s.addText("Uptime, logs, config drift and deploys in one place. Built without writing a single API.", { placeholder: "body" });
  s.addText("Build Without APIs Hackathon · Graftcode · December 2026", { x: M, y: 5.6, w: 5.8, h: 0.35, fontSize: 14, color: MUTED, margin: 0, isTextBox: true, objectName: "event line" });
  {
    const h = 5.5, w = h * heroAspect;
    s.addImage({ data: await hero(heroMeta.height), x: (6.75 + W - M) / 2 - w / 2, y: (7.5 - h) / 2, w, h, altText: "DevPulse status monitor: a graphite stand with three rising bars", objectName: "hero monitor" });
  }
  s.addNotes("DevPulse is one dashboard for the four things a dev team checks when something breaks: is it up, what failed in the logs, why environments differ, and what was deployed. It's two backends in two languages, wired together with Graftcode, with no REST API anywhere.");

  // ── 2. Problem ──────────────────────────────────────
  s = pres.addSlide({ masterName: "DP_CONTENT", sectionTitle: "Pitch" });
  s.addText("Finding what broke means checking four tools", { placeholder: "title" });
  const tools = [
    ["LuActivity", HEX.accent2, "Uptime monitor", "Is it up?"],
    ["LuFileText", HEX.accent3, "Log viewer", "What failed, and since when?"],
    ["LuSlidersHorizontal", HEX.accent4, ".env files", "Why does staging act differently?"],
    ["LuRocket", HEX.accent5, "Deploy history", "What changed right before?"],
  ];
  const cardW = (CONTENT_W - 3 * 0.3) / 4;
  for (const [i, [ic, hex, name, q]] of tools.entries()) {
    const x = M + i * (cardW + 0.3);
    s.addShape(S.ROUNDED_RECTANGLE, { x, y: 1.6, w: cardW, h: 3.0, rectRadius: 0.12, fill: { color: PANEL }, line: { color: MUTED, transparency: 82, width: 0.75 }, shadow: shadow(), objectName: `${name} card` });
    await iconDisc(s, ic, hex, x + 0.3, 1.9, 0.75, name);
    s.addText(name, { x: x + 0.3, y: 2.85, w: cardW - 0.6, h: 0.45, fontSize: 20, bold: true, color: TEXT, margin: 0, valign: "middle", isTextBox: true, objectName: `${name} name` });
    s.addText(q, { x: x + 0.3, y: 3.35, w: cardW - 0.6, h: 1.0, fontSize: 18, italic: true, color: schemeFor(hex), margin: 0, valign: "top", isTextBox: true, objectName: `${name} question` });
  }
  s.addShape(S.ROUNDED_RECTANGLE, { x: M, y: 5.0, w: CONTENT_W, h: 1.45, rectRadius: 0.12, fill: { color: C.accent2, transparency: 90 }, line: { color: C.accent2, transparency: 55, width: 0.75 }, objectName: "glue callout" });
  s.addImage({ data: await icon("LuCircleCheck", HEX.accent2), x: M + 0.4, y: 5.45, w: 0.55, h: 0.55, altText: "check", objectName: "glue check" });
  const skipped = ["REST endpoints", "DTOs", "HTTP clients", "API docs"];
  s.addText(
    [
      { text: "DevPulse puts all four on one screen, with no API code between its parts.", options: { color: TEXT, bold: true, fontSize: 20, breakLine: true } },
      { text: "Skipped thanks to Graftcode:   ", options: { color: MUTED } },
      ...skipped.flatMap((t, i) => [
        { text: t, options: { color: MUTED, strike: "sngStrike" } },
        ...(i < skipped.length - 1 ? [{ text: "   ·   ", options: { color: MUTED, transparency: 50 } }] : []),
      ]),
    ],
    { x: M + 1.25, y: 5.15, w: CONTENT_W - 1.65, h: 1.15, fontSize: 17, valign: "middle", margin: 0, paraSpaceAfter: 6, isTextBox: true, objectName: "glue text" }
  );
  s.addNotes("When an alert fires, you jump between an uptime monitor, a log viewer, .env files and deploy history to piece together what happened. Connecting tools like these normally means writing API plumbing between every part. DevPulse brings all four together, and Graftcode lets us skip that plumbing: no REST endpoints, DTOs, HTTP clients or API docs.");

  // ── 3. One screen, incidents that name their cause ──
  s = pres.addSlide({ masterName: "DP_CONTENT", sectionTitle: "Pitch" });
  s.addText("One screen, and incidents that name their cause", { placeholder: "title" });
  s.addText("Uptime, logs, config drift and deploys side by side. Failing checks open an incident that names the last deploy.", { x: M, y: 1.3, w: CONTENT_W, h: 0.45, fontSize: 16, color: MUTED, margin: 0, valign: "top", isTextBox: true, objectName: "one screen subtitle" });
  addWindow(s, img.dashboard, M, 1.95, 7.2, "localhost:3000", "DevPulse dashboard");
  const zoomW = 4.6;
  const zoomH = (zoomW * img.incident.ph) / img.incident.pw;
  const zoomX = 7.4;
  const zoomY = 2.3;
  s.addShape(S.ROUNDED_RECTANGLE, { x: zoomX - 0.25, y: zoomY - 0.25, w: zoomW + 0.5, h: zoomH + 0.5, rectRadius: 0.14, fill: { color: PANEL }, line: { color: MUTED, transparency: 70, width: 0.75 }, shadow: { type: "outer", color: "000000", opacity: 0.6, blur: 20, offset: 6, angle: 90 }, objectName: "incident zoom panel" });
  s.addImage({ data: img.incident.data, x: zoomX, y: zoomY, w: zoomW, h: zoomH, altText: "checkout-api incident naming the last deploy before the failure", objectName: "incident zoom" });
  mark(s, { x: zoomX, y: zoomY, scale: zoomW / img.incident.pw, left: 0, top: img.incident.top }, fracBox(CLOSEUPS.incident[1], { pw: img.incident.fullW, ph: img.incident.fullH }), null);
  s.addNotes("This is the whole product on one screen: four tabs for the four questions, and an incident panel on the right. The detail is the part we're proudest of. When checkout-api failed its health check, DevPulse looked up its last deploy and wrote it into the incident: v2.0.0, shipped to production by Nishant. Whoever is on call starts with a suspect, not a blank page.");

  // ── 4. Architecture ─────────────────────────────────
  s = pres.addSlide({ masterName: "DP_CONTENT", sectionTitle: "Pitch" });
  s.addText("Two languages, zero API code", { placeholder: "title" });
  const boxW = 3.3;
  const boxX = [M, (M + (W - M - boxW)) / 2, W - M - boxW];
  const boxes = [
    { x: boxX[0], name: "Browser", ic: "LuGlobe", hex: HEX.lt1, sub: "Vite + plain JavaScript", body: "Imports both Graft packages and calls their methods" },
    { x: boxX[1], name: "Node.js orchestrator", ic: "LuServer", hex: HEX.accent6, sub: "IncidentManager · Ops", body: "Incidents and cross-module workflows" },
    { x: boxX[2], name: "Python engine", ic: "LuZap", hex: HEX.accent5, sub: "HealthChecker · LogAnalyzer", sub2: "EnvDiffer · DeployTracker", body: "Checks, logs, drift, deploys" },
  ];
  for (const b of boxes) {
    s.addShape(S.ROUNDED_RECTANGLE, { x: b.x, y: 1.65, w: boxW, h: 2.1, rectRadius: 0.12, fill: { color: PANEL }, line: { color: b.hex === HEX.lt1 ? MUTED : schemeFor(b.hex), transparency: 40, width: 1.25 }, shadow: shadow(), objectName: `${b.name} box` });
    await iconDisc(s, b.ic, b.hex, b.x + 0.25, 1.85, 0.55, b.name);
    s.addText(b.name, { x: b.x + 0.95, y: 1.82, w: boxW - 1.05, h: 0.6, fontSize: 16, bold: true, color: TEXT, margin: 0, valign: "middle", isTextBox: true, objectName: `${b.name} title` });
    s.addText(
      [
        { text: b.sub, options: { fontFace: CODE_FONT, fontSize: 12, color: b.hex === HEX.lt1 ? MUTED : schemeFor(b.hex), breakLine: true } },
        ...(b.sub2 ? [{ text: b.sub2, options: { fontFace: CODE_FONT, fontSize: 12, color: schemeFor(b.hex), breakLine: true } }] : []),
        { text: b.body, options: { fontSize: 14, color: MUTED } },
      ],
      { x: b.x + 0.25, y: 2.55, w: boxW - 0.5, h: 1.1, valign: "top", margin: 0, paraSpaceAfter: 4, isTextBox: true, objectName: `${b.name} detail` }
    );
  }
  for (const [x1, x2] of [[boxX[0] + boxW, boxX[1]], [boxX[1] + boxW, boxX[2]]]) {
    s.addShape(S.LINE, { x: x1 + 0.08, y: 2.7, w: x2 - x1 - 0.16, h: 0, line: { color: C.accent1, width: 2, endArrowType: "triangle" }, objectName: "graft arrow" });
    s.addText("Graft", { x: x1, y: 2.3, w: x2 - x1, h: 0.3, fontSize: 12, bold: true, color: C.accent1, align: "center", margin: 0, isTextBox: true, objectName: "graft arrow label" });
  }
  const bx = boxX[0] + boxW / 2;
  const px = boxX[2] + boxW / 2;
  s.addShape(S.LINE, { x: bx, y: 3.75, w: 0, h: 0.4, line: { color: C.accent1, width: 1.5, dashType: "dash" }, objectName: "direct path down" });
  s.addShape(S.LINE, { x: bx, y: 4.15, w: px - bx, h: 0, line: { color: C.accent1, width: 1.5, dashType: "dash" }, objectName: "direct path across" });
  s.addShape(S.LINE, { x: px, y: 3.75, w: 0, h: 0.4, line: { color: C.accent1, width: 1.5, dashType: "dash", beginArrowType: "triangle" }, objectName: "direct path up" });
  s.addText("Graft, direct: the browser reads Python data without going through Node", { x: bx + 1.4, y: 4.2, w: px - bx - 2.8, h: 0.3, fontSize: 12, color: MUTED, align: "center", margin: 0, isTextBox: true, objectName: "direct path label" });
  const stats = [
    ["0", "REST endpoints, controllers or HTTP clients written"],
    ["35", "methods exposed automatically as packages and AI tools"],
    ["2", "languages, one way of calling code"],
  ];
  const statW = (CONTENT_W - 2 * 0.3) / 3;
  stats.forEach(([n, label], i) => {
    const x = M + i * (statW + 0.3);
    s.addShape(S.ROUNDED_RECTANGLE, { x, y: 4.85, w: statW, h: 1.75, rectRadius: 0.12, fill: { color: PANEL }, line: { color: MUTED, transparency: 82, width: 0.75 }, objectName: `stat ${n}` });
    s.addText(n, { x: x + 0.3, y: 5.0, w: 1.4, h: 1.45, fontSize: 60, bold: true, color: C.accent1, margin: 0, valign: "middle", isTextBox: true, objectName: `stat ${n} number` });
    s.addText(label, { x: x + 1.6, y: 5.0, w: statW - 1.85, h: 1.45, fontSize: 15, color: TEXT, margin: 0, valign: "middle", isTextBox: true, objectName: `stat ${n} label` });
  });
  s.addNotes("Graftcode Gateway hosts each backend and exposes its public methods. The Node.js orchestrator installs the Python engine as a package and calls it like local code; the browser installs both. 35 methods are exposed this way, and every one is also an MCP tool for AI agents.");

  // ── 5. Code ─────────────────────────────────────────
  s = pres.addSlide({ masterName: "DP_CONTENT", sectionTitle: "Pitch" });
  s.addText("The whole integration is a method call", { placeholder: "title" });
  const panelW = (CONTENT_W - 0.35) / 2;
  codePanel(s, {
    x: M, y: 1.6, w: panelW, h: 3.55, label: "Python engine: this is the entire API", label2: C.accent5,
    lines: [
      [["class ", C.accent1], ["HealthChecker", TEXT], [":", TEXT]],
      [["    @staticmethod", MUTED]],
      [["    def ", C.accent1], ["check_all", C.accent4], ["() -> str:", TEXT]],
      [["        ...  # ping every service", MUTED]],
      [[" ", TEXT]],
      [["    @staticmethod", MUTED]],
      [["    def ", C.accent1], ["status_board", C.accent4], ["() -> str:", TEXT]],
      [["        ...  # JSON for the dashboard", MUTED]],
    ],
  });
  codePanel(s, {
    x: M + panelW + 0.35, y: 1.6, w: panelW, h: 3.55, label: "Node.js orchestrator: install it, call it", label2: C.accent6,
    lines: [
      [["const ", C.accent1], ["{ HealthChecker } =", TEXT]],
      [["  require(", TEXT], ['"@graft/pypi-devpulse-engine"', C.accent2], [");", TEXT]],
      [[" ", TEXT]],
      [["await ", C.accent1], ["HealthChecker.", TEXT], ["checkAll", C.accent4], ["();", TEXT]],
      [["const ", C.accent1], ["board = JSON.parse(", TEXT]],
      [["  await ", C.accent1], ["HealthChecker.", TEXT], ["statusBoard", C.accent4], ["());", TEXT]],
    ],
  });
  s.addText("Not written anywhere in DevPulse", { x: M, y: 5.45, w: 6, h: 0.35, fontSize: 14, bold: true, color: MUTED, margin: 0, isTextBox: true, objectName: "not written label" });
  const chips = ["Routes", "Controllers", "DTOs", "HTTP clients", "OpenAPI spec", "MCP server", "fetch() calls"];
  const chipW = (CONTENT_W - 6 * 0.15) / chips.length;
  chips.forEach((c, i) => {
    s.addText(c, {
      x: M + i * (chipW + 0.15), y: 5.9, w: chipW, h: 0.55, fontSize: 14, color: MUTED, strike: "sngStrike", align: "center", valign: "middle", margin: 0,
      shape: S.ROUNDED_RECTANGLE, rectRadius: 0.27, fill: { color: PANEL }, line: { color: C.accent3, transparency: 55, width: 1 }, objectName: `${c} chip`,
    });
  });
  s.addNotes("Left is real code from the Python engine: a plain class with typed static methods, no framework. Right is how the Node.js service calls it, after installing the generated Graft package. Method names become camelCase in JavaScript. Nothing in the bottom row exists in the repo.");

  // ── 6. Live demo ────────────────────────────────────
  pres.addSection({ title: "Demo" });
  s = pres.addSlide({ masterName: "DP_SECTION", sectionTitle: "Demo" });
  s.addText("Live demo", { placeholder: "title" });
  s.addText("Break checkout-api, watch DevPulse explain it, then fix it", { placeholder: "body" });
  const demoSteps = [
    ["It's down", "checkout-api is red and an incident has opened by itself"],
    ["It names the cause", "Last deploy before failure: v2.0.0 by Nishant"],
    ["Roll back", "Inderjeet records v1.9.4 to production"],
    ["It closes itself", "Healthy, then Run checks: the incident resolves on its own"],
  ];
  const demoSlot = CONTENT_W / demoSteps.length;
  s.addShape(S.LINE, { x: M + demoSlot / 2, y: 4.65, w: demoSlot * (demoSteps.length - 1), h: 0, line: { color: MUTED, transparency: 60, width: 1.5 }, objectName: "demo steps line" });
  demoSteps.forEach(([head, body], i) => {
    const cx = M + demoSlot * i + demoSlot / 2;
    s.addShape(S.OVAL, { x: cx - 0.35, y: 4.3, w: 0.7, h: 0.7, fill: { color: C.accent4 }, line: { color: BG, width: 3 }, objectName: `demo step ${i + 1} circle` });
    s.addText(String(i + 1), { x: cx - 0.35, y: 4.3, w: 0.7, h: 0.7, fontSize: 22, bold: true, color: BG, align: "center", valign: "middle", margin: 0, isTextBox: true, objectName: `demo step ${i + 1} number` });
    s.addText(
      [
        { text: head, options: { bold: true, color: TEXT, fontSize: 18, breakLine: true } },
        { text: body, options: { color: MUTED, fontSize: 14 } },
      ],
      { x: cx - demoSlot / 2 + 0.15, y: 5.15, w: demoSlot - 0.3, h: 1.2, align: "center", valign: "top", margin: 0, paraSpaceAfter: 4, isTextBox: true, objectName: `demo step ${i + 1} text` }
    );
  });
  s.addNotes("Switch to the dashboard at localhost:3000, with the checkout-api control page at localhost:8090 in another tab. 1) Status tab: checkout-api is red, and incident #3 on the right opened by itself. 2) Point at 'Last deploy before failure': v2.0.0 by Nishant. 3) Deploys tab: record checkout-api, production, v1.9.4, Inderjeet, 'Roll back new payment flow'. 4) Control page: click Healthy. Back in the dashboard click Run checks: the toast says it resolved #3 and the incident moves to Recently resolved. If anything fails, the backup slides after Thank you show the same steps.");

  pres.addSection({ title: "Close" });
  // ── 7. Lessons ──────────────────────────────────────
  s = pres.addSlide({ masterName: "DP_CONTENT", sectionTitle: "Close" });
  s.addText("What we learned building on Graftcode", { placeholder: "title" });
  const lessons = [
    ["LuBug", HEX.accent3, "Default arguments were dropped", "The generated JavaScript client sent each parameter's default value, whatever the caller passed. Log filters silently did nothing.", "Public Python methods take no default values."],
    ["LuKeyRound", HEX.accent4, "Registry IDs change on restart", "Without a project key, every gateway run publishes its packages under a new registry address.", "The Node.js container reads /registry at startup and installs the current package."],
    ["LuBraces", HEX.accent5, "No dict in public signatures", "One public helper typed with dict blocked package generation for the whole module.", "Storage helpers are private; dashboard methods return JSON strings."],
  ];
  const lessonW = (CONTENT_W - 2 * 0.3) / 3;
  for (const [i, [ic, hex, head, problem, fix]] of lessons.entries()) {
    const x = M + i * (lessonW + 0.3);
    s.addShape(S.ROUNDED_RECTANGLE, { x, y: 1.6, w: lessonW, h: 4.95, rectRadius: 0.12, fill: { color: PANEL }, line: { color: MUTED, transparency: 82, width: 0.75 }, shadow: shadow(), objectName: `${head} card` });
    await iconDisc(s, ic, hex, x + 0.3, 1.85, 0.6, head);
    s.addText(head, { x: x + 0.3, y: 2.6, w: lessonW - 0.6, h: 0.75, fontSize: 18, bold: true, color: TEXT, margin: 0, valign: "top", isTextBox: true, objectName: `${head} heading` });
    s.addText(problem, { x: x + 0.3, y: 3.4, w: lessonW - 0.6, h: 1.4, fontSize: 14, color: MUTED, margin: 0, valign: "top", isTextBox: true, objectName: `${head} problem` });
    s.addText(
      [
        { text: "What we did", options: { bold: true, color: schemeFor(hex), fontSize: 12, breakLine: true } },
        { text: fix, options: { color: TEXT, fontSize: 14 } },
      ],
      { x: x + 0.3, y: 4.95, w: lessonW - 0.6, h: 1.4, margin: 0, valign: "top", paraSpaceAfter: 3, isTextBox: true, objectName: `${head} fix` }
    );
  }
  s.addNotes("Three things we hit and worked around. The first is a bug in the JavaScript client generator: for a Python parameter with a default value, the generated call passes the default instead of the argument. Worth showing the Graftcode team.");

  // ── 8. Thank you ────────────────────────────────────
  s = pres.addSlide({ masterName: "DP_TITLE", sectionTitle: "Close" });
  {
    const h = 1.75, w = h * heroAspect;
    s.addImage({ data: await hero(1000), x: M - 0.05, y: 0.45, w, h, altText: "DevPulse status monitor", objectName: "hero monitor small" });
  }
  s.addText("Thank you", { placeholder: "title" });
  s.addText("DevPulse: one screen for uptime, logs, config and deploys. Questions welcome.", { placeholder: "body" });
  const qr = await QRCode.toString(REPO_URL, { type: "svg", width: 1200, margin: 2, errorCorrectionLevel: "M", color: { dark: "#141415", light: "#FFFFFF" } });
  s.addImage({ data: "image/svg+xml;base64," + Buffer.from(qr).toString("base64"), x: M, y: 5.2, w: 1.45, h: 1.45, altText: `QR code for ${REPO_URL}`, objectName: "repo QR code" });
  s.addText(
    [
      { text: "Scan for the code", options: { fontSize: 12, color: MUTED, breakLine: true } },
      { text: "github.com/Nishant2009/", options: { fontFace: CODE_FONT, fontSize: 13, color: C.accent1, breakLine: true } },
      { text: "devpulse-build-without-apis", options: { fontFace: CODE_FONT, fontSize: 13, color: C.accent1 } },
    ],
    { x: M + 1.7, y: 5.3, w: 3.9, h: 1.2, valign: "middle", margin: 0, paraSpaceAfter: 2, isTextBox: true, objectName: "repo link" }
  );
  const takeaways = [
    ["Incidents that explain themselves", "Failures open incidents automatically, naming the last deploy."],
    ["Two languages, zero API code", "Python and Node.js call each other's methods through Graftcode."],
    ["Ready for AI agents", "All 35 methods are MCP tools with no extra code."],
  ];
  for (const [i, [head, body]] of takeaways.entries()) {
    const y = 1.55 + i * 1.45;
    s.addShape(S.ROUNDED_RECTANGLE, { x: 6.75, y, w: W - M - 6.75, h: 1.2, rectRadius: 0.12, fill: { color: PANEL }, line: { color: MUTED, transparency: 82, width: 0.75 }, shadow: shadow(), objectName: `takeaway ${i + 1} card` });
    s.addImage({ data: await icon("LuCircleCheck", HEX.accent2), x: 7.0, y: y + 0.35, w: 0.5, h: 0.5, altText: "check", objectName: `takeaway ${i + 1} check` });
    s.addText(
      [
        { text: head, options: { bold: true, color: TEXT, fontSize: 18, breakLine: true } },
        { text: body, options: { color: MUTED, fontSize: 14 } },
      ],
      { x: 7.75, y: y + 0.12, w: W - M - 7.75 - 0.25, h: 0.95, valign: "middle", margin: 0, isTextBox: true, objectName: `takeaway ${i + 1} text` }
    );
  }
  s.addText(
    [
      { text: "Next: ", options: { bold: true, color: TEXT } },
      { text: "scheduled checks · Slack and email alerts · login and access control", options: { color: MUTED } },
    ],
    { x: 6.75, y: 6.0, w: W - M - 6.75, h: 0.4, fontSize: 14, valign: "middle", margin: 0, isTextBox: true, objectName: "next steps" }
  );
  s.addNotes("To sum up: incidents that explain themselves, two languages with no API code between them, and every method ready for AI agents. Next we'd add scheduled checks, alerts and login. The QR code opens the repo. Thanks, happy to take questions.");

  // ── Backup: how to use ──────────────────────────────
  pres.addSection({ title: "Backup" });
  s = pres.addSlide({ masterName: "DP_SECTION", sectionTitle: "Backup" });
  s.addText("Backup: how to use DevPulse", { placeholder: "title" });
  s.addText("If the live demo cannot run: the same story in six steps, with screenshots", { placeholder: "body" });
  const stepsRow = ["Add services", "Run checks", "Read the logs", "Compare environments", "Track deploys", "Resolve"];
  const slot = CONTENT_W / stepsRow.length;
  s.addShape(S.LINE, { x: M + slot / 2, y: 4.85, w: slot * (stepsRow.length - 1), h: 0, line: { color: MUTED, transparency: 60, width: 1.5 }, objectName: "steps line" });
  stepsRow.forEach((label, i) => {
    const cx = M + slot * i + slot / 2;
    s.addShape(S.OVAL, { x: cx - 0.35, y: 4.5, w: 0.7, h: 0.7, fill: { color: C.accent4 }, line: { color: BG, width: 3 }, objectName: `step ${i + 1} circle` });
    s.addText(String(i + 1), { x: cx - 0.35, y: 4.5, w: 0.7, h: 0.7, fontSize: 22, bold: true, color: BG, align: "center", valign: "middle", margin: 0, isTextBox: true, objectName: `step ${i + 1} number` });
    s.addText(label, { x: cx - slot / 2 + 0.05, y: 5.35, w: slot - 0.1, h: 0.7, fontSize: 16, bold: true, color: TEXT, align: "center", valign: "top", margin: 0, isTextBox: true, objectName: `step ${i + 1} label` });
  });
  s.addNotes("Backup slides. Use them if the live demo cannot run, or during questions.");

  const WIN_W = 7.75;
  const COL_X = M + WIN_W + 0.45;
  const COL_W = W - M - COL_X;

  // ── Backup: step 1 ──────────────────────────────
  s = pres.addSlide({ masterName: "DP_STEP", sectionTitle: "Backup" });
  s.addText("Step 1 · Status tab", { placeholder: "kicker" });
  s.addText("Add the services you depend on", { placeholder: "title" });
  let win = addWindow(s, img.add, M, 1.7, WIN_W, "localhost:3000", "Adding orders-api");
  mark(s, win, layoutPx(MARKS.add[1], img.add), 1);
  mark(s, win, layoutPx(MARKS.add[2], img.add), 2);
  let end = instructions(s, [
    { n: 1, head: "Name it, paste its URL", body: "Any http or https endpoint. A /health route works best." },
    { n: 2, head: "Click Add service", body: "DevPulse checks it straight away, then keeps its response time, uptime and last 30 checks." },
  ], COL_X, 1.85, COL_W);
  note(s, "Under the hood: the browser calls HealthChecker.add_service() in the Python engine directly. There is no endpoint in between.", COL_X, end + 0.1, COL_W, 0.8);
  s.addNotes("Type a name and a URL and click Add service. In the demo we add orders-api, pointed at a host that doesn't exist, so we can watch DevPulse catch it.");

  // ── Backup: step 2 ──────────────────────────────
  s = pres.addSlide({ masterName: "DP_STEP", sectionTitle: "Backup" });
  s.addText("Step 2 · Status tab", { placeholder: "kicker" });
  s.addText("Run checks: failures open incidents", { placeholder: "title" });
  win = addWindow(s, img.run, M, 1.7, WIN_W, "localhost:3000", "After Run checks");
  mark(s, win, layoutPx(MARKS.run[1], img.run), 1);
  mark(s, win, layoutPx(MARKS.run[2], img.run), 2);
  mark(s, win, layoutPx(MARKS.run[3], img.run), 3, "l");
  mark(s, win, layoutPx(MARKS.run[4], img.run), 4);
  instructions(s, [
    { n: 1, head: "Click Run checks", body: "The Node.js orchestrator has the Python engine check every service in parallel." },
    { n: 2, head: "Failures turn red", body: "With the error message and response history." },
    { n: 3, head: "An incident opens itself", body: "Critical when a service is down, warning when it's degraded." },
    { n: 4, head: "A summary confirms it", body: "Recovered services close their own incident on the next run." },
  ], COL_X, 1.85, COL_W);
  s.addNotes("Run checks is the cross-language flow: browser to Node.js, Node.js to Python, and back. orders-api fails, its card turns red, incident #4 opens on its own naming Nishant's v0.9.0 deploy, and the toast summarises what happened.");

  // ── Backup: step 2, what you get ────────────────────
  s = pres.addSlide({ masterName: "DP_STEP", sectionTitle: "Backup" });
  s.addText("Step 2 · What you get", { placeholder: "kicker" });
  s.addText("Every incident names its likely cause", { placeholder: "title" });
  const incH = 4.1;
  const incW = (incH * img.incident.pw) / img.incident.ph;
  s.addShape(S.ROUNDED_RECTANGLE, { x: M, y: 1.8, w: incW + 0.6, h: incH + 0.5, rectRadius: 0.14, fill: { color: PANEL }, line: { color: MUTED, transparency: 80, width: 0.75 }, shadow: shadow(), objectName: "incident close-up panel" });
  s.addImage({ data: img.incident.data, x: M + 0.3, y: 2.05, w: incW, h: incH, altText: "Incident for checkout-api showing the last deploy before the failure", objectName: "incident close-up" });
  const incWin = { x: M + 0.3, y: 2.05, scale: incW / img.incident.pw, left: 0, top: img.incident.top };
  mark(s, incWin, fracBox(CLOSEUPS.incident[1], { pw: img.incident.fullW, ph: img.incident.fullH }), 1);
  s.addText("No digging through the deploy log", { x: 7.45, y: 1.95, w: W - M - 7.45, h: 0.5, fontSize: 22, bold: true, color: TEXT, margin: 0, isTextBox: true, objectName: "cause heading" });
  s.addText(
    "When a check fails, the Node.js orchestrator asks the Python engine for that service's latest deploy and writes it into the incident. Whoever is on call starts with a suspect instead of a blank page.",
    { x: 7.45, y: 2.55, w: W - M - 7.45, h: 1.6, fontSize: 16, color: MUTED, margin: 0, valign: "top", isTextBox: true, objectName: "cause body" }
  );
  const flow = ["Check fails", "Look up last deploy", "Incident names the cause"];
  const flowW = 1.5;
  flow.forEach((label, i) => {
    const x = 7.45 + i * (flowW + 0.3);
    s.addText(label, { x, y: 4.45, w: flowW, h: 0.8, fontSize: 14, bold: true, color: TEXT, align: "center", valign: "middle", margin: 4, shape: S.ROUNDED_RECTANGLE, rectRadius: 0.1, fill: { color: PANEL }, line: { color: i === 2 ? C.accent4 : MUTED, transparency: i === 2 ? 0 : 70, width: 1 }, objectName: `flow ${i + 1}` });
    if (i < flow.length - 1) {
      s.addShape(S.LINE, { x: x + flowW + 0.03, y: 4.85, w: 0.24, h: 0, line: { color: C.accent1, width: 1.75, endArrowType: "triangle" }, objectName: `flow arrow ${i + 1}` });
    }
  });
  s.addText("1", { x: 7.45, y: 5.65, w: 0.32, h: 0.32, fontSize: 13, bold: true, color: BG, align: "center", valign: "middle", margin: 0, shape: S.OVAL, fill: { color: C.accent4 }, objectName: "legend badge" });
  s.addText("v2.0.0 shipped to production by Nishant, then checkout-api went down.", { x: 7.95, y: 5.6, w: W - M - 7.95, h: 0.45, fontSize: 14, color: TEXT, margin: 0, valign: "middle", isTextBox: true, objectName: "legend text" });
  s.addNotes("This is the part we're proudest of. The incident for checkout-api already says Nishant shipped v2.0.0 to production right before it broke. That lookup happens in Node.js, against data in Python, through Graftcode.");

  // ── Backup: step 3 ──────────────────────────────
  s = pres.addSlide({ masterName: "DP_STEP", sectionTitle: "Backup" });
  s.addText("Step 3 · Logs tab", { placeholder: "kicker" });
  s.addText("Find the errors behind the incident", { placeholder: "title" });
  win = addWindow(s, img.logs, M, 1.7, WIN_W, "localhost:3000", "Logs filtered to errors matching payment");
  mark(s, win, layoutPx(MARKS.logs[1], img.logs), 1);
  mark(s, win, layoutPx(MARKS.logs[2], img.logs), 2);
  mark(s, win, layoutPx(MARKS.logs[3], img.logs), 3, "l");
  end = instructions(s, [
    { n: 1, head: "Filter by severity", body: "Each line's severity is detected when logs are ingested." },
    { n: 2, head: "Search any word", body: "Matches are highlighted as you type." },
    { n: 3, head: "Read the pattern", body: "Every payment error comes from checkout-api, including its own live health log." },
  ], COL_X, 1.85, COL_W);
  note(s, "Paste any log output into Ingest logs to add a new source.", COL_X, end + 0.1, COL_W, 0.5);
  s.addNotes("Switch to Logs, filter to errors and search for payment. The card processor failures all come from checkout-api, and the top lines are the stand-in service's own log, pasted in with Copy logs.");

  // ── Backup: step 4 ──────────────────────────────
  s = pres.addSlide({ masterName: "DP_STEP", sectionTitle: "Backup" });
  s.addText("Step 4 · Environments tab", { placeholder: "kicker" });
  s.addText("Spot config drift between environments", { placeholder: "title" });
  win = addWindow(s, img.envs, M, 1.7, WIN_W, "localhost:3000", "Environment variables with only drift shown");
  mark(s, win, layoutPx(MARKS.envs[1], img.envs), 1, "tr");
  mark(s, win, layoutPx(MARKS.envs[2], img.envs), 2, "tr");
  mark(s, win, layoutPx(MARKS.envs[3], img.envs), 3);
  end = instructions(s, [
    { n: 1, head: "Show only what differs", body: "All 7 variables differ somewhere across development, staging and production." },
    { n: 2, head: "Catch missing variables", body: "Production has no FEATURE_ONE_CLICK_PAY, so one-click pay is off there.", lines: 3 },
    { n: 3, head: "Secrets stay hidden", body: "Values are masked, but drift is still flagged." },
  ], COL_X, 1.85, COL_W);
  note(s, "Load any .env file under Load or replace an environment.", COL_X, end + 0.1, COL_W, 0.5);
  s.addNotes("Tick Only drift. Production is missing a feature flag, dev runs a smaller DB pool, and the Stripe key differs everywhere without its value ever being shown.");

  // ── Backup: step 5 ──────────────────────────────
  s = pres.addSlide({ masterName: "DP_STEP", sectionTitle: "Backup" });
  s.addText("Step 5 · Deploys tab", { placeholder: "kicker" });
  s.addText("See what's live where, record deploys", { placeholder: "title" });
  win = addWindow(s, img.deploys, M, 1.7, WIN_W, "localhost:3000", "Deploys tab after recording a rollback");
  mark(s, win, layoutPx(MARKS.deploys[1], img.deploys), 1);
  mark(s, win, layoutPx(MARKS.deploys[2], img.deploys), 2);
  mark(s, win, layoutPx(MARKS.deploys[3], img.deploys), 3, "l");
  mark(s, win, layoutPx(MARKS.deploys[4], img.deploys), 4);
  instructions(s, [
    { n: 1, head: "Record a deploy", body: "Here: Inderjeet rolls checkout-api back to v1.9.4." },
    { n: 2, head: "See what's waiting", body: "Staging builds not yet in production are flagged." },
    { n: 3, head: "Full history", body: "Who shipped what, when, and why." },
    { n: 4, head: "Logged automatically", body: "The orchestrator also writes the deploy into the log stream." },
  ], COL_X, 1.85, COL_W);
  s.addNotes("Inderjeet rolls checkout-api back to v1.9.4. The deploy goes through the Node.js orchestrator, which records it in Python and adds a line to the logs, so the matrix, history and log stream all agree.");

  // ── Backup: step 6 ──────────────────────────────
  s = pres.addSlide({ masterName: "DP_STEP", sectionTitle: "Backup" });
  s.addText("Step 6 · Incidents panel", { placeholder: "kicker" });
  s.addText("Resolve it and close the loop", { placeholder: "title" });
  // The panel is too tall for one slide, so show its two real halves side by side.
  const halfW = 3.3;
  const pad = 0.2;
  const openH = (halfW * img.railOpen.ph) / img.railOpen.pw;
  const resolvedH = (halfW * img.railResolved.ph) / img.railResolved.pw;
  const openX = M + pad;
  const resolvedX = M + halfW + 2 * pad + 0.35 + pad;
  [[M, openH], [resolvedX - pad, resolvedH]].forEach(([x, h], i) => {
    s.addShape(S.ROUNDED_RECTANGLE, { x, y: 1.75 - pad, w: halfW + 2 * pad, h: h + 2 * pad, rectRadius: 0.14, fill: { color: PANEL }, line: { color: MUTED, transparency: 80, width: 0.75 }, shadow: shadow(), objectName: `incidents panel frame ${i + 1}` });
  });
  s.addImage({ data: img.railOpen.data, x: openX, y: 1.75, w: halfW, h: openH, altText: "Incidents panel: open orders-api incident with its Resolve button", objectName: "incidents panel, open" });
  s.addImage({ data: img.railResolved.data, x: resolvedX, y: 1.75, w: halfW, h: resolvedH, altText: "Incidents panel: checkout-api incident under Recently resolved", objectName: "incidents panel, resolved" });
  const openWin = { x: openX, y: 1.75, scale: halfW / img.railOpen.pw, left: 0, top: img.railOpen.top };
  const resolvedWin = { x: resolvedX, y: 1.75, scale: halfW / img.railResolved.pw, left: 0, top: img.railResolved.top };
  const railFull = { pw: img.railOpen.fullW, ph: img.railOpen.fullH };
  mark(s, openWin, fracBox(CLOSEUPS.rail[1], railFull), 1);
  mark(s, openWin, fracBox(CLOSEUPS.rail[2], railFull), 2, "l");
  mark(s, openWin, fracBox(CLOSEUPS.rail[3], railFull), 3);
  mark(s, resolvedWin, fracBox(CLOSEUPS.rail[4], railFull), 4, "tr");
  const colX = resolvedX + halfW + pad + 0.45;
  instructions(s, [
    { n: 1, head: "Open incidents stay on every tab", body: "With severity, age, and whether DevPulse detected them itself." },
    { n: 2, head: "Resolve when it's fixed", body: "One click. The header counts update everywhere." },
    { n: 3, head: "Open one by hand", body: "Use New for problems a health check can't see." },
    { n: 4, head: "Or let it close itself", body: "After the rollback, checkout-api passed its next check and its incident closed on its own." },
  ], colX, 1.85, W - M - colX);
  s.addNotes("Live, click Healthy on the checkout-api control page, then Run checks: checkout-api turns green and its incident moves to Recently resolved by itself. Resolve the others by hand, or open one with New.");

  // ── Backup: Vision and MCP ──────────────────────────
  s = pres.addSlide({ masterName: "DP_CONTENT", sectionTitle: "Backup" });
  s.addText("Every method is also a package and an AI tool", { placeholder: "title" });
  addWindow(s, img.vision, M, 1.6, 7.6, "localhost:80/GV", "Graftcode Vision listing HealthChecker methods");
  const extras = [
    ["LuSearch", HEX.accent1, "Graftcode Vision", "Lists every Python method with its docstring, ready to try, plus install commands for six package managers."],
    ["LuPackage", HEX.accent6, "Typed client packages", "The frontend and the Node.js service use these generated packages. No client code was written by hand."],
    ["LuBot", HEX.accent4, "MCP for AI agents", "With the included .mcp.json, ask Claude Code which services are down and what was deployed to them last."],
  ];
  for (const [i, [ic, hex, head, body]] of extras.entries()) {
    const y = 1.7 + i * 1.6;
    await iconDisc(s, ic, hex, 8.75, y, 0.6, head);
    s.addText(
      [
        { text: head, options: { bold: true, color: TEXT, fontSize: 18, breakLine: true } },
        { text: body, options: { color: MUTED, fontSize: 14 } },
      ],
      { x: 9.55, y: y - 0.05, w: W - M - 9.55, h: 1.45, valign: "top", margin: 0, paraSpaceAfter: 3, isTextBox: true, objectName: `${head} text` }
    );
  }
  s.addNotes("Graftcode Vision is generated from the code: here are HealthChecker's eight methods, with docstrings and typed parameters. The same methods are packages for six package managers and MCP tools for AI agents.");

  // ── Backup: run it ──────────────────────────────────
  s = pres.addSlide({ masterName: "DP_CONTENT", sectionTitle: "Backup" });
  s.addText("Run it in two commands", { placeholder: "title" });
  codePanel(s, {
    x: M, y: 1.6, w: 6.9, h: 2.9, label: "Terminal", label2: MUTED,
    lines: [
      [["$ ", C.accent2], ["./scripts/demo.sh", TEXT]],
      [["  # builds both gateways, loads demo data", MUTED]],
      [[" ", TEXT]],
      [["$ ", C.accent2], ["cd frontend && npm run dev", TEXT]],
      [["  # then open http://localhost:3000", MUTED]],
    ],
  });
  s.addText(
    [
      { text: "Needs ", options: { color: MUTED } },
      { text: "Docker, Node.js and Python 3", options: { color: TEXT, bold: true } },
      { text: ", plus internet access for the Graftcode package registry.", options: { color: MUTED } },
    ],
    { x: M, y: 4.8, w: 6.9, h: 0.7, fontSize: 15, margin: 0, valign: "top", isTextBox: true, objectName: "requirements" }
  );
  s.addText("Data lives in a Docker volume and survives rebuilds; demo.sh resets it.", { x: M, y: 5.55, w: 6.9, h: 0.5, fontSize: 14, color: MUTED, margin: 0, valign: "top", isTextBox: true, objectName: "data note" });
  const rows = [
    ["Dashboard", "localhost:3000"],
    ["Python engine", "localhost:80"],
    ["Node.js orchestrator", "localhost:81"],
    ["Graftcode Vision", "/GV on either port"],
    ["MCP for AI agents", "/mcp on either port"],
  ];
  s.addTable(
    [
      [
        { text: "What", options: { bold: true, color: MUTED, fill: { color: PANEL } } },
        { text: "Where", options: { bold: true, color: MUTED, fill: { color: PANEL } } },
      ],
      ...rows.map(([a, b]) => [
        { text: a, options: { color: TEXT } },
        { text: b, options: { color: C.accent1, fontFace: CODE_FONT } },
      ]),
    ],
    { x: 7.95, y: 1.6, w: W - M - 7.95, colW: [2.15, W - M - 7.95 - 2.15], rowH: 0.55, fontSize: 14, valign: "middle", margin: [0.05, 0.12, 0.05, 0.12], border: { type: "solid", pt: 0.75, color: HEX.dk2 }, fill: { color: BG }, objectName: "endpoints table" }
  );
  s.addNotes("Two commands get a fresh demo running. The table lists where everything lives, including Vision and the MCP endpoints.");

  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  const fallbacks = await fillSvgFallbacks(OUT);
  console.log("svg images with rendered fallbacks:", fallbacks);
  console.log("wrote", OUT);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
