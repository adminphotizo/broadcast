// Unit tests for Cloudflare Access token checks (worker/auth.js) and email helpers.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { verifyAccessJwt, clearKeyCache, tokenFrom, AuthError } from "../worker/auth.js";
import { normEmail, emailHash } from "../worker/team-core.js";

const TEAM = "photizo-test.cloudflareaccess.com", AUD = "aud-123";
const b64u = (buf) => Buffer.from(buf).toString("base64url");
const now = Date.UTC(2026, 10, 27, 12);

async function keypair(kid) {
  const k = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const jwk = { ...(await crypto.subtle.exportKey("jwk", k.publicKey)), kid, alg: "RS256", use: "sig" };
  return { priv: k.privateKey, jwk };
}
async function sign(priv, kid, claims) {
  const h = b64u(JSON.stringify({ alg: "RS256", kid, typ: "JWT" }));
  const p = b64u(JSON.stringify(claims));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", priv, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${b64u(sig)}`;
}
const good = (over = {}) => ({ aud: [AUD], iss: `https://${TEAM}`, email: "Someone@Gmail.com", exp: now / 1000 + 600, iat: now / 1000, ...over });
const fetchKeys = (...jwks) => { let calls = 0; const f = async (url) => { calls++; assert.equal(url, `https://${TEAM}/cdn-cgi/access/certs`); return Response.json({ keys: jwks }); }; f.calls = () => calls; return f; };

let A, B;
beforeEach(async () => { clearKeyCache(); A ??= await keypair("kid-a"); B ??= await keypair("kid-b"); });

test("valid token gives the lower-cased email", async () => {
  const t = await sign(A.priv, "kid-a", good());
  assert.deepEqual(await verifyAccessJwt(t, { team: TEAM, aud: AUD, fetchImpl: fetchKeys(A.jwk), now }), { email: "someone@gmail.com" });
});

for (const [name, claims] of [
  ["wrong audience", good({ aud: ["other"] })],
  ["wrong issuer", good({ iss: "https://evil.cloudflareaccess.com" })],
  ["expired", good({ exp: now / 1000 - 1 })],
  ["not yet valid", good({ nbf: now / 1000 + 3600 })],
  ["no email", good({ email: undefined })],
]) {
  test(`rejects ${name}`, async () => {
    const t = await sign(A.priv, "kid-a", claims);
    await assert.rejects(verifyAccessJwt(t, { team: TEAM, aud: AUD, fetchImpl: fetchKeys(A.jwk), now }), AuthError);
  });
}

test("rejects a token signed by a different key with the same id", async () => {
  const t = await sign(B.priv, "kid-a", good());
  await assert.rejects(verifyAccessJwt(t, { team: TEAM, aud: AUD, fetchImpl: fetchKeys(A.jwk), now }), /bad signature/);
});

test("rejects a tampered payload", async () => {
  const t = (await sign(A.priv, "kid-a", good())).split(".");
  t[1] = b64u(JSON.stringify(good({ email: "attacker@gmail.com" })));
  await assert.rejects(verifyAccessJwt(t.join("."), { team: TEAM, aud: AUD, fetchImpl: fetchKeys(A.jwk), now }), /bad signature/);
});

test("rejects 'none' algorithm and garbage", async () => {
  const none = `${b64u(JSON.stringify({ alg: "none", kid: "kid-a" }))}.${b64u(JSON.stringify(good()))}.`;
  await assert.rejects(verifyAccessJwt(none, { team: TEAM, aud: AUD, fetchImpl: fetchKeys(A.jwk), now }), AuthError);
  await assert.rejects(verifyAccessJwt("abc", { team: TEAM, aud: AUD, fetchImpl: fetchKeys(A.jwk), now }), AuthError);
});

test("fails closed when sign-in is not configured", async () => {
  const t = await sign(A.priv, "kid-a", good());
  await assert.rejects(verifyAccessJwt(t, { team: "", aud: AUD, fetchImpl: fetchKeys(A.jwk), now }), /not configured/);
  await assert.rejects(verifyAccessJwt(t, { team: TEAM, aud: "", fetchImpl: fetchKeys(A.jwk), now }), /not configured/);
});

test("caches keys, and refreshes once for a rotated key", async () => {
  const f1 = fetchKeys(A.jwk);
  await verifyAccessJwt(await sign(A.priv, "kid-a", good()), { team: TEAM, aud: AUD, fetchImpl: f1, now });
  await verifyAccessJwt(await sign(A.priv, "kid-a", good()), { team: TEAM, aud: AUD, fetchImpl: f1, now });
  assert.equal(f1.calls(), 1);
  const f2 = fetchKeys(A.jwk, B.jwk);
  assert.equal((await verifyAccessJwt(await sign(B.priv, "kid-b", good()), { team: TEAM, aud: AUD, fetchImpl: f2, now })).email, "someone@gmail.com");
  assert.equal(f2.calls(), 1);
});

test("reads the token from the Access header or cookie", () => {
  assert.equal(tokenFrom(new Request("https://x/", { headers: { "Cf-Access-Jwt-Assertion": "h.p.s" } })), "h.p.s");
  assert.equal(tokenFrom(new Request("https://x/", { headers: { Cookie: "a=1; CF_Authorization=c.d.e; b=2" } })), "c.d.e");
  assert.equal(tokenFrom(new Request("https://x/")), null);
});

test("email clean-up", async () => {
  assert.equal(normEmail("  Name.Surname+tag@Gmail.COM "), "name.surname+tag@gmail.com");
  for (const bad of ["", "nobody", "a@b", "x@y.c", "two@@x.org", "sp ace@x.org", "<s>@x.org", "a".repeat(250) + "@x.org"]) assert.equal(normEmail(bad), null, bad);
  assert.match(await emailHash("test@example.org"), /^[0-9a-f]{64}$/);
});
