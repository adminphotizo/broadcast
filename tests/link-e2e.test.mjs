// Link program end to end, against `wrangler dev` (E2E_URL) with a fake FreeShow API and a fake OBS WebSocket server.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { frameGeometry, frameSample, FRAME_BY_ID } from "../site/assets/studio/frames.js";

const BASE = process.env.E2E_URL;
const skip = !BASE && "set E2E_URL to run against wrangler dev";
const OWNER = "owner@example.org";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, what = "condition") {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await fn(); if (v) return v; await wait(50); }
  throw new Error(`timed out waiting for ${what}`);
}

// ---------------------------------------------------------------- fake FreeShow (REST, port picked by the OS)
function fakeFreeShow() {
  const fs = { mode: "verse", verse: { ref: "John 3:16", text: "For God so loved the world" }, calls: 0 };
  fs.server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      fs.calls++;
      if (req.headers.authorization !== "Bearer fs-pass") { res.writeHead(401); res.end('{"status":401}'); return; }
      if (JSON.parse(body || "{}").action !== "get_output") { res.writeHead(204); res.end(); return; }
      if (fs.mode === "garbage") { res.writeHead(200, { "Content-Type": "application/json" }); res.end("[1,2,3]"); return; }
      if (fs.mode === "song") { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ slide: { id: "abc", index: 1 } })); return; }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ slide: { id: "temp", customDynamicValues: { scripture_reference: fs.verse.ref, scripture_name: "KJV", scripture_text: [["1", fs.verse.text]] } } }));
    });
  });
  return new Promise((r) => fs.server.listen(0, "127.0.0.1", () => { fs.url = `http://127.0.0.1:${fs.server.address().port}`; r(fs); }));
}

// ---------------------------------------------------------------- fake OBS WebSocket v5
function fakeObs(password) {
  const { WebSocketServer } = createRequire(import.meta.url)("ws");
  const scenes = { Live: ["Camera 1", "Camera 2", "Camera 3", "Camera 4", "Slides", "Guest", "FreeShow NDI"], "Starting Soon": ["FreeShow NDI"], Ending: [] };
  const ids = {}; let n = 0;
  for (const [sc, items] of Object.entries(scenes)) for (const it of items) ids[`${sc}|${it}`] = ++n;
  const o = { calls: [], authed: false, program: "Live", ids, transition: "Fade" };
  o.wss = new WebSocketServer({ port: 0, host: "127.0.0.1" });
  const salt = randomBytes(16).toString("base64"), challenge = randomBytes(16).toString("base64");
  const b64sha = (s) => createHash("sha256").update(s).digest("base64");
  o.wss.on("connection", (ws) => {
    ws.send(JSON.stringify({ op: 0, d: { obsWebSocketVersion: "5.5.0", rpcVersion: 1, authentication: { salt, challenge } } }));
    ws.on("message", (raw) => {
      const m = JSON.parse(raw);
      if (m.op === 1) {
        if (m.d.authentication !== b64sha(b64sha(password + salt) + challenge)) { ws.close(4009, "Authentication failed"); return; }
        o.authed = true; o.subs = m.d.eventSubscriptions;
        ws.send(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }));
        return;
      }
      if (m.op !== 6) return;
      const { requestType: t, requestId, requestData: d } = m.d;
      o.calls.push({ t, d });
      const reply = (ok, responseData) => ws.send(JSON.stringify({ op: 7, d: { requestType: t, requestId, requestStatus: { result: ok, code: ok ? 100 : 600 }, responseData } }));
      if (t === "GetSceneList") return reply(true, { scenes: Object.keys(scenes).map((sceneName) => ({ sceneName })) });
      if (t === "GetCurrentProgramScene") return reply(true, { currentProgramSceneName: o.program, sceneName: o.program });
      if (t === "GetVideoSettings") return reply(true, { baseWidth: 1920, baseHeight: 1080 });
      if (t === "GetSceneItemId") { const id = ids[`${d.sceneName}|${d.sourceName}`]; return id ? reply(true, { sceneItemId: id }) : reply(false); }
      if (t === "SetSceneItemEnabled" || t === "SetSceneItemTransform") return reply(true, {});
      if (t === "GetSceneTransitionList") return reply(true, { currentSceneTransitionName: o.transition, transitions: ["Cut", "Fade", "Stinger"].map((transitionName) => ({ transitionName })) });
      if (t === "SetCurrentSceneTransition") { reply(true, {}); o.setTransition(d.transitionName); return; }
      reply(false);
    });
    ws.on("close", () => { if (o.ws === ws) o.ws = null; });
    o.ws = ws;
  });
  // as when someone changes it in OBS itself
  o.setTransition = (name) => { o.transition = name; o.ws?.send(JSON.stringify({ op: 5, d: { eventType: "CurrentSceneTransitionChanged", eventIntent: 1 << 4, eventData: { transitionName: name } } })); };
  return new Promise((r) => o.wss.on("listening", () => { o.url = `ws://127.0.0.1:${o.wss.address().port}`; r(o); }));
}

// ---------------------------------------------------------------- desk connection (owner)
async function desk() {
  const ws = new WebSocket(BASE.replace(/^http/, "ws") + "/control/ws", { headers: { Origin: BASE, "X-Dev-Email": OWNER } });
  const d = { ws, state: null, link: null, ref: 0, acks: new Map() };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === "snapshot") { d.state = m.state; if (m.linkstatus) d.link = m.linkstatus; }
    if (m.t === "linkstatus") d.link = m;
    if (m.t === "ack" || m.t === "error") d.acks.get(m.ref)?.(m);
  };
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  d.op = (op) => new Promise((r) => { const ref = ++d.ref; d.acks.set(ref, r); ws.send(JSON.stringify({ t: "op", ref, op })); });
  await until(() => d.state, 3000, "snapshot");
  return d;
}

test("link program: Scripture, fail safe, Follow, NDI, camera placement, watchdog", { skip, timeout: 120000 }, async () => {
  // a fresh link token
  const tok = await (await fetch(`${BASE}/control/api/link-token`, { method: "POST", headers: { Origin: BASE, "X-Dev-Email": OWNER } })).json();
  assert.match(tok.token, /^pfl_[0-9a-f]{64}$/);
  // a wrong token is refused
  await assert.rejects(new Promise((r, j) => { const w = new WebSocket(BASE.replace(/^http/, "ws") + "/link/ws", { headers: { Authorization: "Bearer pfl_wrong_wrong_wrong_wrong" } }); w.onopen = r; w.onerror = j; }));

  const fs = await fakeFreeShow(), obs = await fakeObs("obs-pass"), d = await desk();
  await d.op({ t: "link", patch: { follow: true, camAuto: false, ndiSource: "", ndiOn: false } });
  await d.op({ t: "clear", output: "all" });
  const dir = mkdtempSync(join(tmpdir(), "pfl-"));
  writeFileSync(join(dir, "config.json"), JSON.stringify({ studio: BASE, token: tok.token, freeshow: fs.url, freeshowPassword: "fs-pass", obs: obs.url, obsPassword: "obs-pass" }));
  // LINK_BIN=path tests a compiled binary (bun build --compile) instead of the source
  const linkArgs = ["--config", join(dir, "config.json"), "--poll-ms", "100"];
  const start = () => process.env.LINK_BIN ? spawn(process.env.LINK_BIN, linkArgs, { stdio: ["ignore", "pipe", "pipe"] })
    : spawn(process.execPath, ["apps/link/link.mjs", ...linkArgs], { stdio: ["ignore", "pipe", "pipe"] });
  let link = start();
  let out = ""; link.stdout.on("data", (b) => (out += b)); link.stderr.on("data", (b) => (out += b));
  const item = () => d.state.items["freeshow-scripture"];
  try {
    // connected and healthy
    await until(() => d.link?.connected && d.link.freeshow === "ok" && d.link.obs === "ok", 10000, "link status ok");
    assert.ok(obs.authed, "OBS password handshake"); assert.equal(obs.subs, (1 << 2) | (1 << 4), "subscribed to Scenes and Transitions events");
    // Scripture follows FreeShow
    await until(() => item()?.state === "on" && item().data.text === "For God so loved the world", 5000, "Scripture on air");
    fs.verse = { ref: "Psalm 23:1", text: "The LORD is my shepherd" };
    await until(() => item()?.data.ref === "Psalm 23:1", 5000, "next verse");
    // a song (no Scripture) takes it off
    fs.mode = "song"; await until(() => item()?.state === "off", 5000, "off with a song");
    // fail safe: an answer that isn't understood takes it off and is reported
    fs.mode = "verse"; await until(() => item()?.state === "on", 5000, "back on");
    fs.mode = "garbage"; await until(() => item()?.state === "off" && d.link.freeshow === "not-understood", 5000, "fail safe");
    // Follow off: data updates, nothing goes on air by itself
    await d.op({ t: "link", patch: { follow: false } });
    fs.mode = "verse"; fs.verse = { ref: "Acts 10:38", text: "How God anointed Jesus" };
    await until(() => item()?.data.ref === "Acts 10:38", 5000, "data with Follow off");
    await wait(600); assert.equal(item().state, "off");
    await d.op({ t: "link", patch: { follow: true } });
    await until(() => item()?.state === "on", 5000, "Follow on again");
    // NDI switch: the source is enabled in every scene that has it
    obs.calls.length = 0;
    await d.op({ t: "link", patch: { ndiSource: "FreeShow NDI", ndiOn: true } });
    await until(() => obs.calls.filter((c) => c.t === "SetSceneItemEnabled" && c.d.sceneItemEnabled === true).length >= 2, 5000, "NDI on");
    const ndi = obs.calls.filter((c) => c.t === "SetSceneItemEnabled");
    assert.deepEqual(ndi.map((c) => c.d.sceneName).sort(), ["Live", "Starting Soon"]);
    assert.deepEqual(ndi.map((c) => c.d.sceneItemId).sort(), [obs.ids["Live|FreeShow NDI"], obs.ids["Starting Soon|FreeShow NDI"]].sort());
    // automatic placement off: OBS untouched by camera placement
    obs.calls.length = 0;
    const q = await d.op({ t: "add", template: "frame_quad" });
    await d.op({ t: "take", id: q.id });
    await wait(800);
    assert.equal(obs.calls.filter((c) => c.t === "SetSceneItemTransform").length, 0, "never touches OBS when off");
    // switched on: Camera 1–4 go exactly to the editor's OBS positions
    await d.op({ t: "link", patch: { camAuto: true } });
    const g = frameGeometry("quad", frameSample(FRAME_BY_ID.quad)).windows;
    const placedAt = () => Object.fromEntries(obs.calls.filter((c) => c.t === "SetSceneItemTransform").map((c) => [c.d.sceneItemId, c.d.sceneItemTransform]));
    await until(() => Object.keys(placedAt()).length >= 4, 5000, "quad placement");
    g.forEach((w, i) => {
      const t = placedAt()[obs.ids[`Live|Camera ${i + 1}`]];
      assert.deepEqual([t.positionX, t.positionY, t.boundsWidth, t.boundsHeight], [w.x, w.y, w.w, w.h], `Camera ${i + 1}`);
      assert.equal(t.boundsType, "OBS_BOUNDS_SCALE_OUTER"); assert.equal(t.alignment, 5); assert.equal(t.cropToBounds, true);
    });
    const hidden = obs.calls.filter((c) => c.t === "SetSceneItemEnabled" && !c.d.sceneItemEnabled).map((c) => c.d.sceneItemId);
    assert.ok(hidden.includes(obs.ids["Live|Slides"]) && hidden.includes(obs.ids["Live|Guest"]));
    // hiding the frame: Camera 1 back to full screen, the others hidden
    obs.calls.length = 0;
    await d.op({ t: "hide", id: q.id });
    await until(() => placedAt()[obs.ids["Live|Camera 1"]], 5000, "Camera 1 restored");
    const c1 = placedAt()[obs.ids["Live|Camera 1"]];
    assert.deepEqual([c1.positionX, c1.positionY, c1.boundsWidth, c1.boundsHeight], [0, 0, 1920, 1080]);
    const off = obs.calls.filter((c) => c.t === "SetSceneItemEnabled" && !c.d.sceneItemEnabled).map((c) => c.d.sceneItemId);
    for (const k of [2, 3, 4]) assert.ok(off.includes(obs.ids[`Live|Camera ${k}`]), `Camera ${k} hidden`);
    await d.op({ t: "link", patch: { camAuto: false, ndiSource: "", ndiOn: false } });
    await d.op({ t: "delete", id: q.id });
    // the transition picker: OBS's own list, a pick is used once, and a change made in OBS stays
    const sets = () => obs.calls.filter((c) => c.t === "SetCurrentSceneTransition").map((c) => c.d.transitionName);
    await until(() => d.link.transition === "Fade", 5000, "transition list");
    assert.deepEqual(d.link.transitions, ["Cut", "Fade", "Stinger"]);
    obs.calls.length = 0;
    await d.op({ t: "link", patch: { obsTransition: "Stinger" } });
    await until(() => d.link.transition === "Stinger", 5000, "picked");
    obs.setTransition("Cut");
    await until(() => d.link.transition === "Cut", 5000, "changed in OBS, shown in Control");
    await d.op({ t: "link", patch: { ndiOn: false } }); // any other change
    obs.ws.close(); // OBS restarts
    await until(() => d.link.obs === "unreachable" && !d.link.transitions, 5000, "greyed out without OBS");
    await until(() => d.link.obs === "ok" && d.link.transition === "Cut", 8000, "OBS back");
    await wait(400);
    assert.deepEqual(sets(), ["Stinger"], "one pick, set once"); assert.equal(obs.transition, "Cut");
    // the link program crashes (no goodbye): the Studio's watchdog takes Scripture off within 10 s
    await until(() => item()?.state === "on", 5000, "on before crash");
    link.kill("SIGKILL");
    const t0 = Date.now();
    await until(() => item()?.state === "off", 15000, "watchdog");
    assert.ok(Date.now() - t0 <= 13500, `watchdog took ${Date.now() - t0} ms`);
    assert.equal(d.link.connected, false);
  } catch (e) {
    console.error(out.slice(-2000));
    throw e;
  } finally {
    link.kill("SIGKILL");
    d.ws.close(); fs.server.close(); obs.wss.close();
  }
});

test("link 1.0.0 still works: its status is accepted, with no transition list", { skip, timeout: 20000 }, async () => {
  const tok = await (await fetch(`${BASE}/control/api/link-token`, { method: "POST", headers: { Origin: BASE, "X-Dev-Email": OWNER } })).json();
  const d = await desk();
  const w = new WebSocket(BASE.replace(/^http/, "ws") + "/link/ws", { headers: { Authorization: `Bearer ${tok.token}` } });
  try {
    await new Promise((r, j) => { w.onopen = r; w.onerror = j; });
    w.send(JSON.stringify({ t: "status", freeshow: "ok", obs: "ok", obsDetail: "", version: "1.0.0" }));
    await until(() => d.link?.version === "1.0.0", 5000, "status");
    assert.equal(d.link.obs, "ok"); assert.equal(d.link.transitions, undefined);
    // a damaged list is trimmed, never passed on
    w.send(JSON.stringify({ t: "status", freeshow: "ok", obs: "ok", version: "1.1.0", transitions: ["Fade", 5, "", "x".repeat(101)], transition: {} }));
    await until(() => d.link?.version === "1.1.0", 5000, "status 1.1.0");
    assert.deepEqual([d.link.transitions, d.link.transition], [["Fade"], ""]);
  } finally { w.close(); d.ws.close(); }
});
