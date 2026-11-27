// Broadcast Studio Worker.
//   /            public home page (no script, strict CSP)
//   /kit         public Broadcast Kit page (downloads)
//   /control     media team only: Cloudflare Access (Google) sign-in + team allow-list check
//   /control/api/*  team list, add/remove, activity (same-origin JSON)
// Sign-in never fails open: without ACCESS_TEAM and ACCESS_AUD the control page answers 503.
import { AuthError, tokenFrom, verifyAccessJwt } from "./auth.js";
import { ROLES } from "./team-core.js";
export { TeamDirectory } from "./team.js";

const BASE = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" };
const PUBLIC_CSP = "default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const CONTROL_CSP = "default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self'; style-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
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
    if (user.role !== "admin") return json({ error: "Only admins can change the team." }, 403);
  }
  if (path === "/control/api/me" && method === "GET") return json({ email: user.email, role: user.role });
  if (path === "/control/api/team" && method === "GET") return json({ members: await dir.list(), canManage: user.role === "admin", roles: ROLES });
  if (path === "/control/api/log" && method === "GET") {
    if (user.role !== "admin") return json({ entries: [] });
    return json({ entries: await dir.recent(50) });
  }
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
      const user = await gate(request, env, { api });
      if (user instanceof Response) return user;
      if (path.startsWith("/control/api/")) return controlApi(request, env, user, path);
      if (path === "/control" || path === "/control/") {
        if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "Method not allowed" }, 405);
        return asset(env, request, "/control.html", CONTROL_CSP);
      }
      return json({ error: "Not found" }, 404);
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return withHeaders(new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } }), {});
    }
    if (path === "/" || path === "/index.html") return asset(env, request, "/index.html", PUBLIC_CSP);
    if (path === "/kit" || path === "/kit/") return asset(env, request, "/kit.html", PUBLIC_CSP);
    if (path.startsWith("/assets/")) {
      // Fonts and version-stamped files (?v=) never change at the same address; everything else is re-checked hourly.
      const long = path.includes("/fonts/") || url.searchParams.has("v") ? "public, max-age=31536000, immutable" : "public, max-age=3600";
      return asset(env, request, path, PUBLIC_CSP, long);
    }
    return notice(env, 404, "Page not found", "That page doesn't exist.");
  },
};
