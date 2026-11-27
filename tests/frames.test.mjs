// Camera frame geometry and automatic camera placement (site/assets/studio/frames.js via core.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as c from "../site/assets/studio/core.js";
import { FRAMES, frameGeometry, frameSample, placed, camPlan, cleanLink, STAGE, FRAME_BY_ID } from "../site/assets/studio/frames.js";

const data = (id, over = {}) => c.cleanData(`frame_${id}`, { ...frameSample(FRAME_BY_ID[id]), ...over });
const geo = (id, over) => frameGeometry(id, data(id, over));
const inside = (r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= STAGE.w && r.y + r.h <= STAGE.h && r.w > 0 && r.h > 0;
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const is169 = (r) => Math.abs(r.w / r.h - 16 / 9) < 0.02;

test("17 frame presets, each a template in category 6 going to OBS", () => {
  assert.equal(FRAMES.length, 17);
  const t = c.TEMPLATES.filter((x) => x.kind === "frame");
  assert.equal(t.length, 17);
  assert.deepEqual(t.map((x) => x.num).sort((a, b) => a - b), [76, 80, 81, 82, 83, 84, 86, 87, 88, 89, 90, 91, 92, 93, 239, 240, 241]);
  for (const x of t) { assert.equal(x.cat, 6); assert.equal(x.slot, "frame"); assert.deepEqual(x.targets, { obs: true, freeshow: false, stage: false }); }
});

test("every window and panel stays inside the stage, both looks, extreme margins and gaps", () => {
  for (const f of FRAMES) for (const look of ["bold", "flat"]) for (const margin of [0, 60, 200]) for (const gap of [0, 24, 120]) {
    const extras = f.id === "pip" ? [{ size: 15, corner: "top-left" }, { size: 50, corner: "bottom-right" }] : f.id === "split" || f.id === "scripture" ? [{ ratio: 30 }, { ratio: 75 }] : f.id === "multiid" ? ["quad", "dual", "triple", "split"].map((layout) => ({ layout })) : [{}];
    for (const ex of extras) {
      const g = geo(f.id, { look, margin, gap, ...ex });
      for (const r of [...g.windows, ...g.panels]) assert.ok(inside(r), `${f.id} ${look} m${margin} g${gap} ${JSON.stringify(ex)}: ${JSON.stringify(r)}`);
      assert.equal(g.windows.length, f.id === "multiid" ? { quad: 4, dual: 2, triple: 3, split: 2 }[ex.layout] : f.n);
    }
  }
});

test("grids don't overlap and are 16:9 where promised", () => {
  for (const id of ["dual", "quad", "triple", "interview", "multiid"]) for (const gap of [0, 24, 120]) {
    const w = geo(id, { gap }).windows;
    for (let i = 0; i < w.length; i++) for (let j = i + 1; j < w.length; j++) assert.ok(!overlap(w[i], w[j]), `${id} gap ${gap}: windows ${i} and ${j} overlap`);
    if (id !== "multiid" || true) for (const r of w) assert.ok(is169(r), `${id}: ${r.w}×${r.h} is not 16:9`);
  }
  const p = geo("pip").windows[1]; assert.ok(is169(p));
  for (const id of ["present", "guest"]) for (const r of geo(id).windows) assert.ok(is169(r), id);
  const v = geo("vertical").windows[0]; assert.ok(Math.abs(v.w / v.h - 9 / 16) < 0.02);
});

test("triple: big + two stacked fill the width exactly", () => {
  for (const [margin, gap] of [[60, 24], [0, 120], [200, 0]]) {
    const [a, b, d] = geo("triple", { margin, gap }).windows;
    assert.ok(Math.abs(b.x + b.w - (a.x + a.w + gap + b.w)) <= 1);
    assert.ok(Math.abs(d.y + d.h - (a.y + a.h)) <= 2, "stack height matches the big window");
    assert.equal(b.w, d.w);
  }
});

test("adjustable sizes, ratios and corners", () => {
  assert.ok(Math.abs(geo("pip", { size: 50 }).windows[1].w - 960) <= 1);
  assert.ok(Math.abs(geo("pip", { size: 15 }).windows[1].w - 288) <= 1);
  const tl = geo("pip", { corner: "top-left", margin: 40 }).windows[1];
  assert.equal(tl.x, 40); assert.equal(tl.y, 40);
  const br = geo("pip", { corner: "bottom-right", margin: 40 }).windows[1];
  assert.equal(br.x + br.w, STAGE.w - 40); assert.equal(br.y + br.h, STAGE.h - 40);
  const s30 = geo("split", { ratio: 30, gap: 20, margin: 0 }).windows, s75 = geo("split", { ratio: 75, gap: 20, margin: 0 }).windows;
  assert.ok(Math.abs(s30[0].w - 0.3 * 1900) <= 1 && Math.abs(s75[0].w - 0.75 * 1900) <= 1);
  const right = geo("scripture", { side: "right" });
  assert.ok(right.windows[0].x > right.panels[0].x, "camera on the right");
  assert.ok(geo("dual", { margin: 0 }).windows[0].w > geo("dual", { margin: 200 }).windows[0].w);
});

test("placed(): scale about the stage centre, then offset", () => {
  const r = { x: 960, y: 540, w: 100, h: 50 };
  assert.deepEqual(placed(r, { x: 0, y: 0, s: 1 }), r);
  assert.deepEqual(placed({ x: 0, y: 0, w: 1920, h: 1080 }, { s: 0.5, x: 0, y: 0 }), { x: 480, y: 270, w: 960, h: 540 });
  assert.deepEqual(placed({ x: 0, y: 0, w: 1920, h: 1080 }, { s: 0.5, x: 100, y: -50 }), { x: 580, y: 220, w: 960, h: 540 });
  assert.equal(placed(r, { s: 99 }).w, 250, "scale clamped to 2.5");
  assert.equal(placed(r, undefined), r);
});

test("frame fields are cleaned: margins and gaps clamped, sources checked", () => {
  const d = c.cleanData("frame_quad", { margin: 999, gap: -5, look: "neon", s1: "Webcam", s2: "Guest", l1: "x".repeat(99) });
  assert.equal(d.margin, 200); assert.equal(d.gap, 0); assert.equal(d.look, "bold");
  assert.equal(d.s1, "Camera 1", "unknown source falls back to the default"); assert.equal(d.s2, "Guest"); assert.equal(d.l1.length, 30);
  const pip = c.cleanData("frame_pip", { size: 3 }); assert.equal(pip.size, 15);
});

test("camera settings: off by default, old rooms get defaults, names validated", () => {
  assert.equal(c.emptyState().link.camAuto, false);
  const old = c.normaliseState({ v: 1, items: {}, order: [] });
  assert.deepEqual(old.link, cleanLink(undefined));
  const l = cleanLink({ camAuto: true, camFit: "zoom", names: { cam1: "  Main Cam  ", cam2: "", evil: "x" } });
  assert.equal(l.camAuto, true); assert.equal(l.camFit, "fill"); assert.equal(l.names.cam1, "Main Cam"); assert.equal(l.names.cam2, "Camera 2"); assert.equal(l.names.evil, undefined);
});

test("camPlan: off → nothing; no frame → Camera 1 full; quad places 4; cued frames do nothing; re-assigned sources", () => {
  let s = c.emptyState();
  const r = c.applyOp(s, { t: "add", template: "frame_quad" }); s = r.state;
  assert.equal(c.camPlan(s), null, "never touch OBS when off");
  s = c.applyOp(s, { t: "link", patch: { camAuto: true } }).state;
  let p = c.camPlan(s);
  assert.deepEqual(p.place, [{ name: "Camera 1", x: 0, y: 0, w: 1920, h: 1080 }], "cued frame does nothing");
  assert.deepEqual(p.hide, ["Camera 2", "Camera 3", "Camera 4", "Slides", "Guest"]);
  s = c.applyOp(s, { t: "take", id: r.id }).state;
  p = c.camPlan(s);
  const g = frameGeometry("quad", s.items[r.id].data).windows;
  assert.deepEqual(p.place, g.map((w, i) => ({ name: `Camera ${i + 1}`, x: w.x, y: w.y, w: w.w, h: w.h })), "matches the editor's OBS positions");
  assert.deepEqual(p.hide, ["Slides", "Guest"]);
  // re-assign window 2 to Guest and window 4 to Nothing; rename an OBS source
  s = c.applyOp(s, { t: "update", id: r.id, data: { ...s.items[r.id].data, s2: "Guest", s4: "Nothing" } }).state;
  s = c.applyOp(s, { t: "link", patch: { names: { camGuest: "Zoom Call" } } }).state;
  p = c.camPlan(s);
  assert.deepEqual(p.place.map((x) => x.name), ["Camera 1", "Zoom Call", "Camera 3"]);
  assert.ok(p.hide.includes("Camera 2") && p.hide.includes("Camera 4") && !p.hide.includes("Zoom Call"));
  // a frame on FreeShow only doesn't move OBS cameras
  s = c.applyOp(s, { t: "update", id: r.id, targets: { obs: false, freeshow: true, stage: false } }).state;
  assert.equal(c.camPlan(s).place[0].w, 1920);
  // hiding restores Camera 1 full screen
  s = c.applyOp(s, { t: "update", id: r.id, targets: { obs: true, freeshow: false, stage: false } }).state;
  s = c.applyOp(s, { t: "hide", id: r.id }).state;
  assert.deepEqual(c.camPlan(s).place, [{ name: "Camera 1", x: 0, y: 0, w: 1920, h: 1080 }]);
});

test("Camera + Scripture pages, Camera + Lyrics lines", () => {
  let s = c.emptyState();
  const a = c.applyOp(s, { t: "add", template: "frame_scripture" }); s = a.state;
  assert.ok(c.pagesOf(s.items[a.id]).every((pg) => pg.length <= 230));
  const b = c.applyOp(s, { t: "add", template: "frame_lyrics", data: { ...frameSample(FRAME_BY_ID.lyrics), text: "1\n2\n3", lines: 1 } }); s = b.state;
  assert.deepEqual(c.pagesOf(s.items[b.id]), ["1", "2", "3"]);
});
