// A screen: /o/obs, /o/freeshow or /o/stage (?k=screen key). Listens only; never writes.
// Keeps the last picture through any network problem and reconnects with backoff.
import { OUTPUTS, emptyState, normaliseState } from "./core.js";
import { renderGraphic, fitAll, tickAll, visibleFor, itemKey } from "./render.js";

const output = location.pathname.split("/")[2];
const params = new URLSearchParams(location.search);
const key = params.get("k") || "";
const preview = params.has("preview");
const stage = document.getElementById("stage");
const status = document.getElementById("status");
document.body.classList.add(`out-${output}`);
// In the desk's previews, match the desk's dark colour scheme so Chrome keeps the frame see-through.
// (Not on the real screens: OBS must get a plain transparent page.)
if (preview) { document.body.classList.add("preview"); document.documentElement.style.colorScheme = "dark"; }
if (params.get("debug") === "1") document.body.classList.add("debug");

const CACHE = `pfgm-screen-${output}`;
let state = emptyState();
let offset = 0; // server clock minus ours
const now = () => Date.now() + offset;
try { const c = JSON.parse(localStorage.getItem(CACHE) || "null"); if (c) state = normaliseState(c); } catch { /* private mode */ }

// Fit the 1920×1080 stage to the window (OBS browser sources are exactly 1920×1080, so scale 1).
function scale() {
  const s = Math.min(innerWidth / 1920, innerHeight / 1080);
  stage.style.transform = `translate(${(innerWidth - 1920 * s) / 2}px, ${(innerHeight - 1080 * s) / 2}px) scale(${s})`;
}
addEventListener("resize", scale);
scale();

const shown = new Map(); // id -> { el, key }
function draw() {
  const items = visibleFor(state, output);
  // Stage screen: the speaker timer appears by itself whenever it is set, unless something full-screen is up.
  if (output === "stage" && state.timer.mode !== "idle" && !items.some((it) => it.slot === "fullscreen")) {
    items.unshift({ id: "_stage_timer", template: "stage_timer", data: { next: "" }, slot: "fullscreen", state: "on", targets: { stage: true }, takenAt: 0 });
  }
  const want = new Set(items.map((it) => it.id));
  for (const [id, s] of shown) {
    if (!want.has(id)) {
      shown.delete(id);
      s.el.classList.add("out");
      setTimeout(() => s.el.remove(), 600);
    }
  }
  for (const it of items) {
    const k = itemKey(it);
    const cur = shown.get(it.id);
    if (cur && cur.key === k) continue;
    const el = renderGraphic(it, { now, output });
    if (cur) { el.classList.add("swap"); cur.el.replaceWith(el); } else stage.append(el);
    shown.set(it.id, { el, key: k });
    fitAll(el);
  }
  tickAll(stage, state.timer, now());
}
setInterval(() => tickAll(stage, state.timer, now()), 250);

function setStatus(text) {
  // Only shown in previews or with ?debug=1, so the live picture is never covered.
  status.textContent = text;
  status.hidden = !(preview || params.get("debug") === "1") || !text;
}

let ws, tries = 0;
function connect() {
  if (!OUTPUTS.includes(output)) { setStatus("Unknown screen"); return; }
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/o/ws?output=${encodeURIComponent(output)}&k=${encodeURIComponent(key)}`);
  ws.onopen = () => { tries = 0; setStatus(""); };
  ws.onmessage = (ev) => {
    let msg; try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.t === "snapshot") {
      offset = msg.now - Date.now();
      state = normaliseState(msg.state);
      try { localStorage.setItem(CACHE, JSON.stringify(state)); } catch { /* full or private */ }
      draw();
    } else if (msg.t === "pong") offset = msg.now - Date.now();
  };
  ws.onclose = (ev) => {
    if (ev.code === 4003) { setStatus("This screen link was replaced. Copy the new link from Control."); return; }
    setStatus("Reconnecting…");
    const wait = Math.min(15000, 500 * 2 ** tries++) + Math.random() * 400;
    setTimeout(connect, wait);
  };
}
setInterval(() => { if (ws?.readyState === 1) ws.send(JSON.stringify({ t: "ping" })); }, 25000);
document.fonts?.ready.then(draw);
draw();
connect();
