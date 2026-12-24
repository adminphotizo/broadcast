// The "Move and resize" panel in an editor. While it is open, the editor's preview shows one screen and can be dragged.
// During a drag the desk sends "drag" messages (shown, never saved); letting go sends one "place" (saved).
import { OUTPUTS, OUTPUT_NAMES, POS_LIMITS, TEMPLATE_BY_ID, cleanPos, withPos } from "./core.js";
import { applyPlace, safeScale, visibleFor } from "./render.js";
import { partsOf } from "./parts.js";

const ORIGIN = { x: 0, y: 0, s: 1 };
const DRAG_EVERY_MS = 60;   // at most one drag message in this time
const DRAG_REPEAT_MS = 700; // held still: repeat, so screens don't let go (display.js DRAG_QUIET_MS)
const NUDGE_SAVE_MS = 450;  // several nudges in a row are saved as one move

/**
 * ctx = { id, box (the preview), state(), op(o), send(msg), draw(), toast(), openItem(id), name(item), start: { open, screen }, onOpen(open) }
 * Returns { el, refresh(), screen(), live(item), remote(msg), close() }.
 */
export function placePanel({ h, btn, redraw }, ctx) {
  const item = () => ctx.state().items[ctx.id];
  const t = TEMPLATE_BY_ID[item().template];
  const parts = partsOf(t);
  let open = ctx.start.open, part = "";
  let screen = OUTPUTS.find((o) => item().targets[o]) || "obs";
  let live = null;    // { id, output, part, pos } not saved yet
  let held = false, nudgeTimer = 0;
  const box = ctx.box;

  const saved = (o = screen, k = part) => (k ? item()?.parts?.[o]?.[k] : item()?.pos?.[o]) || ORIGIN;
  const current = () => live?.pos || saved();
  const label = () => (part ? parts.find((p) => p.key === part).label.toLowerCase() : "graphic");

  // ---- telling the screens while it moves
  let last = 0, timer = 0;
  const sendNow = () => { clearTimeout(timer); timer = 0; if (!live) return; last = Date.now(); ctx.send({ t: "drag", id: ctx.id, output: live.output, ...(live.part ? { part: live.part } : {}), ...live.pos }); };
  const sendSoon = () => { if (!timer) timer = setTimeout(sendNow, Math.max(0, last + DRAG_EVERY_MS - Date.now())); };
  const repeat = () => { if (held && live) { sendSoon(); setTimeout(repeat, DRAG_REPEAT_MS); } };

  const show = () => { // moves the preview without redrawing it
    const it = item(), wrap = box.querySelector(".place.sel");
    if (it && wrap) applyPlace(wrap, api.live(it), screen, ctx.state().outputs[screen]);
    readout();
  };
  const moveTo = (p) => { live = { output: screen, part, pos: cleanPos(p) || ORIGIN }; show(); sendSoon(); };
  const cancel = () => {
    clearTimeout(nudgeTimer); nudgeTimer = 0; held = false;
    if (!live) return;
    live.pos = saved(live.output, live.part); sendNow(); live = null; show();
  };
  const placeOp = (o, k, p) => ({ t: "place", id: ctx.id, ...(k ? { parts: { [o]: { [k]: p } } } : { pos: { [o]: p } }) });
  const save = async () => {
    clearTimeout(nudgeTimer); nudgeTimer = 0; held = false;
    const mine = live;
    if (!mine || !item()) { live = null; return; }
    const was = saved(mine.output, mine.part);
    sendNow();
    if (was.x === mine.pos.x && was.y === mine.pos.y && was.s === mine.pos.s) { live = null; return; }
    const r = await ctx.op(placeOp(mine.output, mine.part, mine.pos));
    if (live !== mine) return; // moved again meanwhile
    live = null;
    if (r.t !== "ack") show(); // saved: the new state arrives right behind the answer and redraws
  };
  const nudge = (dx, dy) => {
    const p = current();
    moveTo({ ...p, x: p.x + dx, y: p.y + dy });
    clearTimeout(nudgeTimer); nudgeTimer = setTimeout(save, NUDGE_SAVE_MS);
  };
  /** Before changing screen or part: finish a nudge that is waiting to be saved. */
  const settle = () => { if (nudgeTimer) save(); };

  // ---- dragging the preview
  const down = (e) => {
    if (!open || e.button !== 0 || held) return;
    e.preventDefault(); box.focus({ preventScroll: true }); settle();
    const from = { ...current() }, x0 = e.clientX, y0 = e.clientY;
    // Stage pixels per screen pixel. A part moves in the graphic's own pixels, so undo the graphic's own size.
    const it = item();
    const k = 1920 / box.clientWidth / (part ? (it.pos?.[screen]?.s ?? 1) * safeScale(it, ctx.state().outputs[screen]) : 1);
    box.setPointerCapture(e.pointerId);
    held = true;
    const move = (ev) => { if (!live && Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 3) return; const first = !live; moveTo({ x: from.x + (ev.clientX - x0) * k, y: from.y + (ev.clientY - y0) * k, s: from.s }); if (first) setTimeout(repeat, DRAG_REPEAT_MS); };
    const stop = () => { for (const [n, f] of evs) box.removeEventListener(n, f); removeEventListener("keydown", key, true); };
    const up = () => { stop(); save(); };
    const off = () => { stop(); cancel(); };
    // While dragging, Esc puts it back (and must not take a graphic off air); other keys do nothing.
    const key = (ev) => { ev.preventDefault(); ev.stopPropagation(); if (ev.key === "Escape") off(); };
    const evs = [["pointermove", move], ["pointerup", up], ["pointercancel", off]];
    for (const [n, f] of evs) box.addEventListener(n, f);
    addEventListener("keydown", key, true);
  };
  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const padKey = (e) => {
    if (!open || !ARROWS[e.key] || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); e.stopPropagation(); // here the arrows move the graphic, not the page
    const n = e.shiftKey ? 50 : 10;
    nudge(ARROWS[e.key][0] * n, ARROWS[e.key][1] * n);
  };
  box.addEventListener("pointerdown", down);
  box.addEventListener("keydown", padKey);

  // ---- the panel
  const el = h("section", "mv"); el.setAttribute("aria-label", "Move and resize");
  // Space and arrows on these buttons belong to the panel. Esc still takes the graphic off air.
  el.addEventListener("keydown", (e) => { if (e.key === " " || ARROWS[e.key]) e.stopPropagation(); });
  const toggle = btn("", "btn-ghost btn-small mv-open", () => { settle(); open = !open; ctx.onOpen(open); ctx.draw(); });
  const body = h("div", "mv-body");
  const group = (name, cls) => { const g = h("div", `mv-row ${cls}`); g.setAttribute("role", "group"); g.setAttribute("aria-label", name); g.append(h("span", "send-label", name)); return g; };
  const chip = (text, key, on) => { const b = h("button", "chip", text); b.type = "button"; b.dataset.k = key; b.addEventListener("click", on); return b; };
  const screens = group("Screen", "mv-screens");
  for (const o of OUTPUTS) screens.append(chip(OUTPUT_NAMES[o], o, () => { settle(); live = null; screen = o; ctx.draw(); }));
  const what = group("Move", "mv-parts");
  for (const p of [{ key: "", label: "Whole graphic" }, ...parts]) what.append(chip(p.label, p.key, () => { settle(); live = null; part = p.key; ctx.draw(); }));
  const tools = h("div", "mv-row mv-tools");
  for (const [txt, key, name] of [["←", "ArrowLeft", "left"], ["↑", "ArrowUp", "up"], ["↓", "ArrowDown", "down"], ["→", "ArrowRight", "right"]]) {
    const b = btn(txt, "btn-ghost btn-small mv-arrow", () => nudge(ARROWS[key][0] * 10, ARROWS[key][1] * 10), `Move ${name} 10 pixels`);
    b.setAttribute("aria-label", `Move ${name}`); tools.append(b);
  }
  const size = h("label", "mv-size"), sizeTxt = h("span"), range = h("input");
  Object.assign(range, { type: "range", min: POS_LIMITS.sMin * 100, max: POS_LIMITS.sMax * 100, step: 5 });
  range.addEventListener("input", () => { settle(); moveTo({ ...current(), s: Number(range.value) / 100 }); });
  range.addEventListener("change", save);
  size.append(sizeTxt, range);
  const xy = h("small", "mv-xy mono");
  tools.append(size, xy);
  const acts = h("div", "mv-row");
  const reset = btn("Reset", "btn-ghost btn-small mv-reset", () => { live = null; ctx.op(placeOp(screen, part, null)); });
  const resetAll = btn("Reset everything", "btn-ghost btn-small mv-reset-all", () => {
    live = null;
    ctx.op({ t: "place", id: ctx.id, pos: { [screen]: null }, parts: { [screen]: Object.fromEntries(parts.map((p) => [p.key, null])) } });
  }, "Put the graphic and all its parts back on this screen");
  const copy = btn("Use on every screen", "btn-ghost btn-small mv-copy", async () => {
    settle();
    const it = item(), all = {};
    const row = Object.fromEntries(parts.map((p) => [p.key, it.parts?.[screen]?.[p.key] ?? null]));
    all.pos = Object.fromEntries(OUTPUTS.map((o) => [o, it.pos?.[screen] ?? null]));
    all.parts = Object.fromEntries(OUTPUTS.map((o) => [o, row]));
    const r = await ctx.op({ t: "place", id: ctx.id, ...all });
    if (r.t === "ack") ctx.toast(`Every screen now matches ${OUTPUT_NAMES[screen]}.`, "ok");
  }, "Copy this position to the other two screens");
  acts.append(reset, ...(parts.length ? [resetAll] : []), copy);
  const hint = h("p", "pe-hint mv-hint");
  const layers = h("div", "mv-layers");
  const layHead = h("div", "mv-lay-head"), layTitle = h("b"), usual = btn("Usual order", "btn-ghost btn-small mv-usual", () => ctx.op({ t: "layer", output: screen, order: [] }), "Put every graphic on this screen back to its usual layer");
  layHead.append(layTitle, usual);
  const layList = h("ol", "mv-lay-list");
  layers.append(layHead, layList);
  body.append(screens, ...(parts.length ? [what] : []), hint, tools, acts, layers);
  el.append(toggle, body);

  function readout() {
    const p = current();
    sizeTxt.textContent = `Size ${Math.round(p.s * 100)}%`;
    if (document.activeElement !== range || !live) range.value = String(Math.round(p.s * 100));
    xy.textContent = `x ${p.x} · y ${p.y}`;
  }
  function renderLayers() {
    const st = ctx.state();
    const back = visibleFor(st, screen); // back to front
    layers.hidden = back.length < 2;
    if (layers.hidden) return;
    layTitle.textContent = `In front on ${OUTPUT_NAMES[screen]}`;
    usual.disabled = !Object.values(st.items).some((x) => x.layer?.[screen] !== undefined);
    // An emergency scroll is always in front, so the others only move among themselves.
    const free = back.filter((x) => !TEMPLATE_BY_ID[x.template].emergency);
    const shift = (id, dir) => {
      const ids = free.map((x) => x.id), i = ids.indexOf(id);
      [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
      ctx.op({ t: "layer", output: screen, order: ids });
    };
    redraw(layList, back.slice().reverse().map((x) => {
      const li = h("li", `mv-lay${x.id === ctx.id ? " me" : ""}`), name = ctx.name(x), i = free.indexOf(x);
      const open_ = h("button", "mv-lay-name", name); open_.type = "button"; open_.title = "Open in the editor"; open_.dataset.focus = `lay:${x.id}`;
      open_.addEventListener("click", () => ctx.openItem(x.id));
      li.append(open_);
      if (i < 0) { li.append(h("small", null, "Always in front")); return li; }
      for (const [txt, dir, cls, say] of [["↑", 1, "mv-fwd", "Bring forward"], ["↓", -1, "mv-back", "Send back"]]) {
        const b = btn(txt, `btn-ghost btn-small ${cls}`, () => shift(x.id, dir), say);
        b.setAttribute("aria-label", `${say}: ${name}`); b.dataset.focus = `${cls}:${x.id}`;
        b.disabled = !free[i + dir];
        li.append(b);
      }
      return li;
    }));
  }

  const api = {
    el,
    isOpen: () => open,
    /** The screen the preview shows while the panel is open. */
    screen: () => (open ? screen : null),
    /** The item with a move that isn't saved yet. */
    live: (it) => (live && live.output === screen ? withPos(it, live.output, live.part, live.pos) : it),
    /** What the preview should outline: null, "" (whole graphic) or a part. */
    outline: () => (open ? part : null),
    refresh() {
      const it = item();
      if (!it) return;
      const moved = OUTPUTS.filter((o) => it.pos?.[o] || it.parts?.[o]);
      toggle.textContent = `${open ? "▾" : "▸"} Move and resize${moved.length ? ` · moved on ${moved.map((o) => OUTPUT_NAMES[o]).join(" + ")}` : ""}`;
      toggle.setAttribute("aria-expanded", String(open));
      body.hidden = !open;
      box.classList.toggle("moving", open);
      if (open) {
        box.tabIndex = 0; box.setAttribute("role", "application");
        box.setAttribute("aria-label", `Drag to move it on ${OUTPUT_NAMES[screen]}. Arrow keys move it 10 pixels, Shift and an arrow 50.`);
      } else for (const a of ["tabindex", "role", "aria-label"]) box.removeAttribute(a);
      if (!open) return;
      for (const b of screens.querySelectorAll(".chip")) b.setAttribute("aria-pressed", String(b.dataset.k === screen));
      for (const b of what.querySelectorAll(".chip")) {
        b.setAttribute("aria-pressed", String(b.dataset.k === part));
        b.classList.toggle("moved", saved(screen, b.dataset.k) !== ORIGIN);
      }
      const where = OUTPUT_NAMES[screen];
      hint.textContent = !it.targets[screen] ? `This graphic isn't sent to ${where}. You can still set its place there.`
        : t.kind === "frame" ? "Drag the preview. The frame moves on the screen when you let go, together with the cameras (if automatic placement is on)."
        : `Drag the preview to move the ${label()} on ${where} only. It saves when you let go.`;
      reset.textContent = part ? `Reset ${label()}` : "Reset";
      reset.disabled = saved() === ORIGIN;
      resetAll.disabled = !it.pos?.[screen] && !it.parts?.[screen];
      copy.disabled = !moved.length;
      readout();
      renderLayers();
    },
    /** Another desk is dragging this graphic. */
    remote(m) {
      const it = item(), wrap = box.querySelector(".place.sel");
      if (open && !live && it && wrap && m.output === screen) applyPlace(wrap, withPos(it, m.output, m.part, { x: m.x, y: m.y, s: m.s }), screen, ctx.state().outputs[screen]);
    },
    close() { settle(); box.removeEventListener("pointerdown", down); box.removeEventListener("keydown", padKey); },
  };
  return api;
}
