// Browser end-to-end for scrolls, kit videos, YouTube and restoring, against `wrangler dev` with DEV_AUTH=local.
// Run with E2E_URL=http://localhost:8787 npm test. YouTube itself is replaced by a stand-in page that records what it was sent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const BASE = process.env.E2E_URL;
const OWNER = "owner@example.org";
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); } catch { /* not installed */ }
const skip = (!BASE && "set E2E_URL") || (!chromium && "Playwright not installed");
const YT = "https://www.youtube.com/watch?v=aqz-KE-bpKQ";

test("scrolls fill the bar; kit videos play; stings end; YouTube is muted in previews and never restarts by moving; restore", { skip, timeout: 150000 }, async () => {
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 1300 }, extraHTTPHeaders: { "X-Dev-Email": OWNER } });
    ctx.setDefaultTimeout(9000);
    const errors = [], calls = [];
    const player = (where) => (r) => { calls.push({ where, url: new URL(r.request().url()), referer: r.request().headers().referer || "" }); return r.fulfill({ contentType: "text/html", body: "<body style='background:#253'>player</body>" }); };
    await ctx.route("https://www.youtube-nocookie.com/**", player("preview"));
    const watch = (p) => { p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (/Content.Security|Refused/i.test(m.text())) errors.push(m.text()); }); };
    const desk = await ctx.newPage(); watch(desk); desk.on("dialog", (d) => d.accept());
    await desk.goto(`${BASE}/control`); await desk.waitForSelector("#d-conn.conn-ok");
    const clear = async () => { await desk.click("#d-clear-all"); await desk.waitForSelector('#d-onair:text("Nothing on air")'); };
    const empty = async () => {
      for (let n; (n = await desk.locator("#d-rundown .rd-item").count());) {
        await desk.click("#d-rundown .rd-main >> nth=0"); await desk.click("#pane-0 .pe-del");
        await desk.waitForFunction((x) => document.querySelectorAll("#d-rundown .rd-item").length < x, n);
      }
    };
    await clear(); await empty();
    const links = await (await desk.request.get(`${BASE}/control/api/screens`)).json();
    const path = (o) => BASE + links.screens.find((s) => s.output === o).path;
    const real = await b.newContext({ viewport: { width: 1920, height: 1080 } });
    await real.route("https://www.youtube-nocookie.com/**", player("screen"));
    const obs = await real.newPage(); watch(obs); await obs.goto(path("obs"));
    const add = async (num) => { await desk.fill("#d-search", num); await desk.click(".lib-item"); await desk.waitForSelector(`#pane-0 .lib-num:text-is("#${num}")`); };
    const showIt = () => desk.click("#pane-0 .pe-show");

    // ---- a three-word scroll fills the bar, all the time, at the right speed
    await add("1801"); await desk.fill('#pane-0 [data-key="text"]', "Welcome to church"); await showIt();
    await obs.waitForSelector(".tk-run span"); await obs.waitForTimeout(900);
    const bar = () => obs.evaluate(() => {
      const t = document.querySelector(".tk-track").getBoundingClientRect(), r = document.querySelector(".tk-run"), a = r.getAnimations()[0], d = a.effect.getTiming().duration;
      a.pause();
      const at = [0, 0.25, 0.5, 0.75, 0.9999].map((f) => { a.currentTime = d * f; const w = [...r.children].map((x) => x.getBoundingClientRect()); return [w[0].left - t.left, w.at(-1).right - t.right, Math.max(...w.slice(1).map((x, i) => x.left - w[i].right))]; });
      a.currentTime = 0; const x0 = r.children[0].getBoundingClientRect().left; a.currentTime = d - 0.001; const half = r.children[r.children.length / 2].getBoundingClientRect().left;
      a.play();
      return { at, join: Math.abs(half - x0), speed: r.offsetWidth / 2 / (d / 1000), copies: r.children.length / 2 };
    });
    const three = await bar();
    for (const [left, right, gap] of three.at) { assert.ok(left <= 41, `starts at the left: ${left}`); assert.ok(right >= -41, `reaches the right: ${right}`); assert.ok(gap <= 41, `no hole: ${gap}`); }
    assert.ok(three.join < 1.5, `the join does not show: ${three.join}`); assert.ok(Math.abs(three.speed - 60) < 1, `speed ${three.speed}`);
    await clear();

    // ---- kit videos play on the real page, see-through ones stay see-through, moving doesn't restart them
    await add("704"); await showIt(); await add("402"); await showIt();
    await obs.waitForFunction(() => document.querySelectorAll("video").length === 2 && [...document.querySelectorAll("video")].every((v) => v.currentTime > 0.4 && v.muted));
    assert.equal(await desk.locator("#pane-0 .pe-prev video").count(), 0, "the editor shows a still picture");
    await desk.waitForFunction(() => { const i = document.querySelector("#pane-0 .pe-prev img.kit-media"); return i?.complete && i.naturalWidth > 0; });
    const t0 = await obs.evaluate(() => { const v = document.querySelector(".g-kitLower video"); v.dataset.mine = "1"; return v.currentTime; });
    await desk.click("#pane-0 .mv-open"); await desk.click('#pane-0 .mv-screens [data-k="obs"]'); await desk.focus("#pane-0 .pe-prev"); await desk.keyboard.press("Shift+ArrowUp");
    await obs.waitForFunction(() => /-50px/.test(document.querySelector(".g-kitLower").parentElement.style.transform));
    assert.ok(await obs.evaluate((t) => { const v = document.querySelector(".g-kitLower video"); return v.dataset.mine === "1" && v.currentTime >= t; }, t0), "moving keeps the same video playing");
    await desk.click("#pane-0 .mv-open"); await desk.click("#scr-obs .scr-set-btn"); await desk.check('#scr-obs [data-set="reduceMotion"]');
    await obs.waitForFunction(() => [...document.querySelectorAll("video[loop]")].every((v) => v.paused));
    await desk.uncheck('#scr-obs [data-set="reduceMotion"]'); await obs.waitForFunction(() => [...document.querySelectorAll("video[loop]")].every((v) => !v.paused));
    // it really loops: jump near the end and see it come round
    await obs.evaluate(() => { const v = document.querySelector(".g-kitLogo video"); v.currentTime = v.duration - 0.4; });
    await obs.waitForFunction(() => { const v = document.querySelector(".g-kitLogo video"); return v.currentTime > 0.2 && v.currentTime < 5; });

    // ---- a sting plays once, over the rest, and comes off by itself; a page opened late doesn't play it
    await add("1002"); await showIt();
    await obs.waitForFunction(() => document.querySelector(".g-sting video")?.currentTime > 0.1);
    assert.ok(await obs.evaluate(() => { const z = (q) => Number(document.querySelector(q).parentElement.style.zIndex); return z(".g-sting") > z(".g-kitLower"); }));
    await obs.waitForTimeout(1300);
    const late = await real.newPage(); watch(late); await late.goto(path("obs")); await late.waitForSelector(".g-kitLower"); await late.waitForTimeout(300);
    assert.equal(await late.locator(".g-sting").count(), 0, "not replayed on a page that opens late"); await late.close();
    await desk.waitForSelector('#pane-0 .pe-state:text("Off")'); await obs.waitForFunction(() => !document.querySelector(".g-sting"));
    await clear();

    // ---- YouTube
    await add("1902"); await showIt(); await desk.waitForSelector('#d-toast:has-text("Paste a YouTube link")');
    assert.equal(await obs.locator("iframe").count(), 0);
    await desk.fill('#pane-0 [data-key="url"]', YT); await desk.check('#pane-0 [data-key="sound"]'); await showIt();
    await obs.waitForSelector("iframe.yt-player"); await desk.waitForTimeout(1200);
    const on = calls.filter((x) => x.where === "screen"), pre = calls.filter((x) => x.where === "preview");
    assert.equal(on.length, 1); assert.equal(on[0].url.searchParams.get("mute"), "0"); assert.equal(on[0].referer, `${BASE}/`, "YouTube gets the site's address and nothing more (never the screen key)");
    assert.ok(pre.length >= 1 && pre.every((x) => x.url.searchParams.get("mute") === "1"), "previews are muted");
    assert.equal(await desk.locator("#pane-0 .pe-prev iframe").count(), 0); assert.match(await desk.textContent("#pane-0 .yt-note"), /aqz-KE-bpKQ/);
    // a long address must not push the ✕ buttons out of the screen's list, or the page sideways
    for (const width of [1600, 390]) {
      await desk.setViewportSize({ width, height: 1300 }); await desk.waitForTimeout(250);
      assert.ok(await desk.evaluate(() => { const c = document.querySelector("#scr-obs").getBoundingClientRect(), x = [...document.querySelectorAll("#scr-obs .scr-off")]; return x.length === 1 && x.every((b) => b.getBoundingClientRect().right <= c.right) && document.documentElement.scrollWidth <= innerWidth; }), `fits at ${width}`);
    }
    await desk.setViewportSize({ width: 1600, height: 1300 });
    await desk.selectOption('#pane-0 [data-key="corner"]', "top-left"); await desk.fill('#pane-0 [data-key="size"]', "50"); await desk.click("#pane-0 .pe-save");
    await obs.waitForSelector(".yt-pip.corner-top-left"); await desk.click("#pane-0 .mv-open"); await desk.focus("#pane-0 .pe-prev"); await desk.keyboard.press("Shift+ArrowRight"); await obs.waitForTimeout(700);
    assert.equal(calls.filter((x) => x.where === "screen").length, 1, "corner, size and moving don't restart the video");
    assert.equal(await obs.evaluate(() => Math.round(document.querySelector(".yt-pip").getBoundingClientRect().width)), 960);
    await showIt(); await obs.waitForTimeout(700); assert.equal(calls.filter((x) => x.where === "screen").length, 2, "Show again restarts it");
    await desk.click("#pane-0 .mv-open"); await clear();

    // ---- saved copies: refused for operators and other sites, undo brings the rundown back
    const post = (p, headers) => desk.request.post(`${BASE}/control/api/backups/${p}/restore`, { headers: { Origin: BASE, ...headers } });
    assert.equal((await post("undo", { Origin: "https://evil.example" })).status(), 403);
    assert.equal((await post("nope")).status(), 400);
    const { backups, canRestore } = await (await desk.request.get(`${BASE}/control/api/backups`)).json(); assert.ok(canRestore);
    if (backups.length) {
      const n = await desk.locator("#d-rundown .rd-item").count(); assert.ok(n >= 5);
      const from = backups.find((x) => x.name !== "undo") || backups[0];
      assert.equal((await post(from.name)).status(), 200); await desk.waitForFunction((x) => document.querySelectorAll("#d-rundown .rd-item").length === x, from.count);
      assert.equal((await post("undo")).status(), 200); await desk.waitForFunction((x) => document.querySelectorAll("#d-rundown .rd-item").length === x, n);
    }
    assert.ok(await desk.locator("#d-copies-card").isVisible());
    await desk.setViewportSize({ width: 390, height: 844 }); await desk.waitForTimeout(300);
    assert.ok(await desk.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll at 390 px");
    await desk.setViewportSize({ width: 1600, height: 1300 }); await empty();
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
