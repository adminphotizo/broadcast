// OverlayRoom: the live state of the Broadcast Studio (one instance, named "live").
// Control desks and screens connect by WebSocket (hibernation API). Every change is checked by the shared
// reducer in core.js, saved, and sent out: desks get everything, screens and the link program only what they need.
// Screens can only listen.
import { DurableObject } from "cloudflare:workers";
import { OBS_NAME_MAX } from "../site/assets/studio/frames.js";
import { applyOp, applyLinkScripture, emptyState, normaliseState, stingsDue, stateForScreen, stateForLink, cleanDrag, OUTPUTS, LINK_ITEM } from "../site/assets/studio/core.js";

const sha256 = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const WATCHDOG_MS = 10_000;
const BACKUP = "state_backup_2026"; // the rundown as it was before the 2026 update, copied once and never overwritten
const BACKUP_MEDIA = "state_backup_before_media"; // { at, state }: before stings, kit videos and YouTube; also copied once
const BACKUP_UNDO = "state_backup_undo"; // { at, state }: the rundown a restore replaced, so a restore can be undone

const randomKey = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
const MAX_MSG = 64 * 1024;

export class OverlayRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.state = null;
    this.keys = null;
    this.log = null;
    this.linkToken = null;    // { hash, createdAt, by } — the token itself is shown once and never stored
    this.linkSeen = 0;        // last message from the link program (watchdog)
    this.linkStatus = { connected: false };
    ctx.blockConcurrencyWhile(async () => {
      this.linkToken = (await ctx.storage.get("linkToken")) || null;
      const saved = await ctx.storage.get("state");
      if (saved && !(await ctx.storage.get(BACKUP))) await ctx.storage.put(BACKUP, saved);
      if (saved && !(await ctx.storage.get(BACKUP_MEDIA))) await ctx.storage.put(BACKUP_MEDIA, { at: Date.now(), state: saved });
      this.state = normaliseState(saved);
      this.keys = (await ctx.storage.get("keys")) || null;
      this.log = (await ctx.storage.get("log")) || [];
      if (!this.keys) {
        this.keys = Object.fromEntries(OUTPUTS.map((o) => [o, randomKey()]));
        await ctx.storage.put("keys", this.keys);
      }
    });
  }

  // ---------------------------------------------------------------- RPC used by the Worker
  async checkKey(output, key) {
    return OUTPUTS.includes(output) && typeof key === "string" && key.length === 32 && key === this.keys[output];
  }
  async screenKeys() { return { ...this.keys }; }
  async rotateKey(output, who) {
    if (!OUTPUTS.includes(output)) return null;
    this.keys[output] = randomKey();
    await this.ctx.storage.put("keys", this.keys);
    // Screens on the old link stop at once.
    for (const ws of this.ctx.getWebSockets(`display:${output}`)) ws.close(4003, "link replaced");
    this.note(who, `made a new ${output} screen link`);
    return this.keys[output];
  }
  async activity() { return this.log.slice(-60).reverse(); }

  // ---------------------------------------------------------------- saved copies of the rundown
  async #copies() {
    const [first, media, undo] = await Promise.all([BACKUP, BACKUP_MEDIA, BACKUP_UNDO].map((k) => this.ctx.storage.get(k)));
    return { undo, media, first: first && { at: 0, state: first } };
  }
  async backups() {
    return Object.entries(await this.#copies()).filter(([, c]) => c).map(([name, c]) => ({ name, at: c.at, count: normaliseState(c.state).order.length }));
  }
  async restoreBackup(name, who) {
    const copies = await this.#copies();
    const copy = Object.hasOwn(copies, name) ? copies[name] : null;
    const before = this.state;
    const res = applyOp(before, { t: "restore" }, { who, saved: copy?.state });
    if (res.error) return { ok: false, error: res.error };
    this.state = res.state;
    // Both together, so there is never a restored rundown without the way back.
    await this.ctx.storage.put({ [BACKUP_UNDO]: { at: Date.now(), state: before }, state: this.state });
    this.note(who, res.log);
    this.broadcast();
    return { ok: true, count: this.state.order.length };
  }

  // ---------------------------------------------------------------- link program token
  async linkTokenInfo() { return this.linkToken ? { exists: true, createdAt: this.linkToken.createdAt, by: this.linkToken.by } : { exists: false }; }
  async createLinkToken(who) {
    const token = `pfl_${randomKey()}${randomKey()}`;
    this.linkToken = { hash: await sha256(token), createdAt: Date.now(), by: who };
    await this.ctx.storage.put("linkToken", this.linkToken);
    for (const ws of this.ctx.getWebSockets("link")) ws.close(4001, "token replaced");
    this.note(who, "made a new link token");
    return token;
  }
  async revokeLinkToken(who) {
    this.linkToken = null;
    await this.ctx.storage.delete("linkToken");
    for (const ws of this.ctx.getWebSockets("link")) ws.close(4001, "token revoked");
    this.note(who, "revoked the link token");
  }
  async checkLinkToken(token) {
    if (!this.linkToken || typeof token !== "string" || token.length < 20 || token.length > 200) return false;
    return (await sha256(token)) === this.linkToken.hash;
  }

  // Takes stings off when they have played, and returns when the next one ends.
  async endStings() {
    const over = stingsDue(this.state).filter((x) => x.at <= Date.now());
    for (const { id } of over) {
      const r = applyOp(this.state, { t: "hide", id }, { who: "Auto" });
      if (r.error) continue;
      this.state = r.state;
      this.note("Auto", r.log);
    }
    if (over.length) { await this.ctx.storage.put("state", this.state); this.broadcast(); }
    return stingsDue(this.state).map((x) => x.at);
  }

  // Watchdog: if the link program goes quiet, Scripture from FreeShow comes off within 10 s.
  async alarm() {
    const it = this.state.items[LINK_ITEM];
    const quiet = Date.now() - this.linkSeen > WATCHDOG_MS;
    if (it?.state === "on" && quiet) {
      const r = applyLinkScripture(this.state, null);
      this.state = r.state;
      await this.ctx.storage.put("state", this.state);
      this.note("FreeShow link", "went quiet: Scripture taken off");
      this.broadcast();
    }
    const next = await this.endStings();
    if (this.ctx.getWebSockets("link").length || this.state.items[LINK_ITEM]?.state === "on") next.push(Date.now() + 3000);
    if (next.length) await this.ctx.storage.setAlarm(Math.min(...next));
  }
  sendLinkStatus() {
    const msg = JSON.stringify({ t: "linkstatus", ...this.linkStatus });
    for (const ws of this.ctx.getWebSockets("control")) { try { ws.send(msg); } catch { /* closed */ } }
  }

  // ---------------------------------------------------------------- WebSockets
  async fetch(request) {
    // Only the Worker can reach this object; it has already checked sign-in or the screen key.
    const role = request.headers.get("X-Room-Role");
    const who = request.headers.get("X-Room-Who") || "";
    if (request.headers.get("Upgrade") !== "websocket" || !["control", "display", "link"].includes(role)) {
      return new Response("Expected a WebSocket", { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const tags = role === "control" ? ["control", `who:${who}`] : role === "link" ? ["link"] : ["display", `display:${who}`];
    if (role === "link") {
      for (const old of this.ctx.getWebSockets("link")) old.close(4002, "another link connected"); // one link at a time
      this.linkSeen = Date.now();
      this.linkStatus = { connected: true, since: Date.now() };
      this.sendLinkStatus();
      await this.ctx.storage.setAlarm(Date.now() + 3000);
    }
    this.ctx.acceptWebSocket(server, tags);
    server.serializeAttachment({ role, who });
    server.send(JSON.stringify(this.snapshot(role, who)));
    this.sendPresence();
    return new Response(null, { status: 101, webSocket: client });
  }

  // For a screen, `who` is the screen's name (obs, freeshow or stage).
  snapshot(role, who) {
    const state = role === "control" ? this.state : role === "link" ? stateForLink(this.state) : stateForScreen(this.state, who);
    const msg = { t: "snapshot", now: Date.now(), state };
    if (role === "control") { msg.log = this.log.slice(-30).reverse(); msg.linkstatus = this.linkStatus; }
    return msg;
  }

  async webSocketMessage(ws, raw) {
    const meta = ws.deserializeAttachment() || {};
    if (typeof raw !== "string" || raw.length > MAX_MSG) return this.err(ws, "Message too large.");
    let msg;
    try { msg = JSON.parse(raw); } catch { return this.err(ws, "Bad message."); }
    if (msg?.t === "ping") {
      if (meta.role === "link") this.linkSeen = Date.now();
      return ws.send(JSON.stringify({ t: "pong", now: Date.now(), ref: msg.ref }));
    }
    if (meta.role === "link") return this.fromLink(ws, msg);
    if (meta.role !== "control") return this.err(ws, "Screens can't change anything.");
    if (msg?.t === "drag") return this.relayDrag(ws, msg);
    if (msg?.t !== "op" || !msg.op) return this.err(ws, "Unknown message.");

    const res = applyOp(this.state, msg.op, { who: meta.who, now: Date.now() });
    if (res.error) return this.err(ws, res.error, msg.ref);
    this.state = res.state;
    await this.ctx.storage.put("state", this.state);
    if (res.log) this.note(meta.who, res.log);
    const ends = stingsDue(this.state).map((x) => x.at);
    if (ends.length) { // never later than an alarm the link watchdog has already set
      const set = await this.ctx.storage.getAlarm();
      await this.ctx.storage.setAlarm(Math.min(...ends, set ?? Infinity));
    }
    ws.send(JSON.stringify({ t: "ack", ref: msg.ref, id: res.id }));
    this.broadcast();
  }

  // A graphic being dragged: passed on so the screen follows the hand, but never saved. Letting go sends one "place".
  relayDrag(ws, msg) {
    const d = cleanDrag(this.state, msg);
    if (!d) return;
    const out = JSON.stringify(d);
    const it = this.state.items[d.id];
    const showing = it.state === "on" && it.targets[d.output] && this.state.outputs[d.output].enabled;
    for (const to of [...(showing ? this.ctx.getWebSockets(`display:${d.output}`) : []), ...this.ctx.getWebSockets("control")]) {
      if (to !== ws) { try { to.send(out); } catch { /* closed */ } }
    }
  }

  // The link program may only report status and Scripture from FreeShow.
  async fromLink(ws, msg) {
    this.linkSeen = Date.now();
    if (msg?.t === "status") {
      const pick = (v, ok) => (ok.includes(v) ? v : "unknown");
      this.linkStatus = { connected: true, since: this.linkStatus.since || Date.now(),
        freeshow: pick(msg.freeshow, ["ok", "unreachable", "unauthorised", "not-understood", "starting"]),
        obs: pick(msg.obs, ["ok", "off", "unreachable", "unauthorised", "source-missing", "starting"]),
        obsDetail: String(msg.obsDetail || "").slice(0, 200), version: String(msg.version || "").slice(0, 20) };
      // OBS's scene transitions, from link 1.1.0. Left out by 1.0.0, and while OBS isn't connected.
      const name = (n) => typeof n === "string" && n !== "" && n.length <= OBS_NAME_MAX;
      if (Array.isArray(msg.transitions)) {
        this.linkStatus.transitions = msg.transitions.filter(name).slice(0, 40);
        this.linkStatus.transition = name(msg.transition) ? msg.transition : "";
      }
      this.sendLinkStatus();
      return;
    }
    if (msg?.t === "scripture") {
      const v = msg.value;
      const value = v && typeof v === "object" && typeof v.text === "string" ? { ref: String(v.ref || ""), text: v.text, version: String(v.version || "") } : null;
      const r = applyLinkScripture(this.state, value);
      if (r.state !== this.state) {
        this.state = r.state;
        await this.ctx.storage.put("state", this.state);
        if (r.log) this.note("FreeShow link", r.log.replace(/^FreeShow /, ""));
        this.broadcast();
      }
      return;
    }
    this.err(ws, "Unknown message.");
  }

  async webSocketClose(ws, code) {
    try { ws.close(code === 1005 ? 1000 : code, "bye"); } catch { /* already closed */ }
    if (ws.deserializeAttachment()?.role === "link" && !this.ctx.getWebSockets("link").some((w) => w !== ws)) {
      this.linkStatus = { connected: false, lastSeen: this.linkSeen };
      this.sendLinkStatus();
      await this.ctx.storage.setAlarm(Date.now() + 3000); // watchdog takes Scripture off within 10 s
    }
    this.sendPresence();
  }
  async webSocketError() { this.sendPresence(); }

  err(ws, error, ref) { try { ws.send(JSON.stringify({ t: "error", error, ref })); } catch { /* gone */ } }

  broadcast() {
    const made = new Map(); // one message per kind of connection
    for (const ws of this.ctx.getWebSockets()) {
      const { role, who } = ws.deserializeAttachment() || {};
      if (!role) continue;
      const kind = role === "display" ? `display:${who}` : role;
      if (!made.has(kind)) made.set(kind, JSON.stringify(this.snapshot(role, who)));
      try { ws.send(made.get(kind)); } catch { /* closed */ }
    }
  }

  sendPresence() {
    const screens = Object.fromEntries(OUTPUTS.map((o) => [o, this.ctx.getWebSockets(`display:${o}`).length]));
    const people = [...new Set(this.ctx.getWebSockets("control").map((w) => w.deserializeAttachment()?.who).filter(Boolean))];
    const msg = JSON.stringify({ t: "presence", screens, people });
    for (const ws of this.ctx.getWebSockets("control")) { try { ws.send(msg); } catch { /* closed */ } }
  }

  note(who, text) {
    this.log.push({ at: Date.now(), who, text });
    if (this.log.length > 200) this.log = this.log.slice(-200);
    this.ctx.storage.put("log", this.log);
  }

  // For tests and "start fresh": wipe the rundown (keys are kept).
  async reset(who) {
    this.state = emptyState();
    await this.ctx.storage.put("state", this.state);
    this.note(who, "cleared the whole rundown");
    this.broadcast();
  }
}
