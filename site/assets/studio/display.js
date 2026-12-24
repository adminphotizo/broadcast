// A screen: /o/obs, /o/freeshow or /o/stage (?k=screen key). Listens only; never writes.
// Keeps the last picture through any network problem and reconnects with backoff.
import { OUTPUTS, TEMPLATE_BY_ID, emptyState, normaliseState, withPos, stingMs } from "./core.js";
import { renderGraphic, wrapGraphic, applyPlace, fitAll, tickAll, visibleFor, itemKey, stingFiles } from "./render.js";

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
let fresh = false; // true once the room has answered: until then this is the last picture, from the cache
const now = () => Date.now() + offset;
try { const c = JSON.parse(localStorage.getItem(CACHE) || "null"); if (c) state = normaliseState(c); } catch { /* private mode */ }

// Fit the 1920×1080 stage to the window (OBS browser sources are exactly 1920×1080, so scale 1).
function scale() {
  const s = Math.min(innerWidth / 1920, innerHeight / 1080);
  stage.style.transform = `translate(${(innerWidth - 1920 * s) / 2}px, ${(innerHeight - 1080 * s) / 2}px) scale(${s})`;
}
addEventListener("resize", scale);
scale();

const shown = new Map(); // id -> { el (the wrapper), key, item }
// Graphics being dragged on a desk right now: id -> { part: position }. The saved place takes over when it changes,
// or when the desk goes quiet (it repeats the position while the graphic is held).
const dragging = new Map();
const DRAG_QUIET_MS = 2000;
function put(id) {
  const s = shown.get(id);
  if (!s) return;
  let it = s.item;
  const d = dragging.get(id);
  if (d) it = withPos(it, output, d.part, d.pos);
  applyPlace(s.el, it, output, state.outputs[output]);
}
function onDrag(m) {
  if (m.output !== output) return;
  clearTimeout(dragging.get(m.id)?.timer);
  dragging.set(m.id, { part: m.part, pos: { x: m.x, y: m.y, s: m.s }, timer: setTimeout(() => { dragging.delete(m.id); put(m.id); }, DRAG_QUIET_MS) });
  put(m.id);
}
// Never started: a sting that is already under way (a page that reloads, or a screen added late, must not play it
// again), and any video the cache remembers but the room has not confirmed.
const LATE_MS = 1500;
const ctx = { now, output, quiet: preview };
const mayStart = (it) => (stingMs(it) ? fresh && now() - it.takenAt < LATE_MS : fresh || TEMPLATE_BY_ID[it.template].kind !== "youtube");
const placeKey = (it) => JSON.stringify([it.pos, it.parts]);
function draw() {
  const cfg = state.outputs[output];
  if (!cfg) return; // not a screen
  stage.classList.toggle("calm", cfg.reduceMotion);
  document.body.classList.toggle("solid", cfg.mode === "solid" && cfg.enabled);
  const items = visibleFor(state, output);
  // Stage screen: the speaker timer appears by itself whenever it is set, unless something full-screen is up.
  if (output === "stage" && cfg.enabled && state.timer.mode !== "idle" && !items.some((it) => it.slot === "fullscreen")) {
    items.unshift({ id: "_stage_timer", template: "stage_timer", data: { next: "" }, slot: "fullscreen", state: "on", targets: { stage: true }, takenAt: 0 });
  }
  const want = new Set(items.map((it) => it.id));
  for (const [id, s] of shown) {
    if (!want.has(id)) {
      shown.delete(id);
      s.el.firstChild.classList.add("out");
      setTimeout(() => s.el.remove(), 600);
    }
  }
  items.forEach((it, i) => {
    const k = itemKey(it);
    let cur = shown.get(it.id);
    if (cur?.key !== k && !mayStart(it)) return;
    if (!cur) {
      cur = { el: wrapGraphic(it, ctx) };
      stage.append(cur.el);
      shown.set(it.id, cur);
      fitAll(cur.el);
    } else if (cur.key !== k) {
      const g = renderGraphic(it, ctx);
      g.classList.add("swap");
      cur.el.replaceChildren(g);
      fitAll(g);
    }
    if (cur.item && placeKey(cur.item) !== placeKey(it)) { clearTimeout(dragging.get(it.id)?.timer); dragging.delete(it.id); }
    cur.key = k;
    cur.item = it;
    cur.el.style.zIndex = String(i + 1); // items come back to front
  });
  tickAll(stage, state.timer, now());
  for (const id of shown.keys()) put(id); // after tickAll, which builds the timer's parts
  // Reduced motion holds the looping kit videos on one picture.
  for (const v of stage.querySelectorAll("video[loop]")) { if (cfg.reduceMotion) v.pause(); else if (v.paused) v.play().catch(() => {}); }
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
      fresh = true;
      try { localStorage.setItem(CACHE, JSON.stringify(state)); } catch { /* full or private */ }
      draw();
    } else if (msg.t === "drag") onDrag(msg);
    else if (msg.t === "pong") offset = msg.now - Date.now();
  };
  ws.onclose = (ev) => {
    if (ev.code === 4003) { setStatus("This screen link was replaced. Copy the new link from Control."); return; }
    setStatus("Reconnecting…");
    const wait = Math.min(15000, 500 * 2 ** tries++) + Math.random() * 400;
    setTimeout(connect, wait);
  };
}
setInterval(() => { if (ws?.readyState === 1) ws.send(JSON.stringify({ t: "ping" })); }, 25000);
// Fonts load when they are first used, and change how wide the words are.
document.fonts?.addEventListener("loadingdone", () => fitAll(stage));
// Fetch the stings now, so they start the moment they are shown.
if (!preview) for (const f of stingFiles()) fetch(f).then((r) => r.blob()).catch(() => {});
draw();
connect();
