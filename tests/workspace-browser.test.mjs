// Browser test: search, guide and the OBS transition picker, by keyboard and at 390 px.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const BASE = process.env.E2E_URL, OWNER = "owner@example.org";
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); } catch { /* not installed */ }
const skip = (!BASE && "set E2E_URL") || (!chromium && "Playwright not installed");

test("search, guide and transition picker: keyboard only, 390 px, nothing on air by accident", { skip, timeout: 90000 }, async () => {
  const b = await chromium.launch();
  let link;
  try {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, extraHTTPHeaders: { "X-Dev-Email": OWNER } });
    ctx.setDefaultTimeout(9000);
    const p = await ctx.newPage(), errors = [];
    p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (/Content Security/.test(m.text())) errors.push(m.text()); });
    let answer = true; const asked = []; p.on("dialog", (d) => { asked.push(d.message()); return answer ? d.accept() : d.dismiss(); });
    await p.goto(`${BASE}/control`); await p.waitForSelector("#d-conn.conn-ok");
    await p.click("#d-clear-all"); await p.waitForSelector('#d-onair:text("Nothing on air")');
    while (await p.locator("#d-rundown .rd-item").count()) {
      const n = await p.locator("#d-rundown .rd-item").count();
      await p.click("#d-rundown .rd-main >> nth=0"); await p.click("#pane-0 .pe-del");
      await p.waitForFunction((x) => document.querySelectorAll("#d-rundown .rd-item").length < x, n);
    }
    const key = (k) => p.keyboard.press(k), onAir = (yes) => p.waitForSelector(`#d-onair:text("${yes ? "On air" : "Nothing on air"}")`);
    const search = async (q) => { await key("Control+k"); await p.waitForSelector("dialog.pal[open]"); await p.keyboard.type(q); };
    const top = () => p.locator('.pal-item[aria-selected="true"] b').innerText();

    // add a template, type into it and show it, without touching the mouse
    await search("announcement card"); assert.equal(await top(), "Announcement Card"); await key("Enter");
    await p.waitForSelector('#pane-0 .lib-num:text-is("#501")'); await p.waitForFunction(() => document.activeElement?.id === "pane-0");
    assert.equal(await p.locator("#d-onair").innerText(), "Nothing on air", "adding never shows");
    await p.focus("#f0-heading"); await key("Control+a"); await p.keyboard.type("Harvest supper");
    await key("Control+k"); await p.waitForSelector("dialog.pal[open]"); // also from inside a box
    await key("Escape"); await p.waitForSelector("dialog.pal", { state: "hidden" });
    assert.equal(await p.evaluate(() => document.activeElement.id), "f0-heading", "back where you were");
    await p.click("#pane-0 .pe-save"); await p.waitForSelector("#pane-0 .pe-save:disabled");
    await search("lower third"); await key("ArrowDown"); await key("ArrowUp"); await key("Enter");
    await p.waitForFunction(() => document.querySelectorAll("#d-rundown .rd-item").length === 2);
    await search("harvest"); assert.match(await top(), /Harvest supper/); await key("Enter");
    await p.waitForSelector('#pane-0 .lib-num:text-is("#501")'); await key("Space"); await onAir(true);

    // Esc and Space in the search or guide never reach what is on air
    await search("zzzz"); assert.match(await p.locator(".pal-list").innerText(), /Nothing found/); await key("Enter"); await key("Escape");
    await key("?"); await p.waitForSelector("dialog.guide[open]");
    await key("Escape"); await p.waitForSelector("dialog.guide", { state: "hidden" });
    await key("?"); await p.waitForSelector("dialog.guide[open]");
    await p.locator(".guide-part summary >> nth=1").focus(); await key("Space"); assert.equal(await p.locator(".guide-part[open]").count(), 2);
    await p.locator(".guide-tags .chip >> nth=4").focus(); await key("Enter"); assert.match(await p.locator(".guide-body").innerText(), /When something goes wrong/);
    await key("Escape"); await p.waitForTimeout(300);
    assert.equal(await p.locator("#d-onair").innerText(), "On air");
    // clearing asks first, and No means no
    answer = false; asked.length = 0; await search("clear all"); await key("Enter"); await p.waitForTimeout(300);
    assert.equal(asked.length, 1); assert.equal(await p.locator("#d-onair").innerText(), "On air");
    answer = true; await search("clear all"); await key("Enter"); await onAir(false);
    // going to a panel takes the focus with it
    await search("camera placement"); await key("Enter");
    assert.ok(await p.evaluate(() => document.activeElement.contains(document.querySelector("#d-cam"))));

    // the transition picker: grey without the link program, and with 1.0.0; a list with 1.1.0
    const why = () => p.locator("#obs-trans-why").innerText();
    assert.ok(await p.locator("#obs-trans").isDisabled()); assert.match(await why(), /Needs the link program/);
    const tok = await (await fetch(`${BASE}/control/api/link-token`, { method: "POST", headers: { Origin: BASE, "X-Dev-Email": OWNER } })).json();
    link = new WebSocket(BASE.replace(/^http/, "ws") + "/link/ws", { headers: { Authorization: `Bearer ${tok.token}` } });
    let sent = null; link.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === "snapshot") sent = m.state.link; };
    await new Promise((r, j) => { link.onopen = r; link.onerror = j; });
    const status = (o) => link.send(JSON.stringify({ t: "status", freeshow: "ok", obs: "ok", ...o }));
    status({ version: "1.0.0" });
    await p.waitForSelector('#obs-trans-why:has-text("1.1.0 or later")'); assert.ok(await p.locator("#obs-trans").isDisabled());
    const v11 = (transition) => status({ version: "1.1.0", transitions: ["Cut", "Fade", "Stinger"], transition });
    v11("Fade"); await p.waitForSelector("#obs-trans:not([disabled])"); assert.equal(await p.inputValue("#obs-trans"), "Fade");
    await p.selectOption("#obs-trans", "Stinger"); await p.waitForTimeout(400); assert.equal(sent.obsTransition, "Stinger");
    v11("Stinger"); await p.waitForSelector('.d-toast.ok:has-text("Stinger")'); assert.equal(await p.inputValue("#obs-trans"), "Stinger");
    v11("Cut"); await p.waitForFunction(() => document.querySelector("#obs-trans").value === "Cut"); // changed in OBS
    // a pick OBS doesn't take is not shown as if it worked
    await p.selectOption("#obs-trans", "Fade"); await p.waitForSelector('.d-toast.bad:has-text("Fade")'); assert.equal(await p.inputValue("#obs-trans"), "Cut");

    // 390 px: opened by touch, nothing sticks out
    await p.setViewportSize({ width: 390, height: 800 });
    const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("dialog[open], dialog[open] *, .desk-bar *, .scr-trans *")].every((e) => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= -1 && r.right <= innerWidth + 1); }));
    assert.ok(await fits(), "the desk fits");
    await p.click("#d-find"); await p.waitForSelector("dialog.pal[open]"); assert.ok(await fits(), "search fits"); await p.fill("#pal-in", "ticker");
    await p.click(".pal-item >> nth=0"); await p.waitForSelector("dialog.pal", { state: "hidden" });
    await p.click("#d-guide"); await p.waitForSelector("dialog.guide[open]"); assert.ok(await fits(), "guide fits");
    await p.click('.guide button:text-is("Close")');
    assert.deepEqual(errors, []);
  } finally { link?.close(); await b.close(); }
});
