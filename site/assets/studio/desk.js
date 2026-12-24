// The graphics desk on /control: screens, template library, split editor with Send-to switches, rundown, speaker timer.
import { LINK_ITEM, TEMPLATES, TEMPLATE_BY_ID, CATEGORIES, OUTPUTS, OUTPUT_NAMES, pagesOf, pageIndex, timerView, fmtDur, ukClock, normaliseState, emptyState, filledData, canBeSolid } from "./core.js";
import { wrapGraphic, applyPlace, fitAll, tickAll, visibleFor } from "./render.js";
import { frameGeometry, placed, LINK_DEFAULTS } from "./frames.js";
import { Drafts } from "./drafts.js";
import { shownKey, recordShown, cleanShown, shownPlace } from "./shown.js";
import { placePanel } from "./place.js";
import { setupPalette } from "./palette.js";
import { setupGuide } from "./guide.js";

const $ = (s, r = document) => r.querySelector(s);
const h = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const btn = (label, cls, onClick, title) => { const b = h("button", `btn ${cls || ""}`, label); b.type = "button"; if (title) b.title = title; b.addEventListener("click", onClick); return b; };
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private */ } } };

let state = emptyState();
let offset = 0;
const now = () => Date.now() + offset;
let ws = null, ref = 0, tries = 0;
const waiting = new Map();
const panes = [{ id: null, rendered: null, place: null }, { id: null, rendered: null, place: null }];
const drafts = new Drafts();
let liveTyping = store.get("desk-live-typing", false) === true;
let shown = cleanShown(store.get("desk-shown", []));
let rdTab = "rundown"; // or "shown"
let active = 0;
let split = store.get("desk-split", false);
let moveOpen = store.get("desk-move-open", false) === true;
panes[0].id = store.get("desk-pane0", null);
panes[1].id = store.get("desk-pane1", null);

// ---------------------------------------------------------------- connection
function connect() {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/control/ws`);
  setConn("connecting");
  ws.onopen = () => { tries = 0; setConn("ok"); };
  ws.onmessage = (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.t === "snapshot") { offset = m.now - Date.now(); state = normaliseState(m.state); if (m.linkstatus) linkStatus = m.linkstatus; onState(); renderAll(); if (m.log) renderLog(m.log); }
    else if (m.t === "drag") { for (const p of panes) if (p.id === m.id) p.place?.remote(m); }
    else if (m.t === "linkstatus") { linkStatus = m; renderLink(); renderTransition(); }
    else if (m.t === "ack" || m.t === "error") {
      const w = waiting.get(m.ref); waiting.delete(m.ref);
      if (m.t === "error") toast(m.error, "bad");
      w?.(m);
    } else if (m.t === "presence") renderPresence(m);
    else if (m.t === "pong") offset = m.now - Date.now();
  };
  ws.onclose = () => {
    setConn("lost");
    for (const w of waiting.values()) w({ t: "error", error: "Connection lost" });
    waiting.clear();
    setTimeout(connect, Math.min(10000, 500 * 2 ** tries++));
  };
}
function op(o) {
  return new Promise((resolve) => {
    if (ws?.readyState !== 1) { toast("Not connected. Reconnecting…", "bad"); resolve({ t: "error" }); return; }
    const r = ++ref;
    waiting.set(r, resolve);
    ws.send(JSON.stringify({ t: "op", ref: r, op: o }));
  });
}
setInterval(() => { if (ws?.readyState === 1) ws.send(JSON.stringify({ t: "ping" })); }, 25000);

function onState() {
  if (drafts.sync(state)) toast("FreeShow moved to another verse, so your unsaved edit to the last one was dropped.", "bad");
  const list = recordShown(shown, state);
  if (list !== shown) { shown = list; store.set("desk-shown", shown); }
}
// Unsaved edits live only in this page.
addEventListener("beforeunload", (e) => { if (drafts.size) e.preventDefault(); });

function setConn(s) {
  const p = $("#d-conn");
  p.className = `pill conn-${s}`;
  p.textContent = s === "ok" ? "Connected" : s === "lost" ? "Reconnecting…" : "Connecting…";
}
let toastTimer;
function toast(text, kind = "") {
  const t = $("#d-toast");
  t.textContent = text; t.className = `d-toast show ${kind}`;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = "d-toast"; }, 3500);
}

// ---------------------------------------------------------------- helpers
const items = () => state.order.map((id) => state.items[id]).filter(Boolean);
const summary = (it) => {
  const d = it.data || {};
  const t = TEMPLATE_BY_ID[it.template];
  if (t.kind === "lyrics" || t.kind === "verse" || t.kind === "verseFull") {
    const pages = pagesOf(it);
    const head = d.title || d.ref || "";
    return `${head}${pages.length > 1 ? ` · ${pageIndex(it) + 1}/${pages.length}` : ""}`;
  }
  return d.name || d.title || d.heading || d.label || d.text || d.song || d.url || "";
};
/** Redraws a list without losing the keyboard focus or the scroll position. Buttons to keep are marked data-focus. */
function redraw(el, nodes) {
  const held = el.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
  const top = el.scrollTop;
  el.replaceChildren(...nodes);
  el.scrollTop = top;
  if (held) [...el.querySelectorAll("[data-focus]")].find((n) => n.dataset.focus === held)?.focus({ preventScroll: true });
}
const targetText = (tg) => OUTPUTS.filter((o) => tg[o]).map((o) => OUTPUT_NAMES[o]).join(" + ") || "No screen";

// ---------------------------------------------------------------- top bar & screens
function renderAll() {
  const onAir = items().some((i) => i.state === "on");
  const air = $("#d-onair");
  air.textContent = onAir ? "On air" : "Nothing on air";
  air.className = `pill ${onAir ? "pill-live" : ""}`;
  renderScreenSettings();
  for (const o of OUTPUTS) $(`#scr-${o}`)?.classList.toggle("on-air", visibleFor(state, o).length > 0 || (o === "stage" && state.outputs.stage.enabled && state.timer.mode !== "idle"));
  renderScreenLists();
  renderRundown();
  renderPanes();
  renderTimerReadout();
  renderCamSettings();
  renderLink();
  renderTransition();
}

// What is on each screen, front first, with a button to take it off that screen only.
function renderScreenLists() {
  for (const o of OUTPUTS) {
    const ul = $(`#scr-${o} .scr-list`);
    if (!ul) continue;
    if (!state.outputs[o].enabled) { redraw(ul, [h("li", "scr-row scr-off-note", `${OUTPUT_NAMES[o]} is switched off. Nothing shows there.`)]); continue; }
    const rows = visibleFor(state, o).reverse().map((it) => {
      const name = TEMPLATE_BY_ID[it.template].name;
      const li = h("li", "scr-row");
      const words = summary(it);
      const txt = h("span", "scr-txt", name);
      if (words) txt.append(h("small", null, ` · ${words}`));
      const off = btn("✕", "btn-danger scr-off", () => takeOff(it.id, o), `Take it off ${OUTPUT_NAMES[o]} only`);
      off.setAttribute("aria-label", `Take ${name}${words ? `, ${words},` : ""} off ${OUTPUT_NAMES[o]}`);
      off.dataset.focus = it.id;
      li.append(txt, off);
      return li;
    });
    if (o === "stage" && state.timer.mode !== "idle" && !visibleFor(state, o).some((it) => it.slot === "fullscreen")) rows.push(h("li", "scr-row scr-note", "Speaker timer (clear it in the Speaker timer panel)"));
    redraw(ul, rows.length ? rows : [h("li", "scr-row scr-note", `Nothing on ${OUTPUT_NAMES[o]}`)]);
  }
}
// The OBS scene transition. The list and the one in use come from OBS itself, through link program 1.1.0 or later.
function transitionPicker() {
  const l = h("label", "scr-trans"), s = h("select"), why = h("small", "pe-hint");
  s.id = "obs-trans"; why.id = "obs-trans-why"; s.setAttribute("aria-describedby", why.id);
  s.addEventListener("change", async () => {
    const name = s.value, r = await op({ t: "link", patch: { obsTransition: name } });
    if (r.t !== "ack") { renderTransition(); return; }
    // The menu goes back to what OBS says it uses, so a pick OBS didn't take never looks as if it worked.
    setTimeout(() => {
      const ok = linkStatus.transition === name;
      toast(ok ? `OBS now uses “${name}” between scenes.` : `OBS hasn't changed to “${name}”. Check it in OBS.`, ok ? "ok" : "bad");
      renderTransition();
    }, 2500);
  });
  l.append(h("span", null, "OBS transition"), s, why);
  return l;
}
function renderTransition() {
  const s = $("#obs-trans");
  if (!s) return;
  const st = linkStatus, list = st.connected && st.obs !== "off" ? st.transitions : null;
  const names = list?.length ? list : [];
  const why = !st.connected ? "Needs the link program on the OBS computer." : st.obs === "off" ? "The link program isn't set to use OBS."
    : ["unreachable", "unauthorised", "starting"].includes(st.obs) ? "The link program can't reach OBS." : !list ? "Needs link program 1.1.0 or later. Everything else works." : "";
  s.disabled = !names.length;
  $("#obs-trans-why").textContent = why; $("#obs-trans-why").hidden = !why;
  const key = JSON.stringify(names);
  if (s.dataset.key !== key) { // only when the list changes, or an open menu would close
    s.dataset.key = key;
    s.replaceChildren(...(names.length ? names : ["Not available"]).map((n) => { const x = h("option", null, n); x.value = names.length ? n : ""; return x; }));
  }
  if (names.length) s.value = names.includes(st.transition) ? st.transition : "";
}
// Each screen's own settings: on or off, background, safe margin, reduced motion.
const SAFE_MARGINS = [0, 2, 3, 5, 8, 10];
function screenSettings(o) {
  const set = async (patch) => { const r = await op({ t: "output", output: o, patch }); if (r.t !== "ack") renderScreenSettings(); };
  const box = h("div", "scr-set"); box.id = `set-${o}`; box.hidden = true;
  const tick = (key, text, on) => { const l = h("label", "scr-tick"), i = h("input"); i.type = "checkbox"; i.dataset.set = key; i.addEventListener("change", () => on(i)); l.append(i, h("span", null, text)); return l; };
  box.append(tick("enabled", "Switched on", (i) => {
    if (!i.checked && visibleFor(state, o).length && !confirm(`${OUTPUT_NAMES[o]} is showing something. Switch it off and blank it now?`)) { i.checked = true; return; }
    set({ enabled: i.checked });
  }));
  if (canBeSolid(o)) box.append(tick("solid", "Solid background behind graphics", (i) => set({ mode: i.checked ? "solid" : "overlay" })));
  box.append(tick("reduceMotion", "Reduced motion", (i) => set({ reduceMotion: i.checked })));
  const l = h("label", "scr-tick"), s = h("select"); s.dataset.set = "safeArea";
  for (const n of SAFE_MARGINS) { const x = h("option", null, n ? `${n}%` : "None"); x.value = String(n); s.append(x); }
  s.addEventListener("change", () => set({ safeArea: Number(s.value) }));
  l.append(h("span", null, "Safe margin"), s);
  box.append(l);
  const b = btn("Settings", "btn-ghost btn-small scr-set-btn", () => { box.hidden = !box.hidden; b.setAttribute("aria-expanded", String(!box.hidden)); });
  b.setAttribute("aria-expanded", "false"); b.setAttribute("aria-controls", box.id); b.setAttribute("aria-label", `${OUTPUT_NAMES[o]} settings`);
  return [b, box];
}
function renderScreenSettings() {
  for (const o of OUTPUTS) {
    const cfg = state.outputs[o], card = $(`#scr-${o}`);
    if (!card) continue;
    card.classList.toggle("switched-off", !cfg.enabled);
    for (const i of card.querySelectorAll("[data-set]")) {
      const k = i.dataset.set;
      if (k === "safeArea") {
        if (![...i.options].some((x) => x.value === String(cfg.safeArea))) { const x = h("option", null, `${cfg.safeArea}%`); x.value = String(cfg.safeArea); i.append(x); }
        i.value = String(cfg.safeArea);
      } else i.checked = k === "solid" ? cfg.mode === "solid" : cfg[k];
    }
  }
}
async function takeOff(id, output) {
  const r = await op({ t: "hide", id, output });
  if (r.t !== "ack") return;
  const left = OUTPUTS.filter((o) => o !== output && state.items[id]?.state === "on" && state.items[id].targets[o]);
  toast(`Taken off ${OUTPUT_NAMES[output]}.${left.length ? ` Still on ${left.map((o) => OUTPUT_NAMES[o]).join(" + ")}.` : ""}`, "ok");
}

let lastPresence = null;
function renderPresence(m) {
  lastPresence = m;
  for (const o of OUTPUTS) {
    const n = m.screens?.[o] || 0;
    const el = $(`#scr-${o} .scr-count`);
    if (el) { el.textContent = n ? `${n} connected` : "not connected"; el.classList.toggle("none", !n); }
  }
  $("#d-people").textContent = (m.people || []).map((p) => p.split("@")[0]).join(", ");
}

async function setupScreens() {
  const wrap = $("#d-screens");
  let data;
  try { data = await (await fetch("/control/api/screens", { headers: { Accept: "application/json" } })).json(); } catch { data = null; }
  for (const s of data?.screens || []) s.url = `${location.origin}${s.path}`;
  wrap.replaceChildren();
  for (const o of OUTPUTS) {
    const s = data?.screens?.find((x) => x.output === o);
    const card = h("div", "scr"); card.id = `scr-${o}`;
    const head = h("div", "scr-head");
    head.append(h("b", null, OUTPUT_NAMES[o]), h("span", "scr-count none", "not connected"));
    const box = h("div", `scr-box scr-box-${o}`);
    if (s) {
      const f = h("iframe"); f.src = `${s.url}&preview=1`; f.title = `${OUTPUT_NAMES[o]} preview`; f.tabIndex = -1; f.setAttribute("loading", "lazy");
      box.append(f);
      new ResizeObserver(() => { f.style.transform = `scale(${box.clientWidth / 1920})`; }).observe(box);
    }
    const foot = h("div", "scr-foot");
    const [setBtn, setBox] = screenSettings(o);
    foot.append(setBtn, btn(`Clear ${OUTPUT_NAMES[o]}`, "btn-ghost btn-small", () => op({ t: "clear", output: o })));
    const on = h("ul", "scr-list"); on.setAttribute("aria-label", `On ${OUTPUT_NAMES[o]} now`);
    card.append(head, box, on, ...(o === "obs" ? [transitionPicker()] : []), foot, setBox);
    wrap.append(card);
  }
  renderLinks(data);
  // the cards are new: re-apply the live border and the connection counts
  renderAll();
  if (lastPresence) renderPresence(lastPresence);
}

function renderLinks(data) {
  const ul = $("#d-links");
  ul.replaceChildren();
  if (!data?.screens) { ul.append(h("li", null, "Couldn't load the screen links.")); return; }
  for (const s of data.screens) {
    const li = h("li", "link-row");
    const info = h("div", "link-info");
    info.append(h("b", null, OUTPUT_NAMES[s.output]), h("code", "link-url", s.url.replace(/k=.*/, "k=••••••••")));
    const acts = h("div", "link-acts");
    acts.append(btn("Copy link", "btn-small", async () => {
      try { await navigator.clipboard.writeText(s.url); toast(`${OUTPUT_NAMES[s.output]} link copied. Paste it into ${s.output === "obs" ? "an OBS browser source" : s.output === "freeshow" ? "FreeShow" : "the stage screen's browser"}.`, "ok"); }
      catch { prompt("Copy this link:", s.url); }
    }));
    if (data.canRotate) acts.append(btn("New link", "btn-ghost btn-small", async () => {
      if (!confirm(`Make a new ${OUTPUT_NAMES[s.output]} link? The old link stops working straight away, so you'll need to paste the new one into ${OUTPUT_NAMES[s.output]}.`)) return;
      await fetch(`/control/api/screens/${s.output}/rotate`, { method: "POST" });
      toast("New link made. Copy it into the screen.", "ok");
      setupScreens();
    }));
    li.append(info, acts);
    ul.append(li);
  }
}

// ---------------------------------------------------------------- template library
async function addTemplate(t) {
  const r = await op({ t: "add", template: t.id });
  if (r.t !== "ack" || !r.id) return false;
  openIn(active, r.id);
  toast(`Added ${t.name}. Edit it, pick the screens, then press Show.`, "ok");
  return true;
}
function renderLibrary() {
  const q = $("#d-search").value.trim().toLowerCase();
  const list = $("#d-lib");
  list.replaceChildren();
  for (const [cat, catName] of Object.entries(CATEGORIES)) {
    const ts = TEMPLATES.filter((t) => String(t.cat) === cat && (!q || t.name.toLowerCase().includes(q) || String(t.num).startsWith(q) || catName.toLowerCase().includes(q)));
    if (!ts.length) continue;
    const group = h("li", "lib-group");
    group.append(h("div", "lib-cat", catName));
    const ul = h("ul", "lib-list");
    for (const t of ts) {
      const li = h("li");
      const b = h("button", "lib-item"); b.type = "button";
      b.append(h("span", "lib-num", `#${t.num}`), h("span", "lib-name", t.name));
      b.title = `Add “${t.name}” to the rundown and open it in the ${split ? (active ? "right" : "left") + " " : ""}editor`;
      b.addEventListener("click", () => addTemplate(t));
      li.append(b); ul.append(li);
    }
    group.append(ul);
    list.append(group);
  }
  if (!list.childNodes.length) list.append(h("li", "lib-empty", "No template matches that."));
}

// ---------------------------------------------------------------- rundown
function renderRundown() {
  if (drag) return; // redrawn when the drag ends
  for (const b of document.querySelectorAll("[data-rdtab]")) b.setAttribute("aria-pressed", String(b.dataset.rdtab === rdTab));
  $("#rd-shown-n").textContent = shown.length ? ` ${shown.length}` : "";
  $("#d-rundown").hidden = rdTab !== "rundown";
  $("#d-rd-keys").hidden = rdTab !== "rundown";
  $("#d-shown-box").hidden = rdTab !== "shown";
  if (rdTab === "shown") renderShown();
  const ul = $("#d-rundown");
  const list = items();
  if (!list.length) { ul.replaceChildren(h("li", "rd-empty", "Nothing here yet. Pick a template on the left.")); return; }
  redraw(ul, list.map((it, i) => {
    const t = TEMPLATE_BY_ID[it.template];
    const li = h("li", `rd-item state-${it.state}${panes.some((p, pi) => p.id === it.id && (split || pi === 0)) ? " open" : ""}`);
    li.dataset.id = it.id;
    const grip = h("button", "rd-grip", "⠿"); grip.type = "button";
    grip.title = "Drag to reorder, or press ↑ ↓";
    grip.setAttribute("aria-label", `Move ${t.name}${summary(it) ? `, ${summary(it)}` : ""}. Position ${i + 1} of ${list.length}. Press the up or down arrow key.`);
    grip.dataset.focus = `grip:${it.id}`;
    // Without this the browser selects page text while dragging, then drags that text and cancels the next drag.
    grip.addEventListener("mousedown", (e) => { e.preventDefault(); getSelection()?.removeAllRanges(); grip.focus({ preventScroll: true }); });
    grip.addEventListener("pointerdown", (e) => startDrag(e, it.id));
    grip.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault();
      const from = state.order.indexOf(it.id), to = from + (e.key === "ArrowUp" ? -1 : 1);
      if (to >= 0 && to < state.order.length) reorder(it.id, to);
    });
    const main = h("button", "rd-main"); main.type = "button"; main.dataset.focus = `open:${it.id}`;
    main.title = "Open in the editor";
    main.append(h("span", "rd-num", i < 9 ? String(i + 1) : ""), h("span", "rd-dot"));
    const txt = h("span", "rd-txt");
    if (drafts.has(it.id)) txt.append(h("em", "rd-draft", "Unsaved changes"));
    txt.append(h("b", null, t.name), h("small", null, `${targetText(it.targets)}${summary(it) ? ` · ${summary(it)}` : ""}`));
    main.append(txt);
    main.addEventListener("click", () => openIn(active, it.id));
    const acts = h("span", "rd-acts");
    const act = it.state === "on" ? btn("Hide", "btn-danger btn-small", () => op({ t: "hide", id: it.id })) : btn("Show", "btn-small", () => show(it.id));
    act.dataset.focus = `act:${it.id}`;
    acts.append(act);
    li.append(grip, main, acts);
    return li;
  }));
}

// Moves an item to a place in the rundown: at once here, then on the server.
async function reorder(id, to) {
  const before = state.order;
  const order = before.filter((x) => x !== id);
  order.splice(to, 0, id);
  if (order.every((x, i) => x === before[i])) return;
  state.order = order;
  renderRundown();
  const r = await op({ t: "move", order });
  if (r.t === "ack") toast(`Moved ${TEMPLATE_BY_ID[state.items[id]?.template]?.name || "item"} to ${to + 1} of ${order.length}.`, "ok");
  else if (state.order === order) { state.order = before; renderRundown(); }
}

let drag = null; // { id, before } while a rundown item is being dragged; before = the item it would land above
function startDrag(e, id) {
  if (e.button !== 0 || drag) return;
  const grip = e.currentTarget, ul = $("#d-rundown");
  const rows = [...ul.querySelectorAll(".rd-item")];
  const me = rows.find((r) => r.dataset.id === id);
  const startY = e.clientY;
  let y = startY, moved = false, frame = 0;
  drag = { id, before: undefined };
  grip.setPointerCapture(e.pointerId);
  const place = () => {
    const box = ul.getBoundingClientRect();
    if (y < box.top + 36) ul.scrollTop -= 8; else if (y > box.bottom - 36) ul.scrollTop += 8;
    const next = rows.find((r) => { const b = r.getBoundingClientRect(); return y < b.top + b.height / 2; });
    drag.before = next?.dataset.id ?? null;
    for (const r of rows) r.classList.remove("drop-before", "drop-after");
    if (next) next.classList.add("drop-before"); else rows.at(-1).classList.add("drop-after");
    frame = requestAnimationFrame(place);
  };
  const move = (ev) => {
    y = ev.clientY;
    if (!moved && Math.abs(y - startY) > 4) { moved = true; me.classList.add("lifted"); place(); }
  };
  const end = (drop) => {
    cancelAnimationFrame(frame);
    const { before } = drag;
    drag = null;
    grip.removeEventListener("pointermove", move); grip.removeEventListener("pointerup", up); grip.removeEventListener("pointercancel", cancel);
    removeEventListener("keydown", key, true);
    renderRundown(); // also shows anything that arrived during the drag
    if (!drop || !moved || before === id || !state.items[id]) return;
    const rest = state.order.filter((x) => x !== id);
    const at = before === null ? rest.length : rest.indexOf(before);
    if (at >= 0) reorder(id, at);
  };
  const up = () => end(true), cancel = () => end(false);
  // While dragging, Esc cancels the drag (and must not take a graphic off air); other keys do nothing.
  const key = (ev) => { ev.preventDefault(); ev.stopPropagation(); if (ev.key === "Escape") cancel(); };
  grip.addEventListener("pointermove", move); grip.addEventListener("pointerup", up); grip.addEventListener("pointercancel", cancel);
  addEventListener("keydown", key, true);
}

// ---------------------------------------------------------------- shown before (kept on this device)
const whenFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
function renderShown() {
  const q = $("#d-shown-find").value.trim().toLowerCase();
  const list = shown.filter((x) => !q || `${TEMPLATE_BY_ID[x.template].name} ${Object.values(x.data).join(" ")}`.toLowerCase().includes(q));
  $("#d-shown-clear").hidden = !shown.length;
  redraw($("#d-shown"), list.length ? list.map((x) => {
    const name = TEMPLATE_BY_ID[x.template].name, words = summary(x);
    const li = h("li", "rd-item sh-item");
    const txt = h("div", "rd-txt sh-txt");
    txt.append(h("b", null, name), h("small", null, `${targetText(x.targets)}${words ? ` · ${words}` : ""}`), h("small", null, whenFmt.format(x.at)));
    const acts = h("div", "sh-acts");
    const use = btn("Use again", "btn-ghost btn-small", () => reuse(x, false), "Put it in the rundown and open it in the editor");
    const go = btn("Show now", "btn-small", () => reuse(x, true), `Show it now on ${targetText(x.targets)}`);
    const del = btn("✕", "btn-ghost btn-small", () => { shown = shown.filter((y) => y.key !== x.key); store.set("desk-shown", shown); renderRundown(); }, "Remove from this list");
    del.setAttribute("aria-label", `Remove ${name}${words ? `, ${words},` : ""} from Shown before`);
    use.dataset.focus = `use:${x.key}`; go.dataset.focus = `now:${x.key}`; del.dataset.focus = `del:${x.key}`;
    acts.append(use, go, del);
    li.append(txt, acts);
    return li;
  }) : [h("li", "rd-empty", shown.length ? "Nothing matches that." : "Nothing yet. Graphics appear here once they have been on a screen.")]);
}
async function reuse(x, showNow) {
  const same = items().find((it) => shownKey(it.template, it.data) === x.key);
  let id = same?.id;
  if (!same) {
    const r = await op({ t: "add", template: x.template, data: x.data, targets: x.targets });
    if (r.t !== "ack") return;
    id = r.id;
    if (x.pos || x.parts) await op(shownPlace(x, id));
  } else if (same.state !== "on") {
    const r = await op({ t: "update", id, targets: x.targets });
    if (r.t !== "ack") return;
    await op(shownPlace(x, id));
  }
  if (showNow) {
    // Exactly the words that were shown before, so any unsaved edit to the item stays a draft.
    const r = await op({ t: "take", id });
    if (r.t === "ack") toast(`Showing on ${targetText(same?.state === "on" ? same.targets : x.targets)}.`, "ok");
  } else {
    rdTab = "rundown";
    openIn(active, id);
    toast(same ? "It is still in the rundown. Opened in the editor." : "Back in the rundown. Check it, then press Show.", "ok");
  }
}

// ---------------------------------------------------------------- editor panes
function openIn(i, id) {
  if (!split) i = 0;
  panes[i].id = id; panes[i].rendered = null;
  store.set(`desk-pane${i}`, id);
  setActive(i);
  renderPanes(); renderRundown();
}
function setActive(i) {
  active = split ? i : 0;
  document.querySelectorAll(".pane").forEach((p, j) => p.classList.toggle("active", j === active));
}

function renderPanes() {
  $("#d-editors").classList.toggle("split", split);
  $("#d-split").setAttribute("aria-pressed", String(split));
  $("#d-split").textContent = split ? "Single editor" : "Split editor";
  for (let i = 0; i < 2; i++) {
    const el = $(`#pane-${i}`);
    el.hidden = i === 1 && !split;
    if (!el.hidden) renderPane(i, el);
  }
  setActive(active);
}

function renderPane(i, el) {
  const p = panes[i];
  const it = p.id && state.items[p.id];
  const body = el.querySelector(".pane-body");
  if (p.rendered !== (it?.id ?? null)) { p.place?.close(); p.place = null; }
  if (!it) {
    p.rendered = null;
    body.replaceChildren(h("p", "pane-empty", split
      ? `Editor ${i === 0 ? "A" : "B"}: pick a template on the left, or an item in the rundown, while this side is highlighted.`
      : "Pick a template on the left, or an item in the rundown."));
    return;
  }
  const t = TEMPLATE_BY_ID[it.template];
  if (p.rendered !== it.id) {
    p.rendered = it.id;
    body.replaceChildren(buildForm(i, it, t));
  }
  // live parts (state, targets, page, preview) refresh without touching what is being typed
  const data = drafts.data(it), dirty = drafts.has(it.id);
  for (const el of body.querySelectorAll(".pe-fields [data-key]")) {
    if (el === document.activeElement) continue;
    const v = data[el.dataset.key];
    if (el.type === "checkbox") el.checked = Boolean(v); else if (el.value !== String(v ?? "")) el.value = v ?? "";
  }
  const save = body.querySelector(".pe-save");
  save.disabled = !dirty; save.textContent = dirty ? "Save" : "Saved";
  body.querySelector(".pe-undo").hidden = !dirty;
  body.querySelector(".pe-live input").checked = liveTyping;
  const note = body.querySelector(".pe-note-draft");
  note.classList.toggle("dirty", dirty && !liveTyping);
  note.textContent = liveTyping ? "Changes go on air as you type."
    : dirty ? (it.state === "on" ? "Unsaved changes. The screens still show the old words until you press Save." : "Unsaved changes. Press Save, or Show to save and show.")
    : "Your edits stay here until you press Save or Show.";
  const st = body.querySelector(".pe-state");
  st.textContent = it.state === "on" ? "ON AIR" : it.state === "off" ? "Off" : "Ready";
  st.className = `pe-state st-${it.state}`;
  for (const b of body.querySelectorAll(".send-btn")) {
    const o = b.dataset.out;
    const pressed = o === "all" ? OUTPUTS.every((x) => it.targets[x]) : Boolean(it.targets[o]);
    b.setAttribute("aria-pressed", String(pressed));
  }
  body.querySelector(".send-where").textContent = it.state === "on" ? `Showing on ${targetText(it.targets)}` : `Will show on ${targetText(it.targets)}`;
  const pages = pagesOf(it);
  const pg = body.querySelector(".pe-page");
  pg.textContent = pages.length > 1 ? `Page ${pageIndex(it) + 1} of ${pages.length}` : "";
  body.querySelectorAll(".pe-step").forEach((b) => { b.disabled = pages.length < 2; });
  body.querySelector(".pe-show").textContent = it.state === "on" ? "Show again" : "Show";
  const prev = body.querySelector(".pe-prev");
  if (!p.place) {
    p.place = placePanel({ h, btn, redraw }, { id: it.id, box: prev, state: () => state, op, toast, start: { open: moveOpen },
      send: (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); },
      draw: () => renderPanes(), openItem: (id) => openIn(i, id),
      name: (x) => `${TEMPLATE_BY_ID[x.template].name}${summary(x) ? ` · ${summary(x)}` : ""}`,
      onOpen: (v) => { moveOpen = v; store.set("desk-move-open", v); } });
    body.querySelector(".pe-move").replaceChildren(p.place.el);
  }
  drawPreview(prev, { ...it, data }, p.place);
  p.place.refresh();
  if (it.template === "copyright") renderLicence(body.querySelector(".pe-licence"));
  if (t.kind === "frame") renderObsBox(body.querySelector(".pe-obs"), { ...it, data }, t);
}

// OBS position box: where to put each camera in OBS by hand (top-left alignment, canvas 1920×1080).
function renderObsBox(box, it, t) {
  const geo = frameGeometry(t.frame, it.data);
  const rows = geo.windows.filter((w) => w.source !== "Nothing");
  const key = JSON.stringify([it.pos?.obs, rows.map((w) => [w.x, w.y, w.w, w.h, w.source, w.label])]);
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  const head = h("div", "obs-head");
  head.append(h("b", null, "OBS position"), h("span", null, "Canvas 1920×1080 · Edit Transform › Positional alignment Top Left · Bounding box: Scale to outer bounds, Crop to bounding box"));
  const table = h("table", "obs-table");
  const tr = h("tr"); for (const c of ["Window", "Camera", "X", "Y", "W", "H", ""]) tr.append(h("th", null, c));
  const thead = h("thead"); thead.append(tr); table.append(thead);
  const tb = h("tbody");
  rows.forEach((w0, i) => {
    const w = placed(w0, it.pos?.obs);
    const row = h("tr");
    row.append(h("td", null, w.label || `Window ${i + 1}`), h("td", null, w.source), h("td", "mono", String(w.x)), h("td", "mono", String(w.y)), h("td", "mono", String(w.w)), h("td", "mono", String(w.h)));
    const td = h("td");
    td.append(btn("Copy", "btn-ghost btn-small", async () => {
      const txt = `X ${w.x}  Y ${w.y}  W ${w.w}  H ${w.h}`;
      try { await navigator.clipboard.writeText(txt); toast(`Copied ${w.source}: ${txt}`, "ok"); } catch { prompt("Copy:", txt); }
    }, `Copy the position for ${w.source}`));
    row.append(td);
    tb.append(row);
  });
  table.append(tb);
  box.replaceChildren(head, table);
}

const fitPreview = (box) => { if (box.firstChild) box.firstChild.style.transform = `scale(${box.clientWidth / 1920 || 0.25})`; };
function drawPreview(box, it, place) {
  const pick = place.screen() || OUTPUTS.find((o) => it.targets[o]) || "obs";
  const cfg = state.outputs[pick], outline = place.outline();
  box.className = `pe-prev prev-${pick}`;
  const inner = h("div", "pe-prev-stage");
  const draw = (x) => { const w = wrapGraphic({ ...x, data: filledData(x, state.settings), state: "on" }, { now, output: pick, still: true }); inner.append(w); return w; };
  // While moving, what else is on that screen shows faintly behind, to place this one around it.
  const others = place.isOpen() ? visibleFor(state, pick).filter((x) => x.id !== it.id) : [];
  const drawn = others.map((x) => { const w = draw(x); w.classList.add("ghost"); return [w, x]; });
  const me = draw(it);
  me.classList.add("sel"); me.classList.toggle("whole", outline === "");
  drawn.push([me, place.live(it)]);
  box.replaceChildren(inner);
  fitPreview(box);
  fitAll(inner);
  tickAll(inner, state.timer, now());
  for (const [w, x] of drawn) applyPlace(w, x, pick, cfg); // after tickAll, which builds the timer's parts
  if (outline) me.querySelector(`[data-part="${outline}"]`)?.classList.add("sel-part");
}

// The church's CCLI licence number: typed once, used on every Copyright Bar whose own box is empty.
function renderLicence(box) {
  if (!box.firstChild) {
    const l = h("label", "field"), i = h("input");
    i.type = "text"; i.maxLength = 12; i.inputMode = "numeric"; i.className = "lic-in";
    l.append(h("span", null, "Church CCLI licence number, used when the box above is empty"), i);
    box.append(l, btn("Save licence number", "btn-small lic-save", async () => {
      const r = await op({ t: "settings", patch: { ccliLicence: i.value.trim() } });
      if (r.t === "ack") toast(i.value.trim() ? "Saved for every Copyright Bar." : "Licence number cleared.", "ok");
    }));
  }
  const i = box.querySelector(".lic-in");
  if (i !== document.activeElement) i.value = state.settings.ccliLicence;
}

function buildForm(i, it, t) {
  const frag = h("div", "pe");
  const head = h("div", "pe-head");
  const title = h("div", "pe-title");
  title.append(h("span", "lib-num", `#${t.num}`), h("b", null, t.name));
  head.append(title, h("span", "pe-state"));
  frag.append(head);

  // Send to: OBS / FreeShow / Stage / All
  const send = h("div", "send");
  send.append(h("span", "send-label", "Send to"));
  const seg = h("div", "send-seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Send to screens");
  for (const o of [...OUTPUTS, "all"]) {
    const b = h("button", `send-btn send-${o}`, o === "all" ? "All" : OUTPUT_NAMES[o]); b.type = "button"; b.dataset.out = o;
    b.title = o === "all" ? "Send to OBS, FreeShow and Stage" : `Turn ${OUTPUT_NAMES[o]} on or off for this graphic`;
    b.addEventListener("click", () => {
      const cur = state.items[it.id]?.targets || it.targets;
      let next;
      if (o === "all") next = Object.fromEntries(OUTPUTS.map((x) => [x, !OUTPUTS.every((y) => cur[y])]));
      else next = { ...cur, [o]: !cur[o] };
      op({ t: "update", id: it.id, targets: next });
    });
    seg.append(b);
  }
  send.append(seg, h("span", "send-where"));
  frag.append(send);

  // fields
  const form = h("div", "pe-fields");
  for (const f of t.fields) {
    const id = `f${i}-${f.key}`;
    const wrap = h("label", `field field-${f.type}`); wrap.htmlFor = id;
    let input;
    if (f.type === "textarea") { input = h("textarea"); input.rows = f.key === "lyrics" ? 7 : 3; }
    else if (f.type === "select") { input = h("select"); for (const o of f.options) { const op_ = h("option", null, o); op_.value = o; input.append(op_); } }
    else if (f.type === "toggle") { input = h("input"); input.type = "checkbox"; }
    else { input = h("input"); input.type = f.type === "number" ? "number" : f.type === "datetime" ? "datetime-local" : "text"; if (f.type === "number") { input.min = f.min; input.max = f.max; } }
    input.id = id; input.dataset.key = f.key;
    if (f.max && (f.type === "text" || f.type === "textarea")) input.maxLength = f.max;
    // renderPane fills in the values
    input.addEventListener(f.type === "toggle" || f.type === "select" ? "change" : "input", () => edited(it.id, f, input));
    if (f.type === "toggle") { wrap.append(input, h("span", null, f.label)); }
    else wrap.append(h("span", null, f.label), input);
    if (f.placeholder) input.placeholder = f.placeholder;
    if (f.help) wrap.append(h("small", "pe-hint", f.help));
    form.append(wrap);
  }
  if (!t.fields.length) form.append(h("p", "pe-note", t.kind === "timerCorner" ? "Shows the shared speaker timer. Set it in the Speaker timer panel." : t.note || "No settings."));
  if (t.kind === "stageTimer") form.append(h("p", "pe-note", "The stage screen shows the speaker timer by itself whenever it is set. Use this to add a “Next” line."));
  frag.append(form);

  if (t.id === "copyright") frag.append(h("div", "pe-licence"));

  // preview + actions
  const prevBox = h("div", "pe-prev");
  new ResizeObserver(() => fitPreview(prevBox)).observe(prevBox); // turning a tablet or resizing the window
  frag.append(prevBox, h("div", "pe-move"));
  if (t.kind === "frame") frag.append(h("div", "pe-obs"));
  const live = h("label", "pe-live");
  const lcb = h("input"); lcb.type = "checkbox";
  lcb.addEventListener("change", () => { liveTyping = lcb.checked; store.set("desk-live-typing", liveTyping); renderPanes(); });
  live.append(lcb, h("span", null, "Live typing: update the screens as I type"));
  const bar = h("div", "pe-actions");
  const show = btn("Show", "pe-show btn-show", () => takeItem(i), "Show on the chosen screens (Space)");
  const save = btn("Save", "pe-save", () => saveDraft(it.id), "Save your edits. If it is on air, the screens change now");
  const undo = btn("Undo edits", "btn-ghost btn-small pe-undo", () => { drafts.discard(it.id); renderPanes(); renderRundown(); }, "Go back to the saved words");
  const hide = btn("Hide", "btn-danger", () => op({ t: "hide", id: it.id }), "Take it off every screen (Esc)");
  const prev = btn("◀ Prev", "btn-ghost pe-step", () => step(i, -1), "Previous page (←)");
  const next = btn("Next ▶", "btn-ghost pe-step", () => step(i, 1), "Next page (→)");
  const del = btn("Delete", "btn-ghost btn-small pe-del", () => { if (confirm("Delete this item from the rundown?")) op({ t: "delete", id: it.id }); });
  bar.append(show, save, hide, prev, h("span", "pe-page"), next, del);
  frag.append(bar);
  // Undo sits below, so its coming and going never moves Hide or Next under the operator's finger.
  const noteRow = h("div", "pe-note-row"); noteRow.append(h("p", "pe-hint pe-note-draft"), undo);
  frag.append(noteRow, live);
  return frag;
}

const typing = new Map(); // item id -> timer (live typing)
function edited(id, f, input) {
  const it = state.items[id];
  if (!it) return;
  const had = drafts.has(id);
  drafts.edit(it, f.key, f.type === "toggle" ? input.checked : f.type === "number" ? Number(input.value) : input.value);
  renderPanes();
  if (had !== drafts.has(id)) renderRundown();
  if (!liveTyping) return;
  clearTimeout(typing.get(id));
  typing.set(id, setTimeout(() => { if (liveTyping) saveDraft(id); }, 300));
}

/** Sends the unsaved edits. Returns false if they were refused; they then stay in the editor. */
async function saveDraft(id) {
  clearTimeout(typing.get(id));
  const it = state.items[id];
  if (!it || !drafts.has(id)) return true;
  const data = drafts.toSave(it);
  const r = await op({ t: "update", id, data });
  if (r.t !== "ack") return false;
  drafts.saved(id, data); // the new state arrives right behind this answer and redraws the desk
  return true;
}
/** Show from anywhere on the desk: saves this item's edits first, so what is shown is what the editor says. */
async function show(id) {
  const it = state.items[id];
  if (!it) return;
  if (!OUTPUTS.some((o) => it.targets[o])) { toast("Choose at least one screen under Send to.", "bad"); return; }
  if (!(await saveDraft(id))) return;
  const r = await op({ t: "take", id });
  if (r.t !== "ack") return;
  const off = OUTPUTS.filter((o) => it.targets[o] && !state.outputs[o].enabled);
  if (off.length) toast(`${off.map((o) => OUTPUT_NAMES[o]).join(" and ")} switched off, so it doesn't show there. Turn it on under Settings.`, "bad");
  else toast(`Showing on ${targetText(it.targets)}.`, "ok");
}
const takeItem = (i) => show(panes[i].id);
// Turning the page never sends unsaved edits.
function step(i, dir) { const id = panes[i].id; if (id) op({ t: "step", id, dir }); }

// ---------------------------------------------------------------- speaker timer
function renderTimerReadout() {
  const v = timerView(state.timer, now());
  const el = $("#tm-read");
  el.textContent = v.phase === "idle" ? "--:--" : fmtDur(v.remainingMs);
  el.className = `tm-read phase-${v.phase}${v.paused ? " paused" : ""}`;
  $("#tm-state").textContent = v.phase === "idle" ? "Not set" : `${v.paused ? "Paused" : "Running"}${state.timer.label ? ` · ${state.timer.label}` : ""}${state.timer.finishBy ? ` · finish by ${state.timer.finishBy}` : ""}`;
  $("#d-clock").textContent = ukClock(now());
}
function setupTimer() {
  $("#tm-set").addEventListener("click", () => {
    const fin = $("#tm-finish").value;
    op({ t: "timer", action: "set", minutes: Number($("#tm-min").value) || 0, finishBy: fin || undefined, label: $("#tm-label").value, graceMinutes: Number($("#tm-grace").value) || 0, start: true });
  });
  $("#tm-start").addEventListener("click", () => op({ t: "timer", action: "start" }));
  $("#tm-pause").addEventListener("click", () => op({ t: "timer", action: "pause" }));
  $("#tm-minus").addEventListener("click", () => op({ t: "timer", action: "add", ms: -60000 }));
  $("#tm-plus").addEventListener("click", () => op({ t: "timer", action: "add", ms: 60000 }));
  $("#tm-reset").addEventListener("click", () => op({ t: "timer", action: "reset" }));
}

// ---------------------------------------------------------------- camera frames in OBS (automatic placement settings)
const NAME_LABELS = { cam1: "Camera 1", cam2: "Camera 2", cam3: "Camera 3", cam4: "Camera 4", camSlides: "Slides", camGuest: "Guest" };
let camRendered = "";
function renderCamSettings() {
  const box = $("#d-cam");
  if (!box) return;
  const link = state.link || LINK_DEFAULTS;
  const key = JSON.stringify(link);
  if (camRendered === key || box.contains(document.activeElement)) return;
  camRendered = key;
  const auto = h("label", "field field-toggle cam-auto");
  const cb = h("input"); cb.type = "checkbox"; cb.id = "cam-auto"; cb.checked = link.camAuto;
  auto.append(cb, h("span", null, "Place cameras in OBS automatically when a frame is shown"));
  const fit = h("label", "field"); fit.append(h("span", null, "How cameras fill a window"));
  const sel = h("select"); sel.id = "cam-fit";
  for (const [v, l] of [["fill", "Fill the window (crop the edges)"], ["fit", "Fit inside the window (no crop)"]]) { const o = h("option", null, l); o.value = v; sel.append(o); }
  sel.value = link.camFit; fit.append(sel);
  const names = h("div", "cam-names");
  for (const [k, label] of Object.entries(NAME_LABELS)) {
    const f = h("label", "field"); f.append(h("span", null, `OBS source for ${label}`));
    const inp = h("input"); inp.type = "text"; inp.maxLength = 60; inp.value = link.names[k]; inp.dataset.k = k;
    f.append(inp); names.append(f);
  }
  const save = btn("Save camera settings", "btn-small", () => {
    const n = {}; names.querySelectorAll("input").forEach((i) => { n[i.dataset.k] = i.value; });
    op({ t: "link", patch: { camAuto: cb.checked, camFit: sel.value, names: n } }).then((r) => { if (r.t === "ack") toast("Camera settings saved.", "ok"); });
  });
  box.replaceChildren(auto, fit, names, save);
}

// ---------------------------------------------------------------- FreeShow link panel
let linkStatus = { connected: false };
const STATUS_TEXT = {
  freeshow: { ok: "FreeShow connected", unreachable: "FreeShow not reachable", unauthorised: "FreeShow password wrong", "not-understood": "FreeShow answer not understood", starting: "FreeShow: starting" },
  obs: { ok: "OBS connected", off: "OBS not used", unreachable: "OBS not reachable", unauthorised: "OBS password wrong", "source-missing": "OBS source missing", starting: "OBS: starting" },
};
let linkRendered = "";
function renderLink() {
  const box = $("#d-link");
  if (!box) return;
  const l = state.link;
  const it = state.items[LINK_ITEM];
  const key = JSON.stringify([linkStatus, l.follow, l.ndiOn, l.ndiSource, it?.state, it?.data?.ref, it?.data?.text]);
  if (key === linkRendered || box.contains(document.activeElement)) return;
  linkRendered = key;
  const pills = h("div", "link-pills");
  const pill = (txt, ok) => h("span", `pill ${ok ? "conn-ok" : "conn-lost"}`, txt);
  pills.append(pill(linkStatus.connected ? `Link connected${linkStatus.version ? ` · v${linkStatus.version}` : ""}` : "Link program not connected", linkStatus.connected));
  if (linkStatus.connected) {
    pills.append(pill(STATUS_TEXT.freeshow[linkStatus.freeshow] || "FreeShow: unknown", linkStatus.freeshow === "ok"));
    pills.append(pill(STATUS_TEXT.obs[linkStatus.obs] || "OBS: unknown", ["ok", "off"].includes(linkStatus.obs)));
  }
  const detail = linkStatus.obsDetail ? h("p", "pe-hint", linkStatus.obsDetail) : null;
  const verse = h("div", "link-verse");
  if (it && (it.data.text || it.data.ref)) {
    verse.append(h("b", null, it.data.ref || "Scripture"), h("span", null, it.data.text.slice(0, 160) + (it.data.text.length > 160 ? "…" : "")));
    const acts = h("div", "link-acts");
    acts.append(it.state === "on" ? btn("Hide", "btn-danger btn-small", () => op({ t: "hide", id: LINK_ITEM })) : btn("Show", "btn-small", () => show(LINK_ITEM)),
      btn("Open in editor", "btn-ghost btn-small", () => openIn(active, LINK_ITEM)));
    verse.append(acts);
  } else verse.append(h("span", "pe-hint", "No Scripture from FreeShow yet. Show a verse in FreeShow's Bible drawer."));
  const follow = h("label", "field field-toggle cam-auto");
  const fcb = h("input"); fcb.type = "checkbox"; fcb.checked = l.follow;
  fcb.addEventListener("change", () => op({ t: "link", patch: { follow: fcb.checked } }));
  follow.append(fcb, h("span", null, "Follow FreeShow: show and hide Scripture on the stream automatically"));
  const ndi = h("div", "link-ndi");
  const nf = h("label", "field"); nf.append(h("span", null, "NDI source name in OBS (FreeShow's output)"));
  const ni = h("input"); ni.type = "text"; ni.maxLength = 80; ni.value = l.ndiSource; ni.placeholder = "e.g. FreeShow NDI";
  nf.append(ni);
  const nb = h("div", "link-acts");
  nb.append(btn("NDI on", `btn-small ${l.ndiOn ? "" : "btn-ghost"}`, () => op({ t: "link", patch: { ndiSource: ni.value, ndiOn: true } })),
    btn("NDI off", `btn-small ${l.ndiOn ? "btn-ghost" : ""}`, () => op({ t: "link", patch: { ndiSource: ni.value, ndiOn: false } })));
  ndi.append(nf, nb);
  box.replaceChildren(...[pills, detail, verse, follow, ndi].filter(Boolean));
}

async function setupLinkToken() {
  const box = $("#d-token");
  if (!box) return;
  let info;
  try { info = await (await fetch("/control/api/link-token", { headers: { Accept: "application/json" } })).json(); } catch { info = null; }
  const me = await (await fetch("/control/api/me")).json().catch(() => ({}));
  box.replaceChildren();
  box.append(h("p", "pe-hint", info?.exists ? `A link token is active (made by ${info.by || "an admin"}${info.createdAt ? `, ${new Date(info.createdAt).toLocaleDateString("en-GB")}` : ""}).` : "No link token yet."));
  if (me.role !== "admin") { box.append(h("p", "pe-hint", "Only admins can make or revoke the link token.")); return; }
  const out = h("div", "token-out");
  const make = btn(info?.exists ? "Make a new link token" : "Make a link token", "btn-small", async () => {
    if (info?.exists && !confirm("Make a new link token? The old one stops working at once, so the link program needs the new one (run it with --setup).")) return;
    const r = await (await fetch("/control/api/link-token", { method: "POST", headers: { Accept: "application/json" } })).json();
    if (!r.token) { toast(r.error || "Couldn't make a token.", "bad"); return; }
    const code = h("code", "token-code", r.token);
    const copy = btn("Copy", "btn-ghost btn-small", async () => { try { await navigator.clipboard.writeText(r.token); toast("Link token copied.", "ok"); } catch { prompt("Copy:", r.token); } });
    out.replaceChildren(h("p", "pe-hint", "Shown once. Paste it into the link program when it asks for the link token."), code, copy);
    setupLinkToken.keep = out;
  });
  const revoke = info?.exists ? btn("Revoke", "btn-danger btn-small", async () => {
    if (!confirm("Revoke the link token? The link program disconnects at once.")) return;
    await fetch("/control/api/link-token", { method: "DELETE" });
    toast("Link token revoked.", "ok"); setupLinkToken();
  }) : null;
  const acts = h("div", "link-acts"); acts.append(...[make, revoke].filter(Boolean));
  box.append(acts, out);
}

// ---------------------------------------------------------------- saved copies of the rundown (admins)
const COPY_NAMES = { undo: "Before the last restore", media: "Before stings and video were added", first: "Before the 2026 update" };
async function setupBackups() {
  const ul = $("#d-copies");
  let data;
  try { data = await (await fetch("/control/api/backups", { headers: { Accept: "application/json" } })).json(); } catch { data = null; }
  $("#d-copies-card").hidden = !data?.canRestore;
  if (!data?.canRestore) return;
  redraw(ul, data.backups.length ? data.backups.map((b) => {
    const li = h("li", "link-row"), info = h("div", "link-info"), name = COPY_NAMES[b.name] || b.name;
    info.append(h("b", null, name), h("span", "pe-hint", `${b.count} item${b.count === 1 ? "" : "s"}${b.at ? ` · saved ${whenFmt.format(b.at)}` : ""}`));
    const go = btn("Restore", "btn-ghost btn-small", async () => {
      if (!confirm(`Replace the whole rundown (${state.order.length} items) with this copy (${b.count} items)?\n\nNothing goes on air. The rundown you have now is kept as “${COPY_NAMES.undo}”.`)) return;
      let r;
      try { r = await (await fetch(`/control/api/backups/${b.name}/restore`, { method: "POST" })).json(); } catch { r = { error: "Couldn't reach the server." }; }
      toast(r.ok ? `Restored ${r.count} items.` : r.error || "Couldn't restore it.", r.ok ? "ok" : "bad");
      setupBackups();
    });
    go.setAttribute("aria-label", `Restore the copy: ${name}`); go.dataset.focus = b.name;
    li.append(info, go);
    return li;
  }) : [h("li", "pe-hint", "No saved copies yet.")]);
}

// ---------------------------------------------------------------- activity
function renderLog(entries) {
  const ol = $("#d-log");
  if (!ol) return;
  const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });
  ol.replaceChildren(...entries.slice(0, 12).map((e) => { const li = h("li"); li.append(h("time", "mono", fmt.format(e.at)), h("span", null, `${(e.who || "").split("@")[0]} ${e.text}`)); return li; }));
}

// ---------------------------------------------------------------- search and guide
/** Goes to a part of the page, with the keyboard focus, so Tab carries on from there. */
function goTo(el) {
  el.tabIndex = -1;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "start", behavior: "instant" });
}
const editor = () => goTo($(`#pane-${active}`));
const guide = setupGuide(h);
const clearAll = () => { if (confirm("Take everything off every screen?")) op({ t: "clear", output: "all" }); };
const toggleSplit = () => { split = !split; store.set("desk-split", split); if (!split) active = 0; renderPanes(); renderRundown(); };
// Opening an item or adding a template never puts it on air. Anything that clears a screen asks first.
const palette = setupPalette(h, () => {
  const act = (label, hint, keywords, run) => ({ kind: "Action", label, hint, keywords, run });
  const place = (label, sel, keywords, before) => ({ kind: "Go to", label, hint: "", keywords, run: () => { before?.(); goTo($(sel).closest(".app-card")); } });
  const timer = (label, keywords, o) => act(label, "Speaker timer", keywords, () => op({ t: "timer", ...o }));
  const tab = (t) => () => { rdTab = t; renderRundown(); };
  return [
    ...items().map((it) => ({ kind: it.state === "on" ? "On air" : "Rundown", label: `${TEMPLATE_BY_ID[it.template].name}${summary(it) ? ` · ${summary(it)}` : ""}`,
      hint: targetText(it.targets), keywords: `#${TEMPLATE_BY_ID[it.template].num} rundown item`, run: () => { if (state.items[it.id]) { openIn(active, it.id); editor(); } } })),
    act("Clear all screens", "Asks first", "take off hide everything emergency", clearAll),
    ...OUTPUTS.map((o) => act(`Clear ${OUTPUT_NAMES[o]}`, "Asks first", "take off hide", () => { if (confirm(`Take everything off ${OUTPUT_NAMES[o]}?`)) op({ t: "clear", output: o }); })),
    act("Open the guide", "Help", "help how manual", () => guide.open()),
    act(split ? "Single editor" : "Split editor", "", "two side by side", toggleSplit),
    timer("Start the timer", "resume", { action: "start" }), timer("Pause the timer", "stop", { action: "pause" }),
    timer("Add 1 minute", "timer more", { action: "add", ms: 60000 }), timer("Take off 1 minute", "timer less", { action: "add", ms: -60000 }),
    place("Rundown", "#d-rundown", "list order", tab("rundown")), place("Shown before", "#d-rundown", "history again", tab("shown")),
    place("Speaker timer", "#tm-read", "minutes sermon"), place("Screen links", "#d-links", "obs freeshow stage copy"),
    place("Scripture from FreeShow", "#d-link", "link program ndi token"), place("Camera placement", "#d-cam", "obs names frames"),
    ...($("#d-copies-card").hidden ? [] : [place("Saved copies", "#d-copies", "restore backup")]),
    place("Who can sign in", "#members", "team people operator admin"),
    ...TEMPLATES.map((t) => ({ kind: "Template", label: t.name, hint: `#${t.num} · add to the rundown`, keywords: `${CATEGORIES[t.cat]} new`, run: async () => { if (await addTemplate(t)) editor(); } })),
  ];
});

// ---------------------------------------------------------------- keyboard
document.addEventListener("keydown", (e) => {
  const dialog = document.querySelector("dialog[open]");
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") { e.preventDefault(); if (!dialog && !e.repeat) palette.open(); return; }
  if (dialog) return; // Space or Esc there must never show or hide a graphic
  const tag = (e.target.tagName || "").toLowerCase();
  if (["input", "textarea", "select"].includes(tag) || e.metaKey || e.ctrlKey || e.altKey) return;
  const it = state.items[panes[active].id];
  if (e.key === " " && it) { e.preventDefault(); takeItem(active); }
  else if (e.key === "Escape" && it) op({ t: "hide", id: it.id });
  else if (e.key === "ArrowRight" && it) { e.preventDefault(); step(active, 1); }
  else if (e.key === "ArrowLeft" && it) { e.preventDefault(); step(active, -1); }
  else if (/^[1-9]$/.test(e.key)) { const x = items()[Number(e.key) - 1]; if (x) openIn(active, x.id); }
  else if (e.key === "?") { e.preventDefault(); guide.open(); }
  else if (e.key === "/") { e.preventDefault(); $("#d-search").focus(); }
});

// ---------------------------------------------------------------- start
$("#d-search").addEventListener("input", renderLibrary);
$("#d-shown-find").addEventListener("input", renderShown);
$("#d-shown-clear").addEventListener("click", () => { if (confirm("Clear the whole Shown before list on this device?")) { shown = []; store.set("desk-shown", shown); renderRundown(); } });
for (const b of document.querySelectorAll("[data-rdtab]")) b.addEventListener("click", () => { rdTab = b.dataset.rdtab; renderRundown(); });
$("#d-split").addEventListener("click", toggleSplit);
$("#d-find").addEventListener("click", () => palette.open());
$("#d-guide").addEventListener("click", () => guide.open());
document.querySelectorAll(".pane").forEach((p, j) => p.addEventListener("pointerdown", () => { if (split && active !== j) { setActive(j); } }));
$("#d-clear-all").addEventListener("click", clearAll);
setupTimer();
renderLibrary();
renderPanes();
setupScreens();
setupLinkToken();
setupBackups();
connect();
setInterval(() => { renderTimerReadout(); document.querySelectorAll(".pe-prev").forEach((b) => tickAll(b, state.timer, now())); }, 250);
