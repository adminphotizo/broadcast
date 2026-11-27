// End-to-end checks against `wrangler dev` with .dev.vars (DEV_AUTH=local, OWNER_EMAILS=owner@example.org).
// Run:  npm run dev   (in one terminal)   then   E2E_URL=http://localhost:8787 npm test
import { test } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.E2E_URL;
const skip = !BASE && "set E2E_URL to run against wrangler dev";
const OWNER = "owner@example.org";
const as = (email, init = {}) => fetch(BASE + (init.path || ""), { ...init, redirect: "manual", headers: { "X-Dev-Email": email, ...(init.headers || {}) } });
const post = (email, body, origin = BASE) => as(email, { path: "/control/api/team", method: "POST",
  headers: { "Content-Type": "application/json", ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(body) });
const del = (email, who, origin = BASE) => as(email, { path: `/control/api/team/${encodeURIComponent(who)}`, method: "DELETE", headers: origin ? { Origin: origin } : {} });
const run = Date.now().toString(36);

test("public pages and headers", { skip }, async () => {
  for (const p of ["/", "/kit"]) {
    const r = await fetch(BASE + p);
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get("content-security-policy"), /default-src 'none'/);
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.doesNotMatch(await r.text(), /<script/);
  }
  const kit = await (await fetch(BASE + "/kit")).text();
  for (const f of ["ring-logo-white.png", "ring-logo-violet.png", "logo-white-hd.png", "logo-violet-hd.png", "mark-white.png"]) {
    assert.match(kit, new RegExp(`/assets/brand/${f.replace(".", "\\.")}"? download`), f);
    const r = await fetch(`${BASE}/assets/brand/${f}`);
    assert.equal(r.status, 200, f);
    assert.equal(r.headers.get("content-type"), "image/png");
  }
  const home = await (await fetch(BASE + "/")).text();
  assert.match(home, /href="\/kit"/);
});

test("owner opens Control and is an admin", { skip }, async () => {
  const r = await as(OWNER, { path: "/control" });
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-security-policy"), /script-src 'self'/);
  assert.match(r.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.match(await r.text(), /\/assets\/control\.js/);
  assert.deepEqual(await (await as(OWNER, { path: "/control/api/me" })).json(), { email: OWNER, role: "admin" });
  const team = await (await as(OWNER, { path: "/control/api/team" })).json();
  assert.equal(team.canManage, true);
  const locked = team.members.filter((m) => m.locked);
  assert.ok(locked.length >= 4, "three built-in admins plus OWNER_EMAILS");
  assert.ok(team.members.some((m) => m.email === "ad•••@photizofiregm.org" || m.email.endsWith("@photizofiregm.org")));
});

test("strangers are refused", { skip }, async () => {
  const r = await as(`stranger-${run}@gmail.com`, { path: "/control" });
  assert.equal(r.status, 403);
  assert.match(await r.text(), /not on the media team/i);
  assert.equal((await as(`stranger-${run}@gmail.com`, { path: "/control/api/team" })).status, 403);
});

test("admin adds an operator; operator can sign in but not change the team", { skip }, async () => {
  const op = `op-${run}@gmail.com`;
  let r = await post(OWNER, { email: ` ${op.toUpperCase()} `, role: "operator" });
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal((await as(op, { path: "/control" })).status, 200);
  assert.deepEqual(await (await as(op, { path: "/control/api/me" })).json(), { email: op, role: "operator" });
  const t = await (await as(op, { path: "/control/api/team" })).json();
  assert.equal(t.canManage, false);
  assert.equal((await post(op, { email: `x-${run}@gmail.com`, role: "admin" })).status, 403);
  assert.equal((await del(op, OWNER)).status, 403);
  assert.deepEqual((await (await as(op, { path: "/control/api/log" })).json()).entries, []);
  // remove, then the operator is locked out at once
  r = await del(OWNER, op);
  assert.equal(r.status, 200);
  assert.equal((await as(op, { path: "/control" })).status, 403);
  const log = (await (await as(OWNER, { path: "/control/api/log" })).json()).entries.map((e) => e.text);
  assert.ok(log.includes(`added ${op} as operator`) && log.includes(`removed ${op}`));
});

test("cross-site and malformed writes are refused", { skip }, async () => {
  assert.equal((await post(OWNER, { email: `cs-${run}@gmail.com`, role: "operator" }, "https://evil.example")).status, 403);
  assert.equal((await post(OWNER, { email: `cs-${run}@gmail.com`, role: "operator" }, null)).status, 403);
  assert.equal((await del(OWNER, `cs-${run}@gmail.com`, "https://evil.example")).status, 403);
  const bad = await post(OWNER, { email: "not-an-email", role: "operator" });
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /email/);
  assert.equal((await post(OWNER, { email: `r-${run}@gmail.com`, role: "superuser" })).status, 400);
  const form = await as(OWNER, { path: "/control/api/team", method: "POST", headers: { Origin: BASE, "Content-Type": "text/plain" }, body: "x" });
  assert.equal(form.status, 415);
});

test("permanent admins and yourself can't be removed", { skip }, async () => {
  let r = await del(OWNER, OWNER);
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /Permanent/);
  const a2 = `admin2-${run}@gmail.com`;
  assert.equal((await post(OWNER, { email: a2, role: "admin" })).status, 200);
  r = await del(a2, a2);
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /yourself/);
  assert.equal((await del(a2, OWNER)).status, 400);
  assert.equal((await del(OWNER, a2)).status, 200);
});
