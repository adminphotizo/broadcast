#!/usr/bin/env node
// Frame renderer for the kit's scenes (Playwright + ffmpeg).
//   node tools/render.mjs --scene intro --out kit/media/X.webm [--w 1920 --h 1080 --fps 30 --alpha --query dark=1]
//   node tools/render.mjs --scene still --query kind=welcome --still kit/media/X.jpg [--scale 2]
//   node tools/render.mjs --scene corner --png kit/media/X.png --at 0 --w 800 --h 500
// Scenes are served over local HTTP (masks don't load from file://). Each frame: renderAt(t), two animation frames,
// then a screenshot with a transparent background.
import http from "node:http";
import { readFile, mkdir, rm, readdir } from "node:fs/promises";
import { extname, join, normalize, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
// Playwright may be installed globally (resolved through require) or in this project.
const { chromium } = createRequire(import.meta.url)("playwright");

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith("--")) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : true]);
  return acc;
}, []));
const W = Number(args.w || 1920), H = Number(args.h || 1080), FPS = Number(args.fps || 30), WORKERS = Number(args.workers || 4);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".woff2": "font/woff2", ".css": "text/css", ".jpg": "image/jpeg" };

const server = http.createServer(async (req, res) => {
  let p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
  if (p.startsWith("/assets/")) p = `/site${p}`; // Studio code refers to site assets as /assets/…
  try { res.writeHead(200, { "Content-Type": TYPES[extname(p)] || "application/octet-stream" }); res.end(await readFile(join(ROOT, p))); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/kit/scenes/${args.scene}.html?w=${W}&h=${H}${args.query ? `&${args.query}` : ""}`;

async function openPage(browser, scale = 1) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: scale });
  page.on("pageerror", (e) => { console.error("scene error:", e.message); process.exitCode = 1; });
  await page.goto(base);
  await page.waitForFunction(() => window.sceneReady === true, null, { timeout: 30000 });
  return page;
}
const frameAt = (page, t) => page.evaluate((t) => { window.renderAt(t); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }, t);
const run = (cmd, a) => { const r = spawnSync(cmd, a, { stdio: ["ignore", "inherit", "inherit"] }); if (r.status !== 0) throw new Error(`${cmd} failed`); };

try {
  if (args.still || args.png) {
    const browser = await chromium.launch();
    const page = await openPage(browser, Number(args.scale || 1));
    await frameAt(page, Number(args.at || 0));
    const out = join(ROOT, args.still || args.png);
    await mkdir(dirname(out), { recursive: true });
    if (args.still) await page.screenshot({ path: out, type: "jpeg", quality: 90 });
    else await page.screenshot({ path: out, omitBackground: true });
    await browser.close();
    console.log("wrote", args.still || args.png);
  } else {
    const probe = await chromium.launch();
    const p0 = await openPage(probe);
    const duration = await p0.evaluate(() => window.DURATION);
    await probe.close();
    const total = Math.round(duration * FPS);
    const dir = join(tmpdir(), `pfgm-frames-${args.scene}-${process.pid}`);
    await rm(dir, { recursive: true, force: true }); await mkdir(dir, { recursive: true });
    const started = Date.now();
    let done = 0;
    await Promise.all(Array.from({ length: WORKERS }, async (_, w) => {
      const browser = await chromium.launch();
      const page = await openPage(browser);
      for (let i = w; i < total; i += WORKERS) {
        await frameAt(page, i / FPS);
        await page.screenshot({ path: join(dir, `f${String(i).padStart(5, "0")}.png`), omitBackground: true });
        if (++done % 60 === 0) process.stdout.write(`  ${args.scene}: ${done}/${total} frames\n`);
      }
      await browser.close();
    }));
    console.log(`  ${args.scene}: ${total} frames in ${((Date.now() - started) / 1000).toFixed(0)} s`);
    const out = join(ROOT, args.out);
    await mkdir(dirname(out), { recursive: true });
    const common = ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", join(dir, "f%05d.png"), "-c:v", "libvpx-vp9", "-b:v", "0", "-row-mt", "1", "-deadline", "good", "-cpu-used", "2"];
    if (args.alpha) run("ffmpeg", [...common, "-crf", String(args.crf || 30), "-pix_fmt", "yuva420p", "-auto-alt-ref", "0", "-metadata:s:v:0", "alpha_mode=1", out]);
    else run("ffmpeg", [...common, "-crf", String(args.crf || 34), "-pix_fmt", "yuv420p", out]);
    if (args.poster) run("ffmpeg", ["-y", "-loglevel", "error", "-i", join(dir, `f${String(Math.min(total - 1, Math.round(Number(args.poster) * FPS))).padStart(5, "0")}.png`), "-vf", "scale=min(960\\,iw):-2", join(ROOT, args.out.replace(/\.webm$/, "-poster.png"))]);
    await rm(dir, { recursive: true, force: true });
    console.log("wrote", args.out);
  }
} finally {
  server.close();
}
