// Browser end-to-end for the desk (Playwright) against `wrangler dev` with DEV_AUTH=local.
// Run with E2E_URL=http://localhost:8787 npm test (skipped otherwise, or when Playwright isn't installed).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const BASE = process.env.E2E_URL;
const OWNER = "owner@example.org";
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); } catch { /* not installed */ }
const skip = (!BASE && "set E2E_URL") || (!chromium && "Playwright not installed");

test("desk: drafts, reorder, one-screen hide, Shown before; screens get no emails or unshown graphics", { skip, timeout: 90000 }, async () => {
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, extraHTTPHeaders: { "X-Dev-Email": OWNER } });
    const desk = await ctx.newPage();
    const errors = []; desk.on("pageerror", (e) => errors.push(e.message));
    desk.on("dialog", (d) => d.accept());
    await desk.goto(`${BASE}/control`); await desk.waitForSelector("#d-conn.conn-ok");
    await desk.click("#d-clear-all"); await desk.waitForSelector('#d-onair:text("Nothing on air")');
    // start with an empty rundown
    while (await desk.locator("#d-rundown .rd-item").count()) {
      const n = await desk.locator("#d-rundown .rd-item").count();
      await desk.click("#d-rundown .rd-main >> nth=0"); await desk.click("#pane-0 .pe-del");
      await desk.waitForFunction((x) => document.querySelectorAll("#d-rundown .rd-item").length < x, n);
    }
    const links = await (await desk.request.get(`${BASE}/control/api/screens`)).json();
    const frames = [];
    const screen = async (o) => {
      const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
      p.on("websocket", (w) => w.on("framereceived", (f) => frames.push(f.payload)));
      await p.goto(BASE + links.screens.find((s) => s.output === o).path); return p;
    };
    const obs = await screen("obs"), fs = await screen("freeshow");
    const addT = async (num, field, value) => {
      await desk.fill("#d-search", num); await desk.click(".lib-item");
      await desk.waitForSelector(`#pane-0 .lib-num:text-is("#${num}")`);
      if (field) { await desk.fill(`#f0-${field}`, value); await desk.click("#pane-0 .pe-save"); await desk.waitForSelector("#pane-0 .pe-save:disabled"); }
    };
    const heading = (p) => p.locator(".g").first().innerText();
    const showing = (p, words) => p.waitForFunction((w) => [...document.querySelectorAll(".g:not(.out)")].some((g) => g.textContent.includes(w)), words);

    // typing on an on-air graphic changes nothing until Save
    await addT("1401", "text", "NOT SHOWN YET");
    await addT("501", "heading", "First words");
    await desk.click("#pane-0 .pe-show"); await showing(obs, "First words"); await showing(fs, "First words");
    await desk.fill("#f0-heading", "Half typ"); await desk.waitForTimeout(700);
    assert.match(await heading(obs), /First words/i); assert.equal(await desk.locator(".rd-draft").count(), 1);
    assert.match(await desk.locator("#pane-0 .pe-prev").innerText(), /Half typ/i, "the preview shows the draft");
    // opening another item and coming back keeps the draft
    await desk.click('.rd-main:has-text("Ticker")'); await desk.click('.rd-main:has-text("Announcement Card")');
    assert.equal(await desk.inputValue("#f0-heading"), "Half typ");
    // the page buttons and Send to don't send it either
    await desk.click("#pane-0 .send-stage"); await desk.waitForSelector('#pane-0 .send-stage[aria-pressed="true"]');
    await desk.keyboard.press("ArrowRight"); await desk.waitForTimeout(300);
    assert.match(await heading(obs), /First words/i);
    await desk.click("#pane-0 .pe-undo"); assert.equal(await desk.inputValue("#f0-heading"), "First words");
    await desk.fill("#f0-heading", "Finished words"); await desk.click("#pane-0 .pe-save"); await showing(obs, "Finished words");
    // the live typing switch
    await desk.check("#pane-0 .pe-live input"); await desk.fill("#f0-heading", "Typed live"); await showing(obs, "Typed live");
    await desk.uncheck("#pane-0 .pe-live input");

    // off OBS only
    await desk.click("#scr-obs .scr-off"); await obs.waitForFunction(() => !document.querySelector(".g:not(.out)"));
    await showing(fs, "Typed live"); await desk.waitForSelector('#scr-obs .scr-note:text("Nothing on OBS")', { timeout: 3000 });

    // reorder: keyboard (focus stays on the handle), drag, and Esc cancels a drag without touching the air
    await addT("702");
    const order = () => desk.$$eval("#d-rundown .rd-item b", (n) => n.map((x) => x.textContent));
    const orderIs = (want) => desk.waitForFunction((w) => JSON.stringify([...document.querySelectorAll("#d-rundown .rd-item b")].map((x) => x.textContent)) === w, JSON.stringify(want));
    const T = "Scrolling News Ticker", A = "Announcement Card", L = "Logo Watermark";
    assert.deepEqual(await order(), [T, A, L]);
    await desk.locator(".rd-grip").nth(2).focus();
    await desk.keyboard.press("ArrowUp"); await desk.keyboard.press("ArrowUp"); await orderIs([L, T, A]);
    await desk.waitForTimeout(300); assert.deepEqual(await order(), [L, T, A], "the server agrees");
    assert.match(await desk.evaluate(() => document.activeElement.getAttribute("aria-label")), /Move Logo Watermark/);
    // measured in one go: the rundown may redraw at any moment
    const mid = (n) => desk.evaluate((i) => { const r = document.querySelectorAll(".rd-grip")[i].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, n);
    const dragTo = async (from, to, dy) => { const p = await mid(from), q = await mid(to); await desk.mouse.move(...p); await desk.mouse.down(); await desk.mouse.move(q[0], q[1] + dy, { steps: 6 }); };
    await dragTo(0, 2, 15); await desk.waitForSelector(".drop-after"); await desk.mouse.up(); await orderIs([T, A, L]);
    assert.equal(await desk.evaluate(() => String(getSelection())), "", "dragging selects no text (selected text cancels the next drag)");
    await dragTo(2, 0, -15); await desk.waitForSelector(".drop-before"); await desk.keyboard.press("Escape"); await desk.mouse.up();
    await desk.waitForTimeout(300); assert.deepEqual(await order(), [T, A, L]); await showing(fs, "Typed live");
    await desk.reload(); await desk.waitForSelector(".rd-item"); assert.deepEqual(await order(), [T, A, L], "saved");

    // Shown before: after deleting it, put it back on every screen it was on
    await desk.click('.rd-main:has-text("Announcement Card")'); await desk.click("#pane-0 .pe-del");
    await fs.waitForFunction(() => !document.querySelector(".g:not(.out)"));
    await desk.click('[data-rdtab="shown"]');
    assert.equal(await desk.locator('.sh-item:has-text("Typed live")').count(), 1, "one entry, last words");
    await desk.click('.sh-item:has-text("Typed live") >> text="Show now"'); await showing(obs, "Typed live"); await showing(fs, "Typed live");

    const all = frames.map(String).join("\n");
    assert.ok(all.includes("First words"), "frames were captured");
    assert.ok(!all.includes("@"), "no email address reaches a screen"); assert.ok(!all.includes("NOT SHOWN YET"), "no unshown graphic reaches a screen");
    assert.deepEqual(errors, []);

    // 390 px: nothing scrolls sideways
    for (const tab of ["shown", "rundown"]) {
      await desk.click(`[data-rdtab="${tab}"]`); await desk.setViewportSize({ width: 390, height: 844 });
      assert.ok(await desk.evaluate(() => document.documentElement.scrollWidth <= innerWidth), tab);
    }
    await desk.click("#d-clear-all");
  } finally { await b.close(); }
});
