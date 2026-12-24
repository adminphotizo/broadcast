// Phase 2 (position and layers): place, layer, screen settings, drag messages, and what screens and the link get.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as c from "../site/assets/studio/core.js";
import { frameGeometry, placed } from "../site/assets/studio/frames.js";
import { itemKey, visibleFor, safeScale } from "../site/assets/studio/render.js";
import { partsOf } from "../site/assets/studio/parts.js";
import { recordShown, shownPlace } from "../site/assets/studio/shown.js";

const ok = (s, op, now = 1) => { const r = c.applyOp(s, op, { now, who: "someone@example.org" }); assert.ok(!r.error, r.error); return r.state; };
const no = (s, op) => { const r = c.applyOp(s, op, { now: 1, who: "x" }); assert.ok(r.error, JSON.stringify(op)); };
const add = (s, template, extra = {}) => { const r = c.applyOp(s, { t: "add", template, ...extra }, { who: "x" }); assert.ok(!r.error, r.error); return [r.state, r.id]; };
const ALL = { obs: true, freeshow: true, stage: true };
const P = { x: 100, y: -50, s: 1.5 };
const again = (s) => c.normaliseState(JSON.parse(JSON.stringify(s)));

test("place: one screen or part at a time, clamped, survives a reload", () => {
  let s = c.emptyState(), a;
  [s, a] = add(s, "name_strap", { targets: ALL });
  s = ok(s, { t: "place", id: a, pos: { obs: P } });
  assert.deepEqual(s.items[a].pos, { obs: P }, "FreeShow and Stage untouched");
  s = ok(s, { t: "place", id: a, parts: { obs: { name: { x: 9999, y: -9999, s: 9 } } } });
  s = ok(s, { t: "place", id: a, parts: { obs: { title: { x: 5.4 } } } });
  assert.deepEqual(s.items[a].parts, { obs: { name: { x: 1920, y: -1080, s: 2.5 }, title: { x: 5, y: 0, s: 1 } } });
  assert.deepEqual(again(s), s);
  s = ok(s, { t: "place", id: a, pos: { obs: null }, parts: { obs: { name: null, title: { x: 0, y: 0, s: 1 } } } });
  assert.ok(!("pos" in s.items[a]) && !("parts" in s.items[a]), "back to normal leaves nothing behind");
  s = ok(ok(s, { t: "place", id: a, pos: { obs: P } }), { t: "update", id: a, data: { name: "New" } });
  assert.deepEqual(s.items[a].pos, { obs: P }, "editing words keeps the position");
});

test("place refuses unknown screens, parts and numbers; frames have no parts", () => {
  let s = c.emptyState(), a, f;
  [s, a] = add(s, "name_strap"); [s, f] = add(s, c.TEMPLATES.find((t) => t.kind === "frame").id);
  no(s, { t: "place", id: "nope", pos: { obs: P } });
  no(s, { t: "place", id: a, pos: { tv: P } }); no(s, { t: "place", id: a, pos: { obs: 5 } }); no(s, { t: "place", id: a, pos: { obs: { x: "1" } } });
  no(s, { t: "place", id: a, pos: { obs: { x: Infinity } } }); no(s, { t: "place", id: a, pos: [P] });
  no(s, { t: "place", id: a, parts: { obs: { heading: P } } }); no(s, { t: "place", id: a, parts: { obs: { constructor: P } } }); no(s, { t: "place", id: a, parts: { obs: null } });
  no(s, { t: "place", id: f, parts: { obs: { label: P } } });
  for (const t of c.TEMPLATES.filter((x) => x.kind === "frame")) assert.deepEqual(partsOf(t), []);
});

test("damaged position, layer and settings in storage are dropped, not fatal", () => {
  let s = c.emptyState(), a;
  [s, a] = add(s, "name_strap");
  const raw = JSON.parse(JSON.stringify(s));
  Object.assign(raw.items[a], { pos: { obs: { x: "a" }, tv: P }, parts: { obs: { nope: P } }, layer: { obs: 5.5, stage: 1000, freeshow: 20 } });
  raw.outputs = { obs: { enabled: "no", mode: "solid", safeArea: 99 } }; raw.settings = { ccliLicence: "<b>" };
  const n = c.normaliseState(raw);
  assert.ok(!n.items[a].pos && !n.items[a].parts); assert.deepEqual(n.items[a].layer, { freeshow: 20 });
  assert.deepEqual(n.outputs.obs, { enabled: true, mode: "overlay", safeArea: 10, reduceMotion: false }); assert.deepEqual(n.settings, { ccliLicence: "" });
});

test("layers: per screen, usual order comes back, an emergency scroll is always in front", () => {
  let s = c.emptyState(), strap, bug, em;
  [s, strap] = add(s, "name_strap", { targets: ALL }); [s, bug] = add(s, "logo_bug", { targets: ALL });
  const emT = c.TEMPLATES.find((t) => t.emergency).id;
  [s, em] = add(s, emT, { targets: ALL });
  for (const id of [strap, bug, em]) s = ok(s, { t: "take", id });
  const ids = (st, o) => visibleFor(st, o).map((x) => x.id);
  assert.deepEqual(ids(s, "obs"), [strap, bug, em]);
  s = ok(s, { t: "layer", output: "obs", order: [em, bug, strap] });
  assert.deepEqual(ids(s, "obs"), [bug, strap, em]); assert.deepEqual(ids(s, "freeshow"), [strap, bug, em]);
  assert.equal(s.items[strap].layer.obs, 30); assert.deepEqual(again(s), s);
  assert.deepEqual(ids(c.normaliseState(c.stateForScreen(s, "obs")), "obs"), [bug, strap, em], "the screen agrees");
  no(s, { t: "layer", output: "tv", order: [] }); no(s, { t: "layer", output: "obs", order: [bug, bug] }); no(s, { t: "layer", output: "obs", order: ["x"] }); no(s, { t: "layer", output: "obs" });
  s = ok(s, { t: "layer", output: "obs", order: [] });
  assert.deepEqual(ids(s, "obs"), [strap, bug, em]); assert.ok(!("layer" in s.items[strap]));
});

test("position, parts and layer never cause a redraw", () => {
  let s = c.emptyState(), a;
  [s, a] = add(s, "name_strap");
  const k = itemKey(s.items[a]);
  s = ok(s, { t: "place", id: a, pos: { obs: P }, parts: { obs: { name: P } } }); s = ok(s, { t: "layer", output: "obs", order: [a] });
  assert.equal(itemKey(s.items[a]), k);
});

test("screen settings: listed fields only, OBS and Stage never solid, off means nothing is sent", () => {
  let s = c.emptyState(), a, f;
  [s, a] = add(s, "name_strap", { targets: ALL }); s = ok(s, { t: "take", id: a });
  s = ok(s, { t: "output", output: "freeshow", patch: { mode: "solid", safeArea: 5, reduceMotion: true, secret: 1 } });
  assert.deepEqual(s.outputs.freeshow, { enabled: true, mode: "solid", safeArea: 5, reduceMotion: true });
  no(s, { t: "output", output: "obs", patch: { mode: "solid" } }); no(s, { t: "output", output: "stage", patch: { mode: "solid" } }); no(s, { t: "output", output: "tv", patch: {} });
  s = ok(s, { t: "output", output: "obs", patch: { enabled: false } });
  assert.deepEqual(c.stateForScreen(s, "obs").items, {}); assert.deepEqual(visibleFor(s, "obs"), []); assert.ok(c.stateForScreen(s, "freeshow").items[a]);
  assert.equal(s.items[a].state, "on", "switching a screen off changes no graphic"); assert.deepEqual(again(s), s);
  [s, f] = add(s, c.TEMPLATES.find((t) => t.kind === "frame").id, { targets: { obs: true, freeshow: false, stage: false } }); s = ok(s, { t: "take", id: f });
  assert.equal(c.stateForLink(s).items[f].targets.obs, false, "cameras are not placed for a frame nobody sees");
  assert.equal(s.items[f].targets.obs, true);
  assert.equal(safeScale(s.items[a], { safeArea: 5 }), 0.9); assert.equal(safeScale(s.items[f], { safeArea: 5 }), 1, "a frame must match the cameras");
});

test("CCLI licence default fills an empty Copyright Bar on screens only", () => {
  let s = c.emptyState(), a;
  [s, a] = add(s, "copyright"); s = ok(s, { t: "take", id: a });
  s = ok(s, { t: "settings", patch: { ccliLicence: "123 456" } });
  assert.equal(c.stateForScreen(s, "obs").items[a].data.ccliLicence, "123 456"); assert.equal(s.items[a].data.ccliLicence, "");
  s = ok(s, { t: "update", id: a, data: { ccliLicence: "9" } }); assert.equal(c.stateForScreen(s, "obs").items[a].data.ccliLicence, "9");
  for (const v of ["12a", "1234567890123", 5, "<b>"]) no(s, { t: "settings", patch: { ccliLicence: v } });
});

test("a screen gets its own place only; the link keeps the OBS position", () => {
  let s = c.emptyState(), a;
  [s, a] = add(s, "name_strap", { targets: ALL }); s = ok(s, { t: "take", id: a });
  s = ok(s, { t: "place", id: a, pos: { obs: P, freeshow: { x: 7 } }, parts: { obs: { name: P } } });
  assert.deepEqual(c.stateForScreen(s, "freeshow").items[a].pos, { freeshow: { x: 7, y: 0, s: 1 } }); assert.ok(!c.stateForScreen(s, "freeshow").items[a].parts);
  assert.ok(!c.stateForScreen(s, "stage").items[a].pos); assert.deepEqual(c.stateForLink(s).items[a].pos.obs, P);
  assert.deepEqual(s.items[a].pos.obs, P, "trimming never changes the real state");
});

test("camera plan follows a moved frame exactly as its windows move", () => {
  let s = c.emptyState(), f;
  const t = c.TEMPLATES.find((x) => x.frame === "split2") || c.TEMPLATES.find((x) => x.kind === "frame");
  [s, f] = add(s, t.id); s = ok(s, { t: "take", id: f }); s = ok(s, { t: "link", patch: { camAuto: true } });
  s = ok(s, { t: "place", id: f, pos: { obs: { x: 100, y: 40, s: 0.7 } } });
  const plan = JSON.stringify(c.camPlan(c.stateForLink(s)));
  for (const w of frameGeometry(t.frame, s.items[f].data).windows.filter((x) => x.source !== "Nothing")) {
    const p = placed(w, s.items[f].pos.obs);
    assert.ok(plan.includes(String(p.x)) && plan.includes(String(p.w)), `${JSON.stringify(p)} in ${plan}`);
  }
});

test("drag messages: checked, clamped, never for a frame", () => {
  let s = c.emptyState(), a, f;
  [s, a] = add(s, "name_strap"); [s, f] = add(s, c.TEMPLATES.find((t) => t.kind === "frame").id);
  const m = { t: "drag", id: a, output: "obs", x: 5000, y: 1, s: 1, extra: "x" };
  assert.deepEqual(c.cleanDrag(s, m), { t: "drag", id: a, output: "obs", x: 1920, y: 1, s: 1 });
  assert.equal(c.cleanDrag(s, { ...m, part: "name" }).part, "name");
  for (const bad of [{ id: "constructor" }, { id: f }, { output: "tv" }, { part: "nope" }, { x: "1" }, { s: undefined }]) assert.equal(c.cleanDrag(s, { ...m, ...bad }), null, JSON.stringify(bad));
  assert.equal(c.cleanDrag(s, null), null);
});

test("Shown before remembers and restores the position", () => {
  let s = c.emptyState(), a, b;
  [s, a] = add(s, "name_strap", { data: { name: "A" } }); s = ok(s, { t: "take", id: a }, 10);
  let list = recordShown([], s);
  s = ok(s, { t: "place", id: a, pos: { obs: P }, parts: { stage: { name: P } } }); list = recordShown(list, s);
  assert.equal(list.length, 1); assert.equal(recordShown(list, s), list, "nothing new: same list");
  let n = c.emptyState(); [n, b] = add(n, "name_strap");
  n = ok(ok(n, { t: "place", id: b, pos: { freeshow: P } }), shownPlace(list[0], b));
  assert.deepEqual([n.items[b].pos, n.items[b].parts], [{ obs: P }, { stage: { name: P } }]);
});
