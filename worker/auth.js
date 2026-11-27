// Verifies the Cloudflare Access token (JWT, RS256) that Access adds to every request it lets through.
// Pure Web Crypto: runs in the Worker and in Node tests.

const dec = new TextDecoder();

function b64urlBytes(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const part = (s) => JSON.parse(dec.decode(b64urlBytes(s)));

// Public keys are cached per team for an hour; an unknown key id forces one refresh (key rotation).
const cache = new Map();
async function keysFor(team, fetchImpl, now, force = false) {
  const hit = cache.get(team);
  if (hit && !force && now - hit.at < 3600_000) return hit.keys;
  const res = await fetchImpl(`https://${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new AuthError(`could not load sign-in keys (${res.status})`);
  const body = await res.json();
  const keys = new Map((body.keys || []).map((k) => [k.kid, k]));
  cache.set(team, { keys, at: now });
  return keys;
}
export function clearKeyCache() { cache.clear(); }

export class AuthError extends Error {}

export function tokenFrom(request) {
  const h = request.headers.get("Cf-Access-Jwt-Assertion");
  if (h) return h;
  const m = /(?:^|;\s*)CF_Authorization=([^;]+)/.exec(request.headers.get("Cookie") || "");
  return m ? m[1] : null;
}

/** Returns { email } for a valid token, or throws AuthError. */
export async function verifyAccessJwt(token, { team, aud, fetchImpl = fetch, now = Date.now() }) {
  if (!team || !aud) throw new AuthError("sign-in is not configured");
  const bits = String(token || "").split(".");
  if (bits.length !== 3) throw new AuthError("malformed token");
  let header, payload;
  try { header = part(bits[0]); payload = part(bits[1]); } catch { throw new AuthError("malformed token"); }
  if (header.alg !== "RS256" || !header.kid) throw new AuthError("unexpected token type");

  let keys = await keysFor(team, fetchImpl, now);
  if (!keys.has(header.kid)) keys = await keysFor(team, fetchImpl, now, true);
  const jwk = keys.get(header.kid);
  if (!jwk) throw new AuthError("unknown signing key");

  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlBytes(bits[2]),
    new TextEncoder().encode(`${bits[0]}.${bits[1]}`));
  if (!ok) throw new AuthError("bad signature");

  const t = Math.floor(now / 1000);
  const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!auds.includes(aud)) throw new AuthError("token is for another application");
  if (payload.iss !== `https://${team}`) throw new AuthError("token from another team");
  if (typeof payload.exp !== "number" || payload.exp <= t) throw new AuthError("sign-in expired");
  if (typeof payload.nbf === "number" && payload.nbf > t + 60) throw new AuthError("token not valid yet");
  if (typeof payload.email !== "string" || !payload.email.includes("@")) throw new AuthError("no email in token");
  return { email: payload.email.trim().toLowerCase() };
}
