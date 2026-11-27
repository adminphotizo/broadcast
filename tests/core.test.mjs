// Unit tests for the Studio rules (site/assets/studio/core.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as c from "../site/assets/studio/core.js";

const add = (s, template, extra = {}) => { const r = c.applyOp(s, { t: "add", template, ...extra }); assert.ok(!r.error, r.error); return [r.state, r.id]; };
const ok = (s, op, now) => { const r = c.applyOp(s, op, { now }); assert.ok(!r.error, r.error); return r.state; };

test("template numbers are unique and every template has a known category and slot", () => {
  assert.equal(new Set(c.TEMPLATES.map((t) => t.num)).size, c.TEMPLATES.length);
  for (const t of c.TEMPLATES) { assert.ok(c.CATEGORIES[t.cat], t.id); assert.ok(c.SLOTS[t.slot], t.id); }
});

test("taking a lower third pushes the previous one off the same screen only", () => {
  let s = c.emptyState(), a, b, f;
  [s, a] = add(s, "lyrics_lt"); [s, b] = add(s, "verse_lt"); [s, f] = add(s, "verse_fs");
  s = ok(s, { t: "take", id: a }, 1); s = ok(s, { t: "take", id: f }, 2); s = ok(s, { t: "take", id: b }, 3);
  assert.equal(s.items[a].state, "off");
  assert.equal(s.items[b].state, "on");
  assert.equal(s.items[f].state, "on", "full-screen verse on FreeShow is a different slot and screen");
});

test("send-to switches: an item on FreeShow doesn't push an OBS item", () => {
  let s = c.emptyState(), a, b;
  [s, a] = add(s, "lyrics_lt"); [s, b] = add(s, "verse_lt", { targets: { obs: false, freeshow: true, stage: false } });
  s = ok(s, { t: "take", id: a }, 1); s = ok(s, { t: "take", id: b }, 2);
  assert.equal(s.items[a].state, "on"); assert.equal(s.items[b].state, "on");
  s = ok(s, { t: "update", id: a, targets: { obs: true, freeshow: true, stage: true } });
  assert.deepEqual(s.items[a].targets, { obs: true, freeshow: true, stage: true });
});

test("emergency scrolls are never pushed off; Hide or Clear removes them", () => {
  let s = c.emptyState(), e, g;
  [s, e] = add(s, "scroll_emergency"); [s, g] = add(s, "scroll_general");
  s = ok(s, { t: "take", id: e }, 1); s = ok(s, { t: "take", id: g }, 2);
  assert.equal(s.items[e].state, "on");
  s = ok(s, { t: "clear", output: "all" });
  assert.equal(s.items[e].state, "off");
});

test("badges stack up to three", () => {
  let s = c.emptyState(); const ids = [];
  for (let i = 0; i < 4; i++) { let id; [s, id] = add(s, "live_badge"); ids.push(id); s = ok(s, { t: "take", id }, i + 1); }
  assert.deepEqual(ids.map((id) => s.items[id].state), ["off", "on", "on", "on"]);
});

test("clearing one screen leaves the item on the others", () => {
  let s = c.emptyState(), a;
  [s, a] = add(s, "announcement");
  s = ok(s, { t: "take", id: a }, 1);
  s = ok(s, { t: "clear", output: "obs" });
  assert.equal(s.items[a].state, "on"); assert.equal(s.items[a].targets.obs, false); assert.equal(s.items[a].targets.freeshow, true);
});

test("validation cleans data", () => {
  const d = c.cleanData("name_strap", { name: "x".repeat(500), align: "sideways", evil: "<script>", child: "yes" });
  assert.equal(d.name.length, 60); assert.equal(d.align, "left"); assert.equal(d.evil, undefined); assert.equal(d.child, false);
  assert.equal(c.cleanData("lyrics_lt", { lines: 9 }).lines, 2);
  assert.equal(c.cleanData("service_countdown", { at: "tomorrow" }).at, "");
  assert.ok(c.applyOp(c.emptyState(), { t: "add", template: "nope" }).error);
  assert.ok(c.applyOp(c.emptyState(), { t: "rm -rf" }).error);
});

test("a child's name needs the consent tick", () => {
  let s = c.emptyState(), a;
  [s, a] = add(s, "name_strap", { data: { name: "Sam", child: true } });
  assert.match(c.applyOp(s, { t: "take", id: a }).error, /consent/);
  s = ok(s, { t: "update", id: a, data: { ...s.items[a].data, consent: true } });
  assert.equal(ok(s, { t: "take", id: a }).items[a].state, "on");
});

test("paging: lyrics by lines, verses balanced, Next/Prev clamp", () => {
  let s = c.emptyState(), a, v;
  [s, a] = add(s, "lyrics_lt", { data: { lyrics: "1\n2\n3\n\n4", lines: 2 } });
  assert.deepEqual(c.pagesOf(s.items[a]), ["1\n2", "3", "4"]);
  for (let i = 0; i < 5; i++) s = ok(s, { t: "step", id: a, dir: 1 });
  assert.equal(c.pageIndex(s.items[a]), 2);
  [s, v] = add(s, "verse_lt");
  const lens = c.pagesOf(s.items[v]).map((p) => p.length);
  assert.ok(lens.every((n) => n <= 160) && Math.min(...lens) > 40, String(lens));
});

test("UK time: summer and winter, finish-by and timer phases", () => {
  assert.equal(new Date(c.zonedToUtc("2026-07-05T11:00")).toISOString(), "2026-07-05T10:00:00.000Z");
  assert.equal(new Date(c.zonedToUtc("2026-12-06T11:00")).toISOString(), "2026-12-06T11:00:00.000Z");
  const now = Date.UTC(2026, 11, 6, 11, 50);
  assert.equal(c.untilClock("12:20", now), 30 * 60_000);
  let s = ok(c.emptyState(), { t: "timer", action: "set", minutes: 3, graceMinutes: 1, start: true }, now);
  assert.equal(c.timerView(s.timer, now + 1000).phase, "5min");
  assert.equal(c.timerView(s.timer, now + 150_000).phase, "1min");
  assert.equal(c.timerView(s.timer, now + 200_000).phase, "grace");
  assert.equal(c.timerView(s.timer, now + 300_000).phase, "over");
  s = ok(s, { t: "timer", action: "pause" }, now + 60_000);
  assert.equal(c.timerView(s.timer, now + 999_999).remainingMs, 120_000);
});

test("old rooms are repaired on load", () => {
  const s = c.normaliseState({ v: 1, items: { a: { id: "a", template: "lyrics_lt", data: {}, state: "on" }, b: { template: "gone" } } });
  assert.deepEqual(Object.keys(s.items), ["a"]); assert.deepEqual(s.order, ["a"]); assert.equal(s.timer.mode, "idle");
});
