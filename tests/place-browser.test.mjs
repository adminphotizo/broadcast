// Browser end-to-end for moving, layers and screen settings, against `wrangler dev` with DEV_AUTH=local.
// Run with E2E_URL=http://localhost:8787 npm test (skipped otherwise, or when Playwright isn't installed).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const BASE = process.env.E2E_URL;
const OWNER = "owner@example.org";
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); } catch { /* not installed */ }
const skip = (!BASE && "set E2E_URL") || (!chromium && "Playwright not installed");

test("move and resize: one screen only, one save per drag, no replayed entrance; layers; screen settings", { skip, timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 1300 }, extraHTTPHeaders: { "X-Dev-Email": OWNER } });
    ctx.setDefaultTimeout(8000);
    const desk = await ctx.newPage();
    const errors = [], sent = [];
    const watch = (p) => { p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (/Content.Security|Refused/i.test(m.text())) errors.push(m.text()); }); };
    watch(desk); desk.on("dialog", (d) => d.accept());
    desk.on("websocket", (w) => { if (w.url().endsWith("/control/ws")) w.on("framesent", (f) => sent.push({ at: Date.now(), m: JSON.parse(f.payload) })); });
    const ops = (t) => sent.filter((x) => x.m.op?.t === t), drags = () => sent.filter((x) => x.m.t === "drag");
    await desk.goto(`${BASE}/control`); await desk.waitForSelector("#d-conn.conn-ok");
    await desk.click("#d-clear-all"); await desk.waitForSelector('#d-onair:text("Nothing on air")');
    while (await desk.locator("#d-rundown .rd-item").count()) {
      const n = await desk.locator("#d-rundown .rd-item").count();
      await desk.click("#d-rundown .rd-main >> nth=0"); await desk.click("#pane-0 .pe-del");
      await desk.waitForFunction((x) => document.querySelectorAll("#d-rundown .rd-item").length < x, n);
    }
    const links = await (await desk.request.get(`${BASE}/control/api/screens`)).json();
    const screen = async (o) => { const p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); watch(p); await p.goto(BASE + links.screens.find((s) => s.output === o).path); return p; };
    const obs = await screen("obs"), fs = await screen("freeshow");
    const addT = async (num) => { await desk.fill("#d-search", num); await desk.click(".lib-item"); await desk.waitForSelector(`#pane-0 .lib-num:text-is("#${num}")`); };
    const rect = (p, sel) => p.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);
    const near = (a, e, msg, tol = 2) => assert.ok(Math.abs(a - e) <= tol, `${msg}: ${a} should be about ${e}`);

    await addT("401"); // name strap
    await desk.click('#pane-0 .send-all'); await desk.waitForSelector('#pane-0 .send-all[aria-pressed="true"]');
    await desk.click("#pane-0 .pe-show");
    for (const p of [obs, fs]) { await p.waitForSelector(".lt-plate"); await p.waitForTimeout(700); }
    await obs.evaluate(() => { document.querySelector(".g").dataset.mine = "1"; });
    const before = await rect(obs, ".lt-plate"), fsBefore = await rect(fs, ".lt-plate");

    // drag the whole graphic on OBS
    await desk.click("#pane-0 .mv-open"); await desk.waitForSelector("#pane-0 .pe-prev.moving");
    await desk.click('#pane-0 .mv-screens [data-k="obs"]');
    await desk.locator("#pane-0 .pe-prev").scrollIntoViewIfNeeded();
    const box = await rect(desk, "#pane-0 .pe-prev"), k = 1920 / box.w;
    const at = [box.x + box.w / 2, box.y + box.h / 2];
    const drag = async (dx, dy) => { await desk.mouse.move(...at); await desk.mouse.down(); for (let i = 1; i <= 20; i++) { await desk.mouse.move(at[0] + dx * i / 20, at[1] + dy * i / 20); await desk.waitForTimeout(12); } };
    await drag(40, -60); await desk.waitForTimeout(200);
    near((await rect(obs, ".lt-plate")).x, before.x + 40 * k, "OBS follows during the drag", 3);
    assert.equal(ops("place").length, 0, "nothing saved while dragging");
    await desk.waitForTimeout(2600); // held still for longer than a screen waits
    near((await rect(obs, ".lt-plate")).x, before.x + 40 * k, "a held graphic stays put", 3);
    await desk.mouse.up(); await desk.waitForTimeout(500);
    assert.equal(ops("place").length, 1, "one save per drag");
    const d = drags(); assert.ok(d.length >= 3); for (let i = 1; i < d.length - 1; i++) assert.ok(d[i].at - d[i - 1].at >= 45, "at most one drag message in 60 ms");
    const after = await rect(obs, ".lt-plate"); near(after.x, before.x + 40 * k, "saved x", 3); near(after.y, before.y - 60 * k, "saved y", 3);
    assert.deepEqual(await rect(fs, ".lt-plate"), fsBefore, "FreeShow is left alone");
    assert.equal(await obs.evaluate(() => document.querySelector(".g").dataset.mine), "1", "moved without redrawing");

    // Esc puts it back and keeps it on air
    await drag(-80, 0); await desk.keyboard.press("Escape"); await desk.mouse.up(); await desk.waitForTimeout(400);
    near((await rect(obs, ".lt-plate")).x, after.x, "Esc cancels"); assert.equal(ops("place").length, 1); assert.equal(ops("hide").length, 0);

    // arrow keys: several presses, one save; and they don't turn pages
    await desk.focus("#pane-0 .pe-prev"); for (let i = 0; i < 3; i++) await desk.keyboard.press("ArrowRight"); await desk.keyboard.press("Shift+ArrowDown");
    await desk.waitForTimeout(900); assert.equal(ops("place").length, 2); assert.equal(ops("step").length, 0);
    near((await rect(obs, ".lt-plate")).x, after.x + 30, "nudged x"); near((await rect(obs, ".lt-plate")).y, after.y + 50, "nudged y");

    // the name on its own, resized
    const title = await rect(obs, ".lt-title"), name = await rect(obs, ".lt-name");
    await desk.click('#pane-0 .mv-parts [data-k="name"]'); await desk.waitForSelector("#pane-0 .sel-part");
    await desk.focus("#pane-0 .mv-size input"); await desk.keyboard.press("ArrowRight"); await desk.keyboard.press("ArrowRight"); await desk.waitForTimeout(500);
    near((await rect(obs, ".lt-name")).h, name.h * 1.1, "name 110%"); assert.deepEqual(await rect(obs, ".lt-title"), title, "the title stays");
    assert.deepEqual(await rect(fs, ".lt-plate"), fsBefore);

    // reload keeps it; reset everything puts it back
    await obs.reload(); await obs.waitForSelector(".lt-plate"); await obs.waitForTimeout(700); near((await rect(obs, ".lt-name")).h, name.h * 1.1, "after a reload");
    await desk.click("#pane-0 .mv-reset-all"); await desk.waitForTimeout(400); near((await rect(obs, ".lt-plate")).x, before.x, "reset");

    // layers
    await addT("702"); await desk.click("#pane-0 .send-obs"); await desk.waitForTimeout(200);
    if (await desk.getAttribute("#pane-0 .send-obs", "aria-pressed") !== "true") await desk.click("#pane-0 .send-obs");
    await desk.click("#pane-0 .pe-show"); await obs.waitForSelector(".g-bug");
    const z = (q) => obs.evaluate((s) => Number(document.querySelector(s).closest(".place").style.zIndex), q);
    assert.ok(await z(".g-bug") > await z(".g-strap"));
    await desk.click('#pane-0 .mv-screens [data-k="obs"]'); await desk.click("#pane-0 .mv-lay >> nth=0 >> .mv-back"); await desk.waitForTimeout(400);
    assert.ok(await z(".g-bug") < await z(".g-strap"), "sent back"); await desk.click("#pane-0 .mv-usual"); await desk.waitForTimeout(400); assert.ok(await z(".g-bug") > await z(".g-strap"));

    // 390 px with everything open: nothing sideways, and the preview still fits its box
    await desk.click("#scr-obs .scr-set-btn"); await desk.setViewportSize({ width: 390, height: 844 }); await desk.waitForTimeout(300);
    assert.ok(await desk.isVisible("#pane-0 .mv-lay")); assert.ok(await desk.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "390 px, all open");
    near((await rect(desk, "#pane-0 .pe-prev-stage")).w, (await rect(desk, "#pane-0 .pe-prev")).w, "preview fits", 3);
    await desk.setViewportSize({ width: 1600, height: 1300 }); await desk.click("#scr-obs .scr-set-btn");

    // screen settings
    await desk.click("#scr-freeshow .scr-set-btn"); assert.equal(await desk.locator("#set-obs [data-set=solid]").count(), 0, "OBS has no solid background");
    await desk.check("#set-freeshow [data-set=solid]"); await fs.waitForSelector("body.solid");
    assert.equal(await obs.evaluate(() => getComputedStyle(document.body).backgroundColor), "rgba(0, 0, 0, 0)", "OBS stays see-through");
    await desk.selectOption("#set-freeshow [data-set=safeArea]", "5"); await fs.waitForTimeout(400); near((await rect(fs, ".lt-plate")).w, fsBefore.w * 0.9, "safe margin");
    await desk.uncheck("#set-freeshow [data-set=enabled]"); await fs.waitForFunction(() => !document.querySelector(".g:not(.out)")); assert.ok(await obs.$(".lt-plate"));
    await desk.check("#set-freeshow [data-set=enabled]"); await fs.waitForSelector(".g:not(.out) .lt-plate");
    await desk.uncheck("#set-freeshow [data-set=solid]"); await desk.selectOption("#set-freeshow [data-set=safeArea]", "0");
    await desk.click("#d-clear-all"); await obs.waitForFunction(() => !document.querySelector(".g"));

    // a camera frame: its windows land exactly where the cameras are put, and it only jumps when let go
    await addT("81"); await desk.click("#pane-0 .pe-show"); await obs.waitForSelector(".fr-svg"); await obs.waitForTimeout(700);
    assert.equal(await desk.locator("#pane-0 .mv-parts").count(), 0, "frames have no parts");
    await desk.locator("#pane-0 .pe-prev").scrollIntoViewIfNeeded(); const fb = await rect(desk, "#pane-0 .pe-prev"); at[0] = fb.x + fb.w / 2; at[1] = fb.y + fb.h / 2;
    const n0 = drags().length, still = await rect(obs, ".fr-svg");
    await drag(30, 20); await desk.waitForTimeout(150); assert.deepEqual(await rect(obs, ".fr-svg"), still, "waits for the cameras");
    await desk.mouse.up(); await desk.waitForTimeout(300); assert.ok(drags().length > n0);
    await desk.focus("#pane-0 .mv-size input"); for (let i = 0; i < 6; i++) await desk.keyboard.press("ArrowLeft"); await desk.waitForTimeout(500);
    const item = await desk.evaluate(() => [...document.querySelectorAll("#pane-0 .obs-table tbody tr")].map((r) => [...r.querySelectorAll("td.mono")].map((x) => Number(x.textContent))));
    const holes = await obs.evaluate(() => { // the windows as drawn: the panel's sub-paths after the outer rectangle
      const p = document.querySelector(".fr-panel"), m = p.getScreenCTM();
      return p.getAttribute("d").split("M").slice(2).map((d) => { const q = document.createElementNS("http://www.w3.org/2000/svg", "path"); q.setAttribute("d", `M${d}`); p.parentNode.append(q); const r = q.getBBox(); q.remove(); return [m.a * r.x + m.e, m.d * r.y + m.f, m.a * r.width, m.d * r.height]; });
    });
    assert.ok(item.length && holes.length >= item.length);
    item.forEach((w, i) => w.forEach((v, j) => near(holes[i][j], v, `window ${i} ${"xywh"[j]}`, 1.5)));

    assert.deepEqual(errors, []);
    await desk.setViewportSize({ width: 390, height: 844 });
    assert.ok(await desk.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "390 px: nothing sideways");
    await desk.click("#d-clear-all");
  } finally { await b.close(); }
});
