// OverlayRoom: the live state of the Broadcast Studio (one instance, named "live").
// Control desks and screens connect by WebSocket (hibernation API). Every change is checked by the shared
// reducer in core.js, saved, and the new snapshot is sent to everyone. Screens can only listen.
import { DurableObject } from "cloudflare:workers";
import { applyOp, emptyState, normaliseState, OUTPUTS } from "../site/assets/studio/core.js";

const randomKey = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
const MAX_MSG = 64 * 1024;

export class OverlayRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.state = null;
    this.keys = null;
    this.log = null;
    ctx.blockConcurrencyWhile(async () => {
      this.state = normaliseState(await ctx.storage.get("state"));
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

  // ---------------------------------------------------------------- WebSockets
  async fetch(request) {
    // Only the Worker can reach this object; it has already checked sign-in or the screen key.
    const role = request.headers.get("X-Room-Role");
    const who = request.headers.get("X-Room-Who") || "";
    if (request.headers.get("Upgrade") !== "websocket" || !["control", "display"].includes(role)) {
      return new Response("Expected a WebSocket", { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const tags = role === "control" ? ["control", `who:${who}`] : ["display", `display:${who}`];
    this.ctx.acceptWebSocket(server, tags);
    server.serializeAttachment({ role, who });
    server.send(JSON.stringify(this.snapshot(role)));
    this.sendPresence();
    return new Response(null, { status: 101, webSocket: client });
  }

  snapshot(role) {
    const msg = { t: "snapshot", now: Date.now(), state: this.state };
    if (role === "control") msg.log = this.log.slice(-30).reverse();
    return msg;
  }

  async webSocketMessage(ws, raw) {
    const meta = ws.deserializeAttachment() || {};
    if (typeof raw !== "string" || raw.length > MAX_MSG) return this.err(ws, "Message too large.");
    let msg;
    try { msg = JSON.parse(raw); } catch { return this.err(ws, "Bad message."); }
    if (msg?.t === "ping") return ws.send(JSON.stringify({ t: "pong", now: Date.now(), ref: msg.ref }));
    if (meta.role !== "control") return this.err(ws, "Screens can't change anything.");
    if (msg?.t !== "op" || !msg.op) return this.err(ws, "Unknown message.");

    const res = applyOp(this.state, msg.op, { who: meta.who, now: Date.now() });
    if (res.error) return this.err(ws, res.error, msg.ref);
    this.state = res.state;
    await this.ctx.storage.put("state", this.state);
    if (res.log) this.note(meta.who, res.log);
    ws.send(JSON.stringify({ t: "ack", ref: msg.ref, id: res.id }));
    this.broadcast();
  }

  async webSocketClose(ws, code) {
    try { ws.close(code === 1005 ? 1000 : code, "bye"); } catch { /* already closed */ }
    this.sendPresence();
  }
  async webSocketError() { this.sendPresence(); }

  err(ws, error, ref) { try { ws.send(JSON.stringify({ t: "error", error, ref })); } catch { /* gone */ } }

  broadcast() {
    const forDisplay = JSON.stringify(this.snapshot("display"));
    const forControl = JSON.stringify(this.snapshot("control"));
    for (const ws of this.ctx.getWebSockets()) {
      const role = ws.deserializeAttachment()?.role;
      try { ws.send(role === "control" ? forControl : forDisplay); } catch { /* closed */ }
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
