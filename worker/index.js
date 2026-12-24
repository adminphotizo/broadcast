// Broadcast Studio Worker.
//   /            public home page (no script, strict CSP)
//   /kit         public Broadcast Kit page (downloads)
//   /control     media team only: Cloudflare Access (Google) sign-in + team allow-list check
//   /control/api/*  team list, add/remove, activity (same-origin JSON)
// Sign-in never fails open: without ACCESS_TEAM and ACCESS_AUD the control page answers 503.
import { AuthError, tokenFrom, verifyAccessJwt } from "./auth.js";
import { ROLES } from "./team-core.js";
export { TeamDirectory } from "./team.js";
export { OverlayRoom } from "./room.js";
import { OUTPUTS } from "../site/assets/studio/core.js";

const BASE = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow", "Strict-Transport-Security": "max-age=2592000" };
const PUBLIC_CSP = "default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
// The Kit page also plays its preview videos.
const KIT_CSP = PUBLIC_CSP.replace("font-src 'self'", "font-src 'self'; media-src 'self'");
const CONTROL_CSP = "default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self'; style-src 'self'; font-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
// Screens may be framed only by our own control page (its live previews).
// They play the kit's videos, and may frame only YouTube's privacy-enhanced player.
const DISPLAY_CSP = "default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self'; media-src 'self'; frame-src https://www.youtube-nocookie.com; style-src 'self'; font-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";
const LOGOUT = "/cdn-cgi/access/logout";

function withHeaders(res, extra) {
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries({ ...BASE, ...extra })) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function json(body, status = 200) {
  return withHeaders(Response.json(body, { status }), { "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'" });
}

// Current stylesheet version (written by tools/build.py), so message pages never pick up a stale cached copy.
let cssVersion = null;
async function styleHref(env) {
  if (cssVersion === null) {
    try { cssVersion = (await (await env.ASSETS.fetch("https://assets.local/assets/version.json")).json()).css || ""; }
    catch { cssVersion = ""; }
  }
  return cssVersion ? `/assets/style.css?v=${cssVersion}` : "/assets/style.css";
}

// Small branded message page (sign-in problems), styled by the public stylesheet; no script.
async function notice(env, status, title, body, action = "") {
  const html = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${esc(title)} · Photizo Broadcast Studio</title><link rel="icon" href="/assets/favicon.png">
<link rel="stylesheet" href="${await styleHref(env)}"></head><body class="notice-page"><div class="sky" aria-hidden="true"><div class="stars s1"></div><div class="stars s2"></div></div>
<main class="notice"><img src="/assets/mark-white.png" alt="" width="29" height="92"><h1>${esc(title)}</h1><p>${body}</p>
<p class="notice-actions">${action}<a href="/">Back to home</a></p></main></body></html>`;
  return withHeaders(new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8" } }),
    { "Cache-Control": "no-store", "Content-Security-Policy": PUBLIC_CSP });
}

const team = (env) => env.TEAM.get(env.TEAM.idFromName("team"));
const room = (env) => env.ROOM.get(env.ROOM.idFromName("live"));

// Hands a checked WebSocket upgrade to the live room, saying who it is.
function toRoom(env, request, role, who) {
  const h = new Headers(request.headers);
  h.set("X-Room-Role", role);
  h.set("X-Room-Who", who);
  return room(env).fetch(new Request(request.url, { headers: h }));
}

/** Returns { email, role } or a Response to send instead. */
async function gate(request, env, { api = false } = {}) {
  let email;
  if (env.DEV_AUTH === "local" && !env.ACCESS_AUD) {
    // wrangler dev only (.dev.vars); ignored as soon as ACCESS_AUD exists.
    email = request.headers.get("X-Dev-Email") || env.DEV_EMAIL || "dev@example.org";
  } else {
    if (!env.ACCESS_TEAM || !env.ACCESS_AUD || !env.TEAM) {
      return api ? json({ error: "Sign-in is not configured yet." }, 503)
        : await notice(env, 503, "Control is locked", "Google sign-in has not been switched on for this site yet. The Head of Media needs to finish the Cloudflare Access setup.");
    }
    const token = tokenFrom(request);
    if (!token) {
      return api ? json({ error: "Please sign in again." }, 401)
        : await notice(env, 401, "Please sign in", `Open the control page at <b>${esc(new URL(request.url).host)}</b> and sign in with Google.`,
          `<a class="btn" href="/control">Sign in</a>`);
    }
    try {
      ({ email } = await verifyAccessJwt(token, { team: env.ACCESS_TEAM, aud: env.ACCESS_AUD }));
    } catch (e) {
      const why = e instanceof AuthError ? e.message : "sign-in check failed";
      return api ? json({ error: `Please sign in again (${why}).` }, 401)
        : await notice(env, 401, "Please sign in again", `Your sign-in could not be checked (${esc(why)}).`, `<a class="btn" href="${LOGOUT}">Sign in again</a>`);
    }
  }
  email = String(email).trim().toLowerCase();
  const role = await team(env).roleOf(email);
  if (!role) {
    return api ? json({ error: "You are not on the media team." }, 403)
      : await notice(env, 403, "Not on the media team yet", `You are signed in as <b>${esc(email)}</b>, but this address is not on the media team list. Ask a Broadcast Studio admin to add it, then try again.`,
        `<a class="btn" href="${LOGOUT}">Use a different account</a>`);
  }
  return { email, role };
}

function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  return origin === new URL(request.url).origin;
}

async function controlApi(request, env, user, path) {
  const dir = team(env);
  const method = request.method;
  if (method !== "GET") {
    if (!sameOrigin(request)) return json({ error: "Cross-site request refused." }, 403);
    if (user.role !== "admin") return json({ error: "Only admins can do that." }, 403);
  }
  if (path === "/control/api/me" && method === "GET") return json({ email: user.email, role: user.role });
  if (path === "/control/api/team" && method === "GET") return json({ members: await dir.list(), canManage: user.role === "admin", roles: ROLES });
  if (path === "/control/api/log" && method === "GET") {
    if (user.role !== "admin") return json({ entries: [] });
    return json({ entries: await dir.recent(50) });
  }
  if (path === "/control/api/screens" && method === "GET") {
    const keys = await room(env).screenKeys();
    // Paths only: the desk adds its own address, so links are right behind any proxy (and in wrangler dev).
    return json({ screens: OUTPUTS.map((o) => ({ output: o, path: `/o/${o}?k=${keys[o]}` })), canRotate: user.role === "admin" });
  }
  const rot = /^\/control\/api\/screens\/([a-z]+)\/rotate$/.exec(path);
  if (rot && method === "POST") {
    if (!OUTPUTS.includes(rot[1])) return json({ error: "Unknown screen." }, 404);
    await room(env).rotateKey(rot[1], user.email);
    return json({ ok: true });
  }
  if (path === "/control/api/link-token") {
    if (method === "GET") return json(await room(env).linkTokenInfo());
    if (user.role !== "admin") return json({ error: "Only admins can manage the link token." }, 403);
    if (method === "POST") return json({ token: await room(env).createLinkToken(user.email) }); // shown once
    if (method === "DELETE") { await room(env).revokeLinkToken(user.email); return json({ ok: true }); }
  }
  // Saved copies of the rundown. Restoring one is for admins (every change here is, see the top of this function).
  if (path === "/control/api/backups" && method === "GET") return json({ backups: await room(env).backups(), canRestore: user.role === "admin" });
  const back = /^\/control\/api\/backups\/([a-z0-9]+)\/restore$/.exec(path);
  if (back && method === "POST") {
    const r = await room(env).restoreBackup(back[1], user.email);
    return json(r, r.ok ? 200 : 400);
  }
  if (path === "/control/api/activity" && method === "GET") return json({ entries: await room(env).activity() });
  if (path === "/control/api/team" && method === "POST") {
    if (!(request.headers.get("Content-Type") || "").startsWith("application/json")) return json({ error: "Send JSON." }, 415);
    let body;
    try { body = await request.json(); } catch { return json({ error: "Send JSON." }, 400); }
    const r = await dir.add(body?.email, body?.role, user.email);
    return json(r, r.ok ? 200 : 400);
  }
  const m = /^\/control\/api\/team\/([^/]+)$/.exec(path);
  if (m && method === "DELETE") {
    const r = await dir.remove(decodeURIComponent(m[1]), user.email);
    return json(r, r.ok ? 200 : 400);
  }
  return json({ error: "Not found" }, 404);
}

async function asset(env, request, path, csp, cache = "no-store") {
  const res = await env.ASSETS.fetch(new Request(new URL(path, request.url), request));
  return withHeaders(res, { "Content-Security-Policy": csp, "Cache-Control": res.ok ? cache : "no-store" });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/healthz") return json({ ok: true });

    if (path === "/control" || path === "/control/" || path.startsWith("/control/") || path.startsWith("/api/admin/") || path === "/ws") {
      const api = path.startsWith("/control/api/") || path.startsWith("/api/admin/") || path === "/ws";
      const user = await gate(request, env, { api: api || path === "/control/ws" });
      if (user instanceof Response) return user;
      if (path.startsWith("/control/api/")) return controlApi(request, env, user, path);
      if (path === "/control/ws") {
        if (request.headers.get("Upgrade") !== "websocket") return json({ error: "Expected a WebSocket." }, 426);
        if (!sameOrigin(request)) return json({ error: "Cross-site connection refused." }, 403);
        return toRoom(env, request, "control", user.email);
      }
      if (path === "/control" || path === "/control/") {
        if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "Method not allowed" }, 405);
        return asset(env, request, "/control.html", CONTROL_CSP);
      }
      return json({ error: "Not found" }, 404);
    }

    // The link program on the FreeShow/OBS computer: Authorization: Bearer <link token>.
    if (path === "/link/ws") {
      if (request.headers.get("Upgrade") !== "websocket") return json({ error: "Expected a WebSocket." }, 426);
      const m = /^Bearer\s+(\S+)$/i.exec(request.headers.get("Authorization") || "");
      if (!m || !(await room(env).checkLinkToken(m[1]))) return json({ error: "Link token not accepted." }, 401);
      return toRoom(env, request, "link", "link");
    }

    // Screens: /o/obs, /o/freeshow, /o/stage with the secret screen key (?k=). Read-only.
    if (path === "/o/ws") {
      const output = url.searchParams.get("output");
      if (request.headers.get("Upgrade") !== "websocket") return json({ error: "Expected a WebSocket." }, 426);
      if (!(await room(env).checkKey(output, url.searchParams.get("k")))) return json({ error: "Wrong screen link." }, 403);
      return toRoom(env, request, "display", output);
    }
    const scr = /^\/o\/([a-z]+)\/?$/.exec(path);
    if (scr) {
      if (!(await room(env).checkKey(scr[1], url.searchParams.get("k")))) {
        return notice(env, 403, "Wrong screen link", "This screen link is not valid. Copy the current link from Control › Screen links.");
      }
      return asset(env, request, "/display.html", DISPLAY_CSP);
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return withHeaders(new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } }), {});
    }
    if (path === "/" || path === "/index.html") return asset(env, request, "/index.html", PUBLIC_CSP);
    if (path === "/kit" || path === "/kit/") return asset(env, request, "/kit.html", KIT_CSP);
    // Kit files: media, FreeShow files and the download zips
    if (/^\/kit\/(media|freeshow|downloads|frames)\//.test(path)) return asset(env, request, path, KIT_CSP, "public, max-age=3600");
    if (path.startsWith("/assets/")) {
      // Fonts and version-stamped files (?v=) never change at the same address; everything else is re-checked hourly.
      const long = path.includes("/fonts/") || url.searchParams.has("v") ? "public, max-age=31536000, immutable"
        : path.startsWith("/assets/studio/") ? "no-cache" : "public, max-age=3600";
      return asset(env, request, path, PUBLIC_CSP, long);
    }
    return notice(env, 404, "Page not found", "That page doesn't exist.");
  },
};
