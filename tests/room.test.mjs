// The live room (worker/room.js) with stand-in storage: saved copies of the rundown, and stings coming off by themselves.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import * as c from "../site/assets/studio/core.js";

registerHooks({
  resolve: (s, ctx, next) => (s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject{constructor(ctx,env){this.ctx=ctx;this.env=env}}", shortCircuit: true } : next(s, ctx)),
});
const { OverlayRoom } = await import("../worker/room.js");

function storage(start = {}) {
  const m = new Map(Object.entries(structuredClone(start)));
  let alarm = null;
  return { m, get: async (k) => structuredClone(m.get(k)), delete: async (k) => m.delete(k),
    put: async (k, v) => { for (const [a, b] of typeof k === "string" ? [[k, v]] : Object.entries(k)) m.set(a, structuredClone(b)); },
    getAlarm: async () => alarm, setAlarm: async (t) => { alarm = t; }, get alarm() { return alarm; } };
}
async function open(st) {
  let ready;
  const room = new OverlayRoom({ storage: st, blockConcurrencyWhile: (f) => { ready = f(); }, getWebSockets: () => [] }, {});
  await ready;
  return room;
}
const desk = (role = "control") => { const got = []; return { got, send: (m) => got.push(JSON.parse(m)), deserializeAttachment: () => ({ role, who: "someone@example.org" }) }; };
const send = async (room, op, ws = desk()) => { await room.webSocketMessage(ws, JSON.stringify({ t: "op", ref: 1, op })); return ws.got.at(-1); };
const saved = () => { const r = c.applyOp(c.emptyState(), { t: "add", template: "name_strap" }, { newId: () => "old" }); return r.state; };

test("saved copies: made once from the rundown as it was, and never overwritten", async () => {
  const st = storage({ state: saved() });
  let room = await open(st);
  assert.deepEqual(st.m.get("state_backup_2026"), saved()); assert.deepEqual(st.m.get("state_backup_before_media").state, saved());
  const first = structuredClone([st.m.get("state_backup_2026"), st.m.get("state_backup_before_media")]);
  await send(room, { t: "add", template: "youtube_full" });
  room = await open(st);
  assert.deepEqual([st.m.get("state_backup_2026"), st.m.get("state_backup_before_media")], first);
  assert.deepEqual((await room.backups()).map((b) => [b.name, b.count]), [["media", 1], ["first", 1]]);
});

test("restore: refused on air, can be undone, unknown names and desk messages do nothing", async () => {
  const st = storage({ state: saved() }), room = await open(st);
  const { id } = await send(room, { t: "add", template: "sting_intro" });
  const before = structuredClone(room.state);
  assert.equal((await send(room, { t: "restore", saved: saved() })).t, "error", "a desk can't send its own copy");
  for (const bad of ["nope", "__proto__", "constructor"]) assert.equal((await room.restoreBackup(bad, "x")).ok, false);
  await send(room, { t: "take", id: "old" });
  assert.match((await room.restoreBackup("media", "x")).error, /on air/);
  assert.ok(!st.m.has("state_backup_undo"));
  await send(room, { t: "hide", id: "old" });
  assert.deepEqual(await room.restoreBackup("media", "x"), { ok: true, count: 1 });
  assert.deepEqual(room.state.order, ["old"]); assert.deepEqual(st.m.get("state"), room.state);
  assert.equal((await room.restoreBackup("undo", "x")).count, 2);
  assert.deepEqual(room.state.order, before.order); assert.ok(room.state.items[id]);
  assert.deepEqual(st.m.get("state_backup_2026"), saved());
});

test("stings: the room takes one off when it ends, and the alarm never delays the link watchdog", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const st = storage(), room = await open(st);
  const { id } = await send(room, { t: "add", template: "sting_transition" });
  await send(room, { t: "take", id });
  assert.equal(st.alarm, 1_003_500);
  t.mock.timers.setTime(1_002_000); await room.alarm();
  assert.equal(room.state.items[id].state, "on"); assert.equal(st.alarm, 1_003_500, "woken early: waits for the end");
  t.mock.timers.setTime(1_003_500); await room.alarm();
  assert.equal(room.state.items[id].state, "off"); assert.equal(st.m.get("state").items[id].state, "off");
  await st.setAlarm(1_004_000); await send(room, { t: "take", id });
  assert.equal(st.alarm, 1_004_000, "an earlier alarm stays");
});
