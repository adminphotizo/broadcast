// Phase 4: the OBS scene transition picked in Control.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyOp, emptyState, normaliseState, stateForLink } from "../site/assets/studio/core.js";
import { TransitionPicks } from "../apps/link/lib.mjs";

const who = "a@example.org";
const pick = (s, name, now) => applyOp(s, { t: "link", patch: { obsTransition: name, obsTransitionAt: 9e15 } }, { who, now });

test("a pick is saved with the room's own time, survives a reload and reaches the link program", () => {
  const a = pick(emptyState(), "Fade", 1000).state;
  assert.deepEqual([a.link.obsTransition, a.link.obsTransitionAt], ["Fade", 1000]);
  assert.deepEqual(normaliseState(JSON.parse(JSON.stringify(a))).link, a.link);
  assert.equal(stateForLink(a).link.obsTransition, "Fade");
  // the same one again, in the same millisecond, is still a new pick
  assert.equal(pick(a, "Fade", 1000).state.link.obsTransitionAt, 1001);
  // other link settings don't count as a pick
  const c = applyOp(a, { t: "link", patch: { ndiOn: true, obsTransitionAt: 5 } }, { who, now: 7000 }).state;
  assert.deepEqual([c.link.obsTransition, c.link.obsTransitionAt], ["Fade", 1000]);
});

test("names are used exactly or refused, and a rundown saved before this update loads", () => {
  assert.equal(pick(emptyState(), " Move  In ", 1).state.link.obsTransition, " Move  In ");
  for (const bad of ["", 5, null, "x".repeat(101)]) assert.ok(pick(emptyState(), bad, 1).error, String(bad));
  const old = emptyState(); delete old.link.obsTransition; delete old.link.obsTransitionAt;
  assert.deepEqual([normaliseState(old).link.obsTransition, normaliseState(old).link.obsTransitionAt], ["", 0]);
});

test("the link program uses each pick once, and never an old one", () => {
  const p = new TransitionPicks(), at = (obsTransitionAt, obsTransition = "Cut") => ({ obsTransition, obsTransitionAt });
  assert.equal(p.next(null), "", "not connected yet");
  assert.equal(p.next(at(50)), "", "picked before this program started");
  assert.equal(p.next(at(50)), "");
  assert.equal(p.next(at(60, "Fade")), "Fade");
  assert.equal(p.next(at(60, "Fade")), "", "not again, so a change made in OBS stays");
  assert.equal(new TransitionPicks().next(at(60, "Fade")), "", "nor after a restart");
});

test("the link program's version is the same in both places", () => {
  assert.ok(readFileSync("apps/link/link.mjs", "utf8").includes(`const VERSION = "${readFileSync("apps/link/VERSION", "utf8").trim()}";`));
});
