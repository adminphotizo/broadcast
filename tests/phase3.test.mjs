// Phase 3 (new graphics): YouTube links, kit videos, stings, scrolls, and restoring a saved rundown.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import * as c from "../site/assets/studio/core.js";
import { youtubeId, youtubeStart, youtubeSrc } from "../site/assets/studio/youtube.js";
import { itemKey, stingFiles } from "../site/assets/studio/render.js";

const ID = "aqz-KE-bpKQ", URL_ = `https://www.youtube.com/watch?v=${ID}`;
const ok = (s, op, o = {}) => { const r = c.applyOp(s, op, { now: 1000, who: "x", ...o }); assert.ok(!r.error, r.error); return r.state; };
const no = (s, op, o = {}) => { const r = c.applyOp(s, op, { now: 1000, who: "x", ...o }); assert.ok(r.error, JSON.stringify(op)); return r.error; };
const add = (s, template, extra = {}) => { const r = c.applyOp(s, { t: "add", template, ...extra }, { who: "x" }); assert.ok(!r.error, r.error); return [r.state, r.id]; };

test("YouTube links: every usual form gives the id, anything else gives nothing", () => {
  for (const l of [ID, URL_, `youtube.com/watch?list=abc&v=${ID}&t=5`, `https://youtu.be/${ID}?si=x`, `https://m.youtube.com/shorts/${ID}`, `https://www.youtube.com/live/${ID}?feature=share`, `https://www.youtube-nocookie.com/embed/${ID}`, `  ${URL_} `]) assert.equal(youtubeId(l), ID, l);
  for (const l of ["", null, 5, "hello", `https://evil.example/watch?v=${ID}`, `https://youtube.com.evil.example/watch?v=${ID}`, `https://evil.example/#youtube.com/watch?v=${ID}`, `javascript:alert(1)//youtu.be/${ID}`, "https://www.youtube.com/watch?v=short", `https://www.youtube.com/@church`, `https://youtu.be/${ID}"onload="x`]) assert.equal(youtubeId(l), "", String(l));
});

test("YouTube start time: typed first, then the link's own", () => {
  assert.deepEqual([["90"], ["1:30"], ["1:02:03"], ["", `${URL_}&t=1m30s`], ["", `${URL_}&t=45`], ["2:00", `${URL_}&t=45`], ["soon", URL_], ["", ""]].map(([a, b]) => youtubeStart(a, b)), [90, 90, 3723, 90, 45, 120, 0, 0]);
});

test("YouTube player: muted unless sound is on, always muted in a preview, only ever the privacy-enhanced player", () => {
  const q = (d, quiet) => new URL(youtubeSrc({ url: URL_, ...d }, quiet)).searchParams;
  assert.equal(q({}).get("mute"), "1"); assert.equal(q({ sound: true }).get("mute"), "0"); assert.equal(q({ sound: true }, true).get("mute"), "1");
  assert.ok(youtubeSrc({ url: URL_ }).startsWith(`https://www.youtube-nocookie.com/embed/${ID}?`));
  assert.equal(q({ loop: true }).get("playlist"), ID);
  assert.equal(youtubeSrc({ url: "nope" }), "");
  for (const t of ["youtube_full", "youtube_pip"]) assert.equal(c.cleanData(t, {}).sound, false, "muted by default");
});

test("YouTube: can't go on air without a link, or lose its link while on air", () => {
  let s = c.emptyState(), y;
  [s, y] = add(s, "youtube_full");
  assert.match(no(s, { t: "take", id: y }), /Paste a YouTube link/);
  s = ok(ok(s, { t: "update", id: y, data: { url: URL_ } }), { t: "take", id: y });
  no(s, { t: "update", id: y, data: { url: "https://youtu.be/" } });
  ok(s, { t: "update", id: y, data: { url: `https://youtu.be/${ID}` } });
});

test("itemKey: a video restarts only for a new player or when shown again", () => {
  const it = { template: "youtube_pip", slot: "banner", takenAt: 1, data: c.cleanData("youtube_pip", { url: URL_ }) };
  const k = itemKey(it), w = (d) => itemKey({ ...it, data: { ...it.data, ...d } });
  assert.equal(w({ corner: "top-left", size: 50, border: "none" }), k); assert.equal(w({ url: `https://youtu.be/${ID}` }), k);
  assert.equal(itemKey({ ...it, pos: { obs: { x: 5, y: 5, s: 1 } }, layer: { obs: 3 } }), k);
  assert.notEqual(w({ sound: true }), k); assert.notEqual(itemKey({ ...it, takenAt: 2 }), k);
  const logo = { template: "logo_3d", slot: "watermark", data: { corner: "top-right" } };
  assert.equal(itemKey({ ...logo, takenAt: 1 }), itemKey({ ...logo, takenAt: 2 }), "a looping video is not restarted by Show again");
  assert.notEqual(itemKey({ template: "sting_intro", takenAt: 1 }), itemKey({ template: "sting_intro", takenAt: 2 }), "a sting is");
});

test("kit videos: seven of them, every file is in the kit, stings are due off when they end", () => {
  const kit = c.TEMPLATES.filter((t) => t.media);
  assert.equal(kit.length, 7);
  for (const t of kit) for (const f of t.still ? [".png"] : [".webm", "-poster.png"]) assert.ok(existsSync(new URL(`../kit/media/PFGM-${t.media}${f}`, import.meta.url)), t.id + f);
  assert.equal(stingFiles().length, 2);
  let s = c.emptyState(), a, b;
  [s, a] = add(s, "sting_intro"); [s, b] = add(s, "logo_3d");
  s = ok(ok(s, { t: "take", id: b }), { t: "take", id: a });
  assert.deepEqual(c.stingsDue(s), [{ id: a, at: 9000 }]);
  assert.ok(c.layerOf(s.items[a], "obs") > 990 && c.layerOf(s.items[a], "obs") < 1000, "over everything but an emergency scroll");
});

test("3D lower third: a child's name still needs consent", () => {
  let s = c.emptyState(), a;
  [s, a] = add(s, "lower_third_3d", { data: { name: "Sam", child: true } });
  assert.match(no(s, { t: "take", id: a }), /child/);
  s = ok(s, { t: "update", id: a, data: { name: "Sam", child: true, consent: true } }); s = ok(s, { t: "take", id: a });
  assert.deepEqual(Object.keys(c.stateForScreen(s, "obs").items[a].data).sort(), ["_page", "name", "title"]);
});

test("restore: only from the room's own copy, never while on air, puts nothing on air, keeps settings", () => {
  let old = c.emptyState(), a, b, s = c.emptyState(), z;
  [old, a] = add(old, "name_strap"); [old, b] = add(old, "ticker"); old = ok(old, { t: "take", id: a });
  [s, z] = add(s, "youtube_full", { data: { url: URL_ } });
  s = ok(s, { t: "output", output: "obs", patch: { safeArea: 5 } });
  no(s, { t: "restore" }); no(s, { t: "restore", saved: old, state: old });
  assert.match(no(ok(s, { t: "take", id: z }), { t: "restore" }, { saved: old }), /on air/);
  const r = ok(s, { t: "restore" }, { saved: old });
  assert.deepEqual(r.order, [a, b]); assert.equal(r.items[a].state, "off"); assert.equal(r.outputs.obs.safeArea, 5);
  assert.equal(old.items[a].state, "on", "the copy itself is untouched");
});
