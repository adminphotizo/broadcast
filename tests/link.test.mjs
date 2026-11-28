// Link program helpers and the Studio's FreeShow Scripture rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { parseFreeShowOutput, obsAuth, Stabiliser, boundsType } from "../apps/link/lib.mjs";
import * as c from "../site/assets/studio/core.js";

const verseOut = (over = {}) => ({ slide: { id: "temp", tempItems: [], customDynamicValues: { scripture_reference: "John 3:16", scripture_name: "King James Version",
  scripture_text: [["16", "For God so loved the world, that he gave his only begotten Son,"]], ...over } }, background: null });

test("FreeShow output: Scripture, nothing, and not understood", () => {
  assert.deepEqual(parseFreeShowOutput(verseOut()), { kind: "scripture", value: { ref: "John 3:16", text: "For God so loved the world, that he gave his only begotten Son,", version: "King James Version" } });
  const two = parseFreeShowOutput(verseOut({ scripture_text: [["1", "In the beginning"], ["2", "was the Word."]] }));
  assert.equal(two.value.text, "In the beginning was the Word.");
  assert.equal(parseFreeShowOutput(verseOut({ scripture_text: "John 3:16-18" })).value.text, "John 3:16-18", "reference slide (plain string)");
  assert.equal(parseFreeShowOutput(verseOut({ scripture_text: [["3", "<span style='color:red'>Jesus</span> answered &amp; said"]] })).value.text, "Jesus answered & said");
  for (const none of [null, undefined, "", { slide: null }, { slide: { id: "show123", layout: "a", index: 2 } }, { slide: { id: "temp" } }, { slide: { id: "temp", customDynamicValues: {} } }])
    assert.equal(parseFreeShowOutput(none).kind, "none", JSON.stringify(none));
  for (const bad of [42, "text", [1, 2], { slide: "x" }, verseOut({ scripture_text: 5 }), verseOut({ scripture_text: [["1", 2]] })])
    assert.equal(parseFreeShowOutput(bad).kind, "unknown", JSON.stringify(bad));
});

test("OBS WebSocket v5 authentication string", async () => {
  const b64sha = (s) => createHash("sha256").update(s).digest("base64");
  assert.equal(await obsAuth("supersecret", "lM1GncleQOaCu9lT1yeUZhFYnqhsLLP1G5lAGo3ixaI=", "+IxH4CnCiqpX1rM9scsNynZzbOe4KhDeYcTNS3PDaeY="),
    b64sha(b64sha("supersecret" + "lM1GncleQOaCu9lT1yeUZhFYnqhsLLP1G5lAGo3ixaI=") + "+IxH4CnCiqpX1rM9scsNynZzbOe4KhDeYcTNS3PDaeY="));
  assert.equal(boundsType("fill"), "OBS_BOUNDS_SCALE_OUTER"); assert.equal(boundsType("fit"), "OBS_BOUNDS_SCALE_INNER");
});

test("a new value must be read twice before it is sent; null on failure goes at once", () => {
  const s = new Stabiliser(), v = { ref: "A", text: "a" }, w = { ref: "B", text: "b" };
  assert.equal(s.push(v), undefined);
  assert.deepEqual(s.push(v), v);
  assert.equal(s.push(v), undefined, "not resent");
  assert.equal(s.push(w), undefined);
  assert.equal(s.push(v), undefined, "flicker back: nothing sent");
  assert.equal(s.push(w), undefined);
  assert.deepEqual(s.push(w), w);
  assert.equal(s.forceNull(), null);
  assert.equal(s.forceNull(), undefined, "null not repeated");
  assert.equal(s.push(null), undefined);
});

test("Studio: Follow shows FreeShow Scripture; null always takes it off; Follow off never shows it", () => {
  let s = c.emptyState();
  assert.equal(s.link.follow, true);
  let r = c.applyLinkScripture(s, { ref: "John 3:16", text: "For God so loved", version: "KJV" }); s = r.state;
  const it = s.items[c.LINK_ITEM];
  assert.equal(it.state, "on"); assert.equal(it.template, "freeshow_verse"); assert.equal(it.data.ref, "John 3:16"); assert.equal(s.order[0], c.LINK_ITEM);
  s = c.applyLinkScripture(s, null).state; assert.equal(s.items[c.LINK_ITEM].state, "off");
  s = c.applyOp(s, { t: "link", patch: { follow: false } }).state;
  s = c.applyLinkScripture(s, { ref: "Psalm 23:1", text: "The LORD is my shepherd", version: "KJV" }).state;
  assert.equal(s.items[c.LINK_ITEM].state, "off"); assert.equal(s.items[c.LINK_ITEM].data.ref, "Psalm 23:1");
  s = c.applyOp(s, { t: "take", id: c.LINK_ITEM }).state;
  s = c.applyLinkScripture(s, null).state;
  assert.equal(s.items[c.LINK_ITEM].state, "off", "fail safe even with Follow off");
  assert.equal(c.applyLinkScripture(c.emptyState(), null).state.items[c.LINK_ITEM], undefined, "null creates nothing");
});

test("link settings are validated", () => {
  const s = c.applyOp(c.emptyState(), { t: "link", patch: { follow: "yes", ndiSource: "  FreeShow NDI  ", ndiOn: true, camAuto: 1 } }).state;
  assert.equal(s.link.follow, true); assert.equal(s.link.ndiSource, "FreeShow NDI"); assert.equal(s.link.ndiOn, true); assert.equal(s.link.camAuto, false);
});

test("turning Follow on while FreeShow shows a verse puts it on air; not after FreeShow cleared it", () => {
  let s = c.applyOp(c.emptyState(), { t: "link", patch: { follow: false } }).state;
  s = c.applyLinkScripture(s, { ref: "Acts 10:38", text: "How God anointed Jesus", version: "KJV" }).state;
  assert.notEqual(s.items[c.LINK_ITEM].state, "on");
  const on = c.applyOp(s, { t: "link", patch: { follow: true } }).state;
  assert.equal(on.items[c.LINK_ITEM].state, "on");
  const cleared = c.applyLinkScripture(s, null).state;
  assert.notEqual(c.applyOp(cleared, { t: "link", patch: { follow: true } }).state.items[c.LINK_ITEM].state, "on");
});

test("the program's version matches apps/link/VERSION", async () => {
  const { readFileSync } = await import("node:fs");
  const file = readFileSync(new URL("../apps/link/VERSION", import.meta.url), "utf8").trim();
  const src = readFileSync(new URL("../apps/link/link.mjs", import.meta.url), "utf8");
  assert.equal(/const VERSION = "([^"]+)"/.exec(src)[1], file);
});
