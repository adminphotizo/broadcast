// Phase 5: search and the built-in guide.
import { test } from "node:test";
import assert from "node:assert/strict";
import { findCommands } from "../site/assets/studio/palette.js";
import { GUIDE, GUIDE_TAGS, findSections } from "../site/assets/studio/guide.js";
import { TEMPLATES } from "../site/assets/studio/core.js";

const cmds = [
  { label: "Song Lyrics · Amazing Grace", hint: "OBS", keywords: "#101 rundown item" },
  { label: "Clear all screens", hint: "Asks first", keywords: "take off" },
  { label: "Clear OBS", hint: "Asks first" },
  { label: "Song Lyrics", hint: "#101 · add", keywords: "Worship" },
];
const labels = (q) => findCommands(cmds, q).map((c) => c.label);

test("search: every word must match, in any order, and names come before hints", () => {
  assert.equal(findCommands(cmds, "").length, 4);
  assert.deepEqual(labels("grace song"), ["Song Lyrics · Amazing Grace"]);
  assert.deepEqual(labels("OBS"), ["Clear OBS", "Song Lyrics · Amazing Grace"]);
  assert.deepEqual(labels("#101"), ["Song Lyrics · Amazing Grace", "Song Lyrics"]);
  assert.deepEqual(labels("lyrics zzz"), []);
  assert.deepEqual(labels("(["), [], "not a pattern");
  assert.equal(findCommands(Array(90).fill(cmds[1]), "clear").length, 40);
});

test("guide: template numbers and names are real, ids are unique, tags exist", () => {
  const names = new Map(TEMPLATES.map((t) => [String(t.num), t.name]));
  const text = GUIDE.flatMap((s) => s.body).join("\n");
  const nums = [...text.matchAll(/#(\d{3,4})/g)].map((m) => m[1]);
  assert.ok(nums.length >= 5);
  for (const n of nums) assert.ok(names.has(n), `#${n}`);
  for (const m of text.matchAll(/\*\*([^*]+)\*\* \(#(\d+)\)/g)) assert.equal(m[1], names.get(m[2]));
  assert.equal(new Set(GUIDE.map((s) => s.id)).size, GUIDE.length);
  for (const s of GUIDE) for (const t of s.tags) assert.ok(GUIDE_TAGS[t] && t !== "all", `${s.id}: ${t}`);
  for (const l of text.split("\n")) assert.equal(l.split("**").length % 2, 1, `unclosed bold: ${l}`);
  assert.doesNotMatch(text, /@/, "no email addresses in a public repository");
});

test("guide: finds by words and by reader", () => {
  assert.equal(findSections("all", "").length, GUIDE.length);
  assert.ok(findSections("all", "youtube REPEAT").some((s) => s.id === "video"));
  assert.ok(findSections("admin", "").every((s) => s.tags.includes("admin")));
  assert.deepEqual(findSections("all", "zzzz"), []);
});
