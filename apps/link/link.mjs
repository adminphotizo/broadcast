#!/usr/bin/env node
// Photizo Broadcast Studio · link program. Runs on the FreeShow/OBS computer (Windows, Mac or Linux).
//   FreeShow → Studio: Scripture shown in FreeShow goes to the Studio (Follow mode shows/hides it on the stream).
//   Studio → OBS: the NDI switch, the scene transition picked in Control, and automatic camera placement for camera frames (only when switched on in Control).
// Usage: photizo-link            (first run asks for its settings)
//        photizo-link --setup    (change settings)        photizo-link --version
// Fail safe: if FreeShow can't be reached or isn't understood, nothing goes to air; if this program stops, the
// Studio takes the Scripture off within 10 seconds.
import { readFileSync, writeFileSync, mkdirSync, chmodSync, existsSync } from "node:fs";
import { homedir, platform } from "node:os";
import { join, dirname } from "node:path";
import { createInterface } from "node:readline/promises";
import { camPlan, normaliseState } from "../../site/assets/studio/core.js";
import { parseFreeShowOutput, obsAuth, Stabiliser, boundsType, TransitionPicks } from "./lib.mjs";

const VERSION = "1.1.0";
const args = process.argv.slice(2);
if (args.includes("--version")) { console.log(`photizo-link ${VERSION}`); process.exit(0); }
const argVal = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const POLL_MS = Number(argVal("--poll-ms")) || 330;

// ---------------------------------------------------------------- settings (readable by this user only)
const CONFIG = argVal("--config") || (platform() === "win32"
  ? join(process.env.APPDATA || join(homedir(), "AppData", "Roaming"), "PhotizoLink", "config.json")
  : join(homedir(), ".photizo-link.json"));
const DEFAULTS = { studio: "https://broadcast.photizofiregm.org", token: "", freeshow: "http://localhost:5506", freeshowPassword: "", obs: "ws://localhost:4455", obsPassword: "" };

function loadConfig() {
  try { return { ...DEFAULTS, ...JSON.parse(readFileSync(CONFIG, "utf8")) }; } catch { return null; }
}
function saveConfig(c) {
  mkdirSync(dirname(CONFIG), { recursive: true });
  writeFileSync(CONFIG, JSON.stringify(c, null, 2), { mode: 0o600 });
  try { chmodSync(CONFIG, 0o600); } catch { /* Windows: the file is already in the user's own profile */ }
}
async function setup(current) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ask = async (q, def, secret = false) => {
    const shown = secret && def ? " [saved, press Enter to keep]" : def ? ` [${def}]` : "";
    const a = (await rl.question(`${q}${shown}: `)).trim();
    return a || def;
  };
  console.log("\nPhotizo link · settings (saved to " + CONFIG + ")\n");
  const c = { ...DEFAULTS, ...current };
  c.studio = (await ask("Studio address", c.studio)).replace(/\/+$/, "");
  c.token = await ask("Link token (from Control › FreeShow link › Make a link token)", c.token, true);
  c.freeshow = (await ask("FreeShow API address (FreeShow › Settings › Connection › API, port 5506)", c.freeshow)).replace(/\/+$/, "");
  c.freeshowPassword = await ask("FreeShow API password (leave empty if none)", c.freeshowPassword, true);
  c.obs = await ask("OBS WebSocket address (OBS › Tools › WebSocket Server Settings, port 4455; type off to skip OBS)", c.obs);
  if (c.obs !== "off") c.obsPassword = await ask("OBS WebSocket password", c.obsPassword, true);
  rl.close();
  saveConfig(c);
  console.log("Saved.\n");
  return c;
}

let cfg = loadConfig();
if (!cfg || !cfg.token || args.includes("--setup")) {
  if (!process.stdin.isTTY && !cfg) { console.error(`No settings at ${CONFIG}. Run with --setup.`); process.exit(2); }
  cfg = await setup(cfg || {});
}

const log = (...a) => console.log(new Date().toLocaleTimeString("en-GB"), ...a);
const status = { freeshow: "starting", obs: cfg.obs === "off" ? "off" : "starting", obsDetail: "", version: VERSION };

// ---------------------------------------------------------------- Studio connection
let studio = null, studioTries = 0, state = null, lastStatusSent = "";
function sendStudio(msg) { if (studio?.readyState === 1) studio.send(JSON.stringify(msg)); }
function sendStatus(force = false) {
  const k = JSON.stringify(status);
  if (force || k !== lastStatusSent) { lastStatusSent = k; sendStudio({ t: "status", ...status }); }
}
function connectStudio() {
  const url = `${cfg.studio.replace(/^http/, "ws")}/link/ws`;
  studio = new WebSocket(url, { headers: { Authorization: `Bearer ${cfg.token}` } });
  studio.onopen = () => { studioTries = 0; log("Connected to the Studio."); sendStatus(true); if (stab.sent !== undefined) sendStudio({ t: "scripture", value: JSON.parse(stab.sent) }); };
  studio.onmessage = (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.t === "snapshot") { state = normaliseState(m.state); onState(); }
    else if (m.t === "error") log("Studio:", m.error);
  };
  studio.onclose = (ev) => {
    if (ev.code === 4001) log("The Studio refused the link token. Make a new one in Control and run with --setup.");
    if (ev.code === 4002) log("Another link program connected to the Studio. Only one can run at a time.");
    const wait = ev.code === 4002 ? 60000 : Math.min(15000, 500 * 2 ** studioTries++);
    setTimeout(connectStudio, wait);
  };
  studio.onerror = () => {};
}
setInterval(() => { sendStudio({ t: "ping" }); sendStatus(true); }, 3000); // heartbeat for the Studio's 10 s watchdog

// ---------------------------------------------------------------- FreeShow → Studio
const stab = new Stabiliser();
async function pollFreeShow() {
  let result;
  try {
    const res = await fetch(`${cfg.freeshow}/`, {
      method: "POST", signal: AbortSignal.timeout(1500),
      headers: { "Content-Type": "application/json", ...(cfg.freeshowPassword ? { Authorization: `Bearer ${cfg.freeshowPassword}` } : {}) },
      body: JSON.stringify({ action: "get_output" }),
    });
    if (res.status === 401) { status.freeshow = "unauthorised"; result = null; }
    else if (res.status === 204) { status.freeshow = "ok"; result = { kind: "none" }; }
    else if (!res.ok) { status.freeshow = "not-understood"; result = null; }
    else {
      let body;
      try { body = await res.json(); } catch { body = Symbol("bad"); }
      const p = typeof body === "symbol" ? { kind: "unknown" } : parseFreeShowOutput(body);
      status.freeshow = p.kind === "unknown" ? "not-understood" : "ok";
      result = p.kind === "unknown" ? null : p;
    }
  } catch {
    status.freeshow = "unreachable";
    result = null;
  }
  // Fail safe: nothing understood → take Scripture off at once. Otherwise a value must be read twice in a row.
  const send = result === null ? stab.forceNull() : stab.push(result.kind === "scripture" ? result.value : null);
  if (send !== undefined) {
    sendStudio({ t: "scripture", value: send });
    log(send ? `Scripture: ${send.ref}` : "Scripture: off");
  }
  sendStatus();
}
(async function loop() { await pollFreeShow(); setTimeout(loop, POLL_MS); })();

// ---------------------------------------------------------------- OBS WebSocket v5
let obs = null, obsReady = false, obsTries = 0, reqId = 0;
const pending = new Map();
function connectObs() {
  if (cfg.obs === "off") return;
  obsReady = false;
  obs = new WebSocket(cfg.obs);
  obs.onmessage = async (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.op === 0) { // Hello
      const d = { rpcVersion: 1, eventSubscriptions: (1 << 2) | (1 << 4) }; // Scenes and Transitions events
      if (m.d.authentication) d.authentication = await obsAuth(cfg.obsPassword || "", m.d.authentication.salt, m.d.authentication.challenge);
      obs.send(JSON.stringify({ op: 1, d }));
    } else if (m.op === 2) { // Identified
      obsReady = true; obsTries = 0; status.obs = "ok"; status.obsDetail = ""; log("Connected to OBS."); sendStatus();
      lastCamKey = ""; lastNdiKey = ""; onState(); readTransitions();
    } else if (m.op === 7) { // RequestResponse
      const p = pending.get(m.d.requestId); pending.delete(m.d.requestId);
      p?.(m.d);
    } else if (m.op === 5 && m.d.eventType === "CurrentProgramSceneChanged") {
      syncCameras();
    } else if (m.op === 5 && m.d.eventType === "CurrentSceneTransitionChanged") {
      readTransitions();
    }
  };
  obs.onclose = (ev) => {
    obsReady = false;
    for (const p of pending.values()) p({ requestStatus: { result: false, comment: "closed" } });
    pending.clear();
    delete status.transitions; delete status.transition;
    status.obs = ev.code === 4009 ? "unauthorised" : "unreachable"; sendStatus();
    setTimeout(connectObs, Math.min(15000, 1000 * 2 ** obsTries++));
  };
  obs.onerror = () => {};
}
function obsRequest(requestType, requestData = {}) {
  return new Promise((resolve) => {
    if (!obsReady) { resolve({ requestStatus: { result: false, comment: "OBS not connected" } }); return; }
    const requestId = String(++reqId);
    pending.set(requestId, resolve);
    obs.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
    setTimeout(() => { if (pending.delete(requestId)) resolve({ requestStatus: { result: false, comment: "timeout" } }); }, 5000);
  });
}

// ---------------------------------------------------------------- reacting to the Studio
function onState() { syncNdi(); syncCameras(); syncTransition(); }

// The scene transition. Each pick made in Control while this program runs is used once and never repeated, not even when
// OBS or this program restarts, so a change made in OBS itself stays.
const picks = new TransitionPicks();
async function syncTransition() {
  const name = picks.next(state?.link);
  if (!name) return;
  const r = await obsRequest("SetCurrentSceneTransition", { transitionName: name });
  log(r.requestStatus.result ? `OBS transition: ${name}` : `OBS didn't change to the transition "${name}" (${r.requestStatus.comment || "not found"})`);
  readTransitions();
}
async function readTransitions() {
  const r = (await obsRequest("GetSceneTransitionList")).responseData;
  if (!obsReady || !Array.isArray(r?.transitions)) return;
  status.transitions = r.transitions.map((t) => t?.transitionName).filter((n) => typeof n === "string" && n);
  status.transition = r.currentSceneTransitionName || "";
  sendStatus();
}
setInterval(() => { if (obsReady) readTransitions(); }, 15000); // OBS doesn't say when a transition is added or renamed

// NDI switch: enable/disable the configured source in every scene.
let lastNdiKey = "", ndiBusy = false;
async function syncNdi() {
  const l = state?.link;
  if (!l || !l.ndiSource || !obsReady) return;
  const key = `${l.ndiSource}|${l.ndiOn}`;
  if (key === lastNdiKey || ndiBusy) return;
  ndiBusy = true;
  try {
    const scenes = (await obsRequest("GetSceneList")).responseData?.scenes || [];
    let found = 0;
    for (const sc of scenes) {
      const r = await obsRequest("GetSceneItemId", { sceneName: sc.sceneName, sourceName: l.ndiSource });
      if (!r.requestStatus.result) continue;
      await obsRequest("SetSceneItemEnabled", { sceneName: sc.sceneName, sceneItemId: r.responseData.sceneItemId, sceneItemEnabled: l.ndiOn });
      found++;
    }
    if (!found) { status.obs = "source-missing"; status.obsDetail = `NDI source "${l.ndiSource}" not found in any scene`; }
    else { if (status.obs === "source-missing") status.obs = "ok"; log(`NDI ${l.ndiOn ? "on" : "off"} (${found} scene${found > 1 ? "s" : ""})`); }
    lastNdiKey = key;
    sendStatus();
  } finally { ndiBusy = false; if (state && `${state.link.ndiSource}|${state.link.ndiOn}` !== lastNdiKey) syncNdi(); }
}

// Automatic camera placement: only when switched on in Control (camPlan returns null when off → OBS untouched).
let lastCamKey = "", camBusy = false, camAgain = false;
async function syncCameras() {
  if (!state || !obsReady) return;
  const plan = camPlan(state);
  if (!plan) { lastCamKey = ""; return; }
  if (camBusy) { camAgain = true; return; }
  camBusy = true;
  try {
    const scene = (await obsRequest("GetCurrentProgramScene")).responseData;
    const sceneName = scene?.currentProgramSceneName || scene?.sceneName;
    if (!sceneName) return;
    const key = JSON.stringify([sceneName, plan]);
    if (key === lastCamKey) return; // unchanged: don't touch OBS
    const v = (await obsRequest("GetVideoSettings")).responseData || {};
    const k = (v.baseWidth || 1920) / 1920, ky = (v.baseHeight || 1080) / 1080;
    const missing = [];
    for (const p of plan.place) {
      const r = await obsRequest("GetSceneItemId", { sceneName, sourceName: p.name });
      if (!r.requestStatus.result) { missing.push(p.name); continue; }
      const id = r.responseData.sceneItemId;
      await obsRequest("SetSceneItemTransform", { sceneName, sceneItemId: id, sceneItemTransform: {
        positionX: p.x * k, positionY: p.y * ky, alignment: 5, rotation: 0, scaleX: 1, scaleY: 1,
        boundsType: boundsType(plan.fit), boundsAlignment: 0, boundsWidth: p.w * k, boundsHeight: p.h * ky,
        cropLeft: 0, cropTop: 0, cropRight: 0, cropBottom: 0, cropToBounds: plan.fit === "fill" } });
      await obsRequest("SetSceneItemEnabled", { sceneName, sceneItemId: id, sceneItemEnabled: true });
    }
    for (const name of plan.hide) {
      const r = await obsRequest("GetSceneItemId", { sceneName, sourceName: name });
      if (r.requestStatus.result) await obsRequest("SetSceneItemEnabled", { sceneName, sceneItemId: r.responseData.sceneItemId, sceneItemEnabled: false });
    }
    if (missing.length) { status.obs = "source-missing"; status.obsDetail = `Not in scene "${sceneName}": ${missing.join(", ")}`; }
    else if (status.obs === "source-missing") { status.obs = "ok"; status.obsDetail = ""; }
    lastCamKey = key;
    log(`Cameras placed in "${sceneName}" (${plan.place.map((p) => p.name).join(", ")})`);
    sendStatus();
  } finally {
    camBusy = false;
    if (camAgain) { camAgain = false; syncCameras(); }
  }
}

// ---------------------------------------------------------------- start / stop
log(`Photizo link ${VERSION} · Studio ${cfg.studio} · FreeShow ${cfg.freeshow} · OBS ${cfg.obs}`);
connectStudio();
connectObs();
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => {
  log("Stopping: taking Scripture off.");
  sendStudio({ t: "scripture", value: null });
  setTimeout(() => process.exit(0), 300);
});
