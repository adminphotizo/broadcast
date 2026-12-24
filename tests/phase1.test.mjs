// Phase 1 (safer operating): one-screen hide, reorder, trimmed snapshots, drafts and Shown before.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as c from "../site/assets/studio/core.js";
import { Drafts } from "../site/assets/studio/drafts.js";
import { recordShown, cleanShown, SHOWN_MAX } from "../site/assets/studio/shown.js";

const WHO = "someone@example.org";
const ok = (s, op, now = 1) => { const r = c.applyOp(s, op, { now, who: WHO }); assert.ok(!r.error, r.error); return r.state; };
const add = (s, template, extra = {}) => { const r = c.applyOp(s, { t: "add", template, ...extra }, { who: WHO }); assert.ok(!r.error, r.error); return [r.state, r.id]; };
const ALL = { obs: true, freeshow: true, stage: true };

test("a rundown saved before this update loads unchanged", () => {
  const saved = { v: 1, order: ["b", "a"], items: {
    a: { id: "a", template: "name_strap", data: { name: "A", title: "T", dept: "", align: "left", child: false, consent: false, _page: 0 }, targets: { obs: true, freeshow: false, stage: false }, state: "on", slot: "lower", takenAt: 5, updatedBy: WHO },
    b: { id: "b", template: "live_badge", data: { label: "LIVE", corner: "top-left", _page: 0 }, targets: ALL, state: "off", slot: "badge", takenAt: 2, updatedBy: WHO } },
    timer: { mode: "paused", durationMs: 60000, remainingMs: 30000, endsAt: 9, label: "Sermon", finishBy: "", graceMs: 0 }, link: c.emptyState().link };
  const { outputs, settings, ...rest } = c.normaliseState(structuredClone(saved)); // new in phase 2, with defaults
  assert.deepEqual(rest, saved); assert.deepEqual([outputs, settings], [c.emptyState().outputs, c.emptyState().settings]);
});

test("hide on one screen: still on elsewhere unticks it, the last screen turns it off", () => {
  let s = c.emptyState(), a;
  [s, a] = add(s, "announcement"); // OBS + FreeShow
  s = ok(s, { t: "take", id: a });
  assert.deepEqual(ok(s, { t: "hide", id: a, output: "stage" }), s, "not on Stage: nothing changes");
  s = ok(s, { t: "hide", id: a, output: "obs" });
  assert.equal(s.items[a].state, "on"); assert.deepEqual(s.items[a].targets, { obs: false, freeshow: true, stage: false });
  s = ok(s, { t: "hide", id: a, output: "freeshow" });
  assert.equal(s.items[a].state, "off"); assert.equal(s.items[a].targets.freeshow, true, "keeps its screen for next time");
  assert.ok(c.applyOp(s, { t: "hide", id: a, output: "tv" }).error);
  assert.ok(c.applyOp(s, { t: "hide", id: a, output: null }).error, "never falls back to hiding everywhere");
});

test("reorder: same items only, and a repeated id can't push an item out", () => {
  let s = c.emptyState(), a, b, d;
  [s, a] = add(s, "live_badge"); [s, b] = add(s, "ticker"); [s, d] = add(s, "logo_bug");
  assert.deepEqual(ok(s, { t: "move", order: [d, a, b] }).order, [d, a, b]);
  for (const order of [[a, a, b], [a, b], [a, b, "x"], [a, b, d, d], [a, b, "constructor"], "abc"]) assert.ok(c.applyOp(s, { t: "move", order }).error, String(order));
});

test("a graphic on air can't become a child's name without the consent tick", () => {
  let s = c.emptyState(), a;
  [s, a] = add(s, "name_strap", { data: { name: "Adult" } });
  s = ok(s, { t: "take", id: a });
  const data = { ...s.items[a].data, name: "Sam", child: true };
  assert.match(c.applyOp(s, { t: "update", id: a, data }).error, /consent/);
  assert.equal(ok(s, { t: "update", id: a, data: { ...data, consent: true } }).items[a].data.name, "Sam");
});

test("screens get only what they show: no unshown graphics, no email addresses, no link settings", () => {
  let s = c.emptyState(), on, off, fs;
  [s, on] = add(s, "name_strap", { data: { name: "Sam", child: true, consent: true } }); [s, off] = add(s, "ticker"); [s, fs] = add(s, "verse_fs");
  s = ok(s, { t: "take", id: on }); s = ok(s, { t: "take", id: fs });
  const view = c.stateForScreen(s, "obs"), raw = JSON.stringify(view);
  assert.deepEqual(Object.keys(view.items), [on]); assert.deepEqual(view.order, [on]);
  assert.ok(!raw.includes("@") && !raw.includes(off) && !raw.includes("Camera 1") && !raw.includes('"child"'));
  assert.equal(view.items[on].data.name, "Sam");
  assert.deepEqual(Object.keys(c.normaliseState(view).items), [on], "a screen can load it");
  assert.deepEqual(c.stateForScreen(s, "stage").order, []);
  assert.ok(s.items[on].updatedBy && s.items[on].data.child, "the real state is untouched");
});

test("the link program's version keeps camera placement and the NDI switch working", () => {
  let s = c.emptyState(), f, off;
  s = ok(s, { t: "link", patch: { camAuto: true, ndiSource: "FreeShow NDI", ndiOn: true, names: { cam1: "Wide" } } });
  [s, off] = add(s, "ticker"); [s, f] = add(s, "frame_quad");
  assert.deepEqual(c.camPlan(c.normaliseState(c.stateForLink(s))), c.camPlan(s), "no frame");
  s = ok(s, { t: "take", id: f });
  s.items[f].pos = { obs: { x: 40, y: 10, s: 0.8 } };
  const view = c.normaliseState(c.stateForLink(s));
  assert.deepEqual(c.camPlan(view), c.camPlan(s)); assert.equal(view.link.ndiSource, "FreeShow NDI"); assert.equal(view.link.ndiOn, true);
  assert.ok(!JSON.stringify(view).includes("@") && !view.items[off]);
});

test("drafts hold only the changed fields, keep the live page, and survive typing during a save", () => {
  let s = c.emptyState(), a;
  [s, a] = add(s, "lyrics_lt");
  const d = new Drafts();
  d.edit(s.items[a], "title", "New"); assert.ok(d.has(a));
  // someone else changes the lyrics and turns the page
  s = ok(s, { t: "update", id: a, data: { ...s.items[a].data, lyrics: "1\n2\n3\n4" } }); s = ok(s, { t: "step", id: a, dir: 1 });
  assert.equal(d.data(s.items[a]).lyrics, "1\n2\n3\n4"); assert.equal(d.data(s.items[a]).title, "New");
  const sent = d.toSave(s.items[a]); assert.ok(!("_page" in sent));
  d.edit(s.items[a], "title", "Newer"); // typed before the answer came back
  s = ok(s, { t: "update", id: a, data: sent }); d.saved(a, sent);
  assert.equal(s.items[a].data._page, 1, "saving doesn't turn the page");
  assert.equal(d.data(s.items[a]).title, "Newer");
  d.edit(s.items[a], "title", "New"); assert.ok(!d.has(a), "typing it back means nothing is unsaved");
  d.edit(s.items[a], "title", "x"); d.sync(ok(s, { t: "delete", id: a })); assert.equal(d.size, 0);
});

test("a draft of the FreeShow verse is dropped when FreeShow moves on, not when it repeats", () => {
  let s = c.applyLinkScripture(c.emptyState(), { ref: "John 3:16", text: "For God", version: "KJV" }).state;
  const d = new Drafts();
  d.edit(s.items[c.LINK_ITEM], "text", "For God so");
  assert.equal(d.sync(s), false); assert.ok(d.has(c.LINK_ITEM));
  s = c.applyLinkScripture(s, { ref: "John 3:17", text: "For God sent", version: "KJV" }).state;
  assert.equal(d.sync(s), true); assert.ok(!d.has(c.LINK_ITEM));
});

test("Shown before: words and screens, corrections replace, children and FreeShow verses left out", () => {
  let s = c.emptyState(), a, k, twin;
  [s, a] = add(s, "announcement"); [s, k] = add(s, "name_strap", { data: { name: "Sam", child: true, consent: true } });
  assert.deepEqual(recordShown([], s), [], "not shown yet");
  s = ok(s, { t: "take", id: a }, 10); s = ok(s, { t: "take", id: k }, 11);
  s = c.applyLinkScripture(s, { ref: "John 3:16", text: "For God", version: "KJV" }).state; s.items[c.LINK_ITEM].state = "on";
  let list = recordShown([], s);
  assert.equal(list.length, 1); assert.equal(list[0].template, "announcement"); assert.ok(!("_page" in list[0].data));
  assert.equal(recordShown(list, s), list, "nothing new: same list");
  s = ok(s, { t: "hide", id: a, output: "obs" });
  assert.deepEqual(recordShown(list, s)[0].targets, { obs: true, freeshow: true, stage: false }, "every screen it was on");
  s = ok(s, { t: "update", id: a, data: { ...s.items[a].data, heading: "Fixed" } });
  list = recordShown(list, s); assert.equal(list.length, 1); assert.equal(list[0].data.heading, "Fixed");
  // the same words on air twice settle down
  [s, twin] = add(s, "announcement", { data: s.items[a].data, targets: { obs: true } }); s = ok(s, { t: "take", id: twin }, 20);
  s.items[a].state = "on";
  list = recordShown(list, s); assert.equal(list.length, 1); assert.equal(recordShown(list, s), list);
  // an adult's name changed to a child's while on air is forgotten
  let t = c.emptyState(), n;
  [t, n] = add(t, "name_strap", { data: { name: "Sam" } }); t = ok(t, { t: "take", id: n }, 5);
  let l2 = recordShown([], t); assert.equal(l2.length, 1);
  t = ok(t, { t: "update", id: n, data: { ...t.items[n].data, child: true, consent: true } });
  assert.deepEqual(recordShown(l2, t), []);
  assert.deepEqual(cleanShown([null, { key: "x", template: "gone" }, "a"]), []); assert.deepEqual(cleanShown("bad"), []);
  assert.equal(cleanShown(Array(200).fill(list[0])).length, SHOWN_MAX);
});
