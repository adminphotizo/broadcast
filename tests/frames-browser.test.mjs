// Browser end-to-end for camera frames (Playwright) against `wrangler dev` with DEV_AUTH=local.
// Run with E2E_URL=http://localhost:8787 npm test (skipped otherwise, or when Playwright isn't installed).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { frameGeometry, frameSample, FRAME_BY_ID } from "../site/assets/studio/frames.js";

const BASE = process.env.E2E_URL;
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); } catch { /* not installed */ }
const skip = (!BASE && "set E2E_URL") || (!chromium && "Playwright not installed");

test("quad frame: see-through windows, opaque panel, and the editor lists 4 OBS positions", { skip }, async () => {
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, extraHTTPHeaders: { "X-Dev-Email": "owner@example.org" } });
    const desk = await ctx.newPage();
    await desk.goto(`${BASE}/control`, { waitUntil: "networkidle" });
    await desk.waitForSelector("#d-conn.conn-ok");
    await desk.click("#d-clear-all").catch(() => {}); // the confirm dialog is dismissed by default: harmless
    const links = await (await desk.request.get(`${BASE}/control/api/screens`)).json();
    const obs = await b.newPage({ viewport: { width: 1920, height: 1080 } });
    await obs.goto(BASE + links.screens.find((s) => s.output === "obs").path);
    await desk.fill("#d-search", "239");
    await desk.click('.lib-item:has-text("Quad Multi-Camera")');
    await desk.waitForSelector("#pane-0 .obs-table tbody tr");
    const rows = await desk.$$eval("#pane-0 .obs-table tbody tr", (trs) => trs.map((tr) => [...tr.querySelectorAll("td")].slice(1, 6).map((td) => td.textContent)));
    const g = frameGeometry("quad", frameSample(FRAME_BY_ID.quad)).windows;
    assert.deepEqual(rows, g.map((w) => [w.source, String(w.x), String(w.y), String(w.w), String(w.h)]));
    await desk.click("#pane-0 .pe-show");
    await obs.waitForSelector(".g-frame .fr-panel");
    await obs.waitForTimeout(900); // fade-in
    const shot = await obs.screenshot({ omitBackground: true });
    // read pixels on a blank page (the screen page's CSP rightly blocks data: images)
    const scratch = await b.newPage();
    const alpha = await scratch.evaluate(async ([png, pts]) => {
      const img = new Image(); img.src = `data:image/png;base64,${png}`; await img.decode();
      const c = new OffscreenCanvas(1920, 1080).getContext("2d"); c.drawImage(img, 0, 0);
      return pts.map(([x, y]) => c.getImageData(x, y, 1, 1).data[3]);
    }, [shot.toString("base64"), [...g.map((w) => [w.x + w.w / 2, w.y + w.h / 2]), [20, 540], [960, g[0].y + g[0].h + 12]]]);
    assert.deepEqual(alpha.slice(0, 4), [0, 0, 0, 0], "windows are see-through");
    assert.equal(alpha[4], 255, "panel at the edge is opaque");
    assert.equal(alpha[5], 255, "panel in the gap is opaque");
    await desk.click("#pane-0 .pe-del").catch(() => {});
  } finally { await b.close(); }
});
