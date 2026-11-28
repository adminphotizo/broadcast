// The graphics desk on /control: screens, template library, split editor with Send-to switches, rundown, speaker timer.
import { LINK_ITEM, TEMPLATES, TEMPLATE_BY_ID, CATEGORIES, OUTPUTS, OUTPUT_NAMES, pagesOf, pageIndex, timerView, fmtDur, ukClock, normaliseState, emptyState } from "./core.js";
import { renderGraphic, fitAll, tickAll, visibleFor } from "./render.js";
import { frameGeometry, placed, LINK_DEFAULTS } from "./frames.js";

const $ = (s, r = document) => r.querySelector(s);
const h = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const btn = (label, cls, onClick, title) => { const b = h("button", `btn ${cls || ""}`, label); b.type = "button"; if (title) b.title = title; b.addEventListener("click", onClick); return b; };
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private */ } } };

let state = emptyState();
let offset = 0;
const now = () => Date.now() + offset;
let ws = null, ref = 0, tries = 0;
const waiting = new Map();
const panes = [{ id: null, rendered: null, dirty: false, data: null, timer: 0 }, { id: null, rendered: null, dirty: false, data: null, timer: 0 }];
let active = 0;
let split = store.get("desk-split", false);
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
    if (m.t === "snapshot") { offset = m.now - Date.now(); state = normaliseState(m.state); if (m.linkstatus) linkStatus = m.linkstatus; renderAll(); if (m.log) renderLog(m.log); }
    else if (m.t === "linkstatus") { linkStatus = m; renderLink(); }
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
  return d.name || d.title || d.heading || d.label || d.text || d.song || "";
};
const targetText = (tg) => OUTPUTS.filter((o) => tg[o]).map((o) => OUTPUT_NAMES[o]).join(" + ") || "No screen";

// ---------------------------------------------------------------- top bar & screens
function renderAll() {
  const onAir = items().some((i) => i.state === "on");
  const air = $("#d-onair");
  air.textContent = onAir ? "On air" : "Nothing on air";
  air.className = `pill ${onAir ? "pill-live" : ""}`;
  for (const o of OUTPUTS) $(`#scr-${o}`)?.classList.toggle("on-air", visibleFor(state, o).length > 0 || (o === "stage" && state.timer.mode !== "idle"));
  renderRundown();
  renderPanes();
  renderTimerReadout();
  renderCamSettings();
  renderLink();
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
    foot.append(btn(`Clear ${OUTPUT_NAMES[o]}`, "btn-ghost btn-small", () => op({ t: "clear", output: o })));
    card.append(head, box, foot);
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
      b.addEventListener("click", async () => {
        const r = await op({ t: "add", template: t.id });
        if (r.t === "ack" && r.id) { openIn(active, r.id); toast(`Added ${t.name}. Edit it, pick the screens, then press Show.`, "ok"); }
      });
      li.append(b); ul.append(li);
    }
    group.append(ul);
    list.append(group);
  }
  if (!list.childNodes.length) list.append(h("li", "lib-empty", "No template matches that."));
}

// ---------------------------------------------------------------- rundown
function renderRundown() {
  const ul = $("#d-rundown");
  ul.replaceChildren();
  const list = items();
  if (!list.length) { ul.append(h("li", "rd-empty", "Nothing here yet. Pick a template on the left.")); return; }
  list.forEach((it, i) => {
    const t = TEMPLATE_BY_ID[it.template];
    const li = h("li", `rd-item state-${it.state}${panes.some((p, pi) => p.id === it.id && (split || pi === 0)) ? " open" : ""}`);
    const main = h("button", "rd-main"); main.type = "button";
    main.title = "Open in the editor";
    main.append(h("span", "rd-num", i < 9 ? String(i + 1) : ""), h("span", "rd-dot"));
    const txt = h("span", "rd-txt");
    txt.append(h("b", null, t.name), h("small", null, `${targetText(it.targets)}${summary(it) ? ` · ${summary(it)}` : ""}`));
    main.append(txt);
    main.addEventListener("click", () => openIn(active, it.id));
    const acts = h("span", "rd-acts");
    if (it.state === "on") acts.append(btn("Hide", "btn-danger btn-small", () => op({ t: "hide", id: it.id })));
    else acts.append(btn("Show", "btn-small", () => op({ t: "take", id: it.id })));
    li.append(main, acts);
    ul.append(li);
  });
}

// ---------------------------------------------------------------- editor panes
function openIn(i, id) {
  if (!split) i = 0;
  panes[i].id = id; panes[i].rendered = null; panes[i].dirty = false;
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

function paneItem(i) {
  const p = panes[i];
  const it = p.id && state.items[p.id];
  if (!it) return null;
  return p.dirty && p.data ? { ...it, data: p.data } : it;
}

function renderPane(i, el) {
  const p = panes[i];
  const it = paneItem(i);
  const body = el.querySelector(".pane-body");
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
  drawPreview(body.querySelector(".pe-prev"), it);
  if (t.kind === "frame") renderObsBox(body.querySelector(".pe-obs"), it, t);
}

// OBS position box: where to put each camera in OBS by hand (top-left alignment, canvas 1920×1080).
function renderObsBox(box, it, t) {
  const geo = frameGeometry(t.frame, it.data);
  const rows = geo.windows.filter((w) => w.source !== "Nothing");
  const key = JSON.stringify(rows.map((w) => [w.x, w.y, w.w, w.h, w.source, w.label]));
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

function drawPreview(box, it) {
  const pick = OUTPUTS.find((o) => it.targets[o]) || "obs";
  box.className = `pe-prev prev-${pick}`;
  const inner = h("div", "pe-prev-stage");
  inner.append(renderGraphic({ ...it, state: "on" }, { now, output: pick }));
  box.replaceChildren(inner);
  const s = box.clientWidth / 1920 || 0.25;
  inner.style.transform = `scale(${s})`;
  fitAll(inner);
  tickAll(inner, state.timer, now());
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
    const v = it.data[f.key];
    if (f.type === "toggle") input.checked = Boolean(v); else input.value = v ?? "";
    input.addEventListener(f.type === "toggle" || f.type === "select" ? "change" : "input", () => edited(i, form));
    if (f.type === "toggle") { wrap.append(input, h("span", null, f.label)); }
    else wrap.append(h("span", null, f.label), input);
    form.append(wrap);
  }
  if (!t.fields.length) form.append(h("p", "pe-note", t.kind === "timerCorner" ? "Shows the shared speaker timer. Set it in the Speaker timer panel." : "No settings."));
  if (t.kind === "stageTimer") form.append(h("p", "pe-note", "The stage screen shows the speaker timer by itself whenever it is set. Use this to add a “Next” line."));
  frag.append(form);

  // preview + actions
  frag.append(h("div", "pe-prev"));
  if (t.kind === "frame") frag.append(h("div", "pe-obs"));
  const bar = h("div", "pe-actions");
  const show = btn("Show", "pe-show btn-show", () => takeItem(i), "Show on the chosen screens (Space)");
  const hide = btn("Hide", "btn-danger", () => op({ t: "hide", id: it.id }), "Take it off (Esc)");
  const prev = btn("◀ Prev", "btn-ghost pe-step", () => step(i, -1), "Previous page (←)");
  const next = btn("Next ▶", "btn-ghost pe-step", () => step(i, 1), "Next page (→)");
  const del = btn("Delete", "btn-ghost btn-small pe-del", () => { if (confirm("Delete this item from the rundown?")) op({ t: "delete", id: it.id }); });
  bar.append(show, hide, prev, h("span", "pe-page"), next, del);
  frag.append(bar);
  frag.append(h("p", "pe-hint", "Changes go on air as you type."));
  return frag;
}

function edited(i, form) {
  const p = panes[i];
  const it = state.items[p.id];
  if (!it) return;
  const data = { ...it.data };
  for (const el of form.querySelectorAll("[data-key]")) {
    const f = TEMPLATE_BY_ID[it.template].fields.find((x) => x.key === el.dataset.key);
    data[f.key] = f.type === "toggle" ? el.checked : f.type === "number" ? Number(el.value) : el.value;
  }
  p.dirty = true; p.data = data;
  drawPreview($(`#pane-${i} .pe-prev`), { ...it, data });
  clearTimeout(p.timer);
  p.timer = setTimeout(async () => { await op({ t: "update", id: it.id, data }); p.dirty = false; }, 300);
}

async function flush(i) {
  const p = panes[i];
  if (p.dirty) { clearTimeout(p.timer); await op({ t: "update", id: p.id, data: p.data }); p.dirty = false; }
}
async function takeItem(i) {
  const it = state.items[panes[i].id];
  if (!it) return;
  if (!OUTPUTS.some((o) => it.targets[o])) { toast("Choose at least one screen under Send to.", "bad"); return; }
  await flush(i);
  const r = await op({ t: "take", id: it.id });
  if (r.t === "ack") toast(`Showing on ${targetText(it.targets)}.`, "ok");
}
async function step(i, dir) { await flush(i); const id = panes[i].id; if (id) op({ t: "step", id, dir }); }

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
    acts.append(it.state === "on" ? btn("Hide", "btn-danger btn-small", () => op({ t: "hide", id: LINK_ITEM })) : btn("Show", "btn-small", () => op({ t: "take", id: LINK_ITEM })),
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

// ---------------------------------------------------------------- activity
function renderLog(entries) {
  const ol = $("#d-log");
  if (!ol) return;
  const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });
  ol.replaceChildren(...entries.slice(0, 12).map((e) => { const li = h("li"); li.append(h("time", "mono", fmt.format(e.at)), h("span", null, `${(e.who || "").split("@")[0]} ${e.text}`)); return li; }));
}

// ---------------------------------------------------------------- keyboard
document.addEventListener("keydown", (e) => {
  const tag = (e.target.tagName || "").toLowerCase();
  if (["input", "textarea", "select"].includes(tag) || e.metaKey || e.ctrlKey || e.altKey) return;
  const it = state.items[panes[active].id];
  if (e.key === " " && it) { e.preventDefault(); takeItem(active); }
  else if (e.key === "Escape" && it) op({ t: "hide", id: it.id });
  else if (e.key === "ArrowRight" && it) { e.preventDefault(); step(active, 1); }
  else if (e.key === "ArrowLeft" && it) { e.preventDefault(); step(active, -1); }
  else if (/^[1-9]$/.test(e.key)) { const x = items()[Number(e.key) - 1]; if (x) openIn(active, x.id); }
  else if (e.key === "/") { e.preventDefault(); $("#d-search").focus(); }
});

// ---------------------------------------------------------------- start
$("#d-search").addEventListener("input", renderLibrary);
$("#d-split").addEventListener("click", () => { split = !split; store.set("desk-split", split); if (!split) active = 0; renderPanes(); renderRundown(); });
document.querySelectorAll(".pane").forEach((p, j) => p.addEventListener("pointerdown", () => { if (split && active !== j) { setActive(j); } }));
$("#d-clear-all").addEventListener("click", () => { if (confirm("Take everything off every screen?")) op({ t: "clear", output: "all" }); });
setupTimer();
renderLibrary();
renderPanes();
setupScreens();
setupLinkToken();
connect();
setInterval(() => { renderTimerReadout(); document.querySelectorAll(".pe-prev").forEach((b) => tickAll(b, state.timer, now())); }, 250);
