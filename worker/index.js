// Broadcast Studio Worker: home page (Deliverable D) with the brief's security headers.
// /control stays closed (503) until Cloudflare Access (ACCESS_AUD) and the team check are set up in Phase 3.
const BASE = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};
const HOME_CSP = "default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

function withHeaders(res, extra) {
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries({ ...BASE, ...extra })) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/healthz") {
      return withHeaders(Response.json({ ok: true }), { "Cache-Control": "no-store" });
    }

    if (path === "/control" || path.startsWith("/control/") || path.startsWith("/api/admin/") || path === "/ws") {
      // Never open: without ACCESS_AUD and a team source the control page answers 503.
      const msg = env.ACCESS_AUD
        ? "The control page is being built (Phase 3). Sign-in is configured."
        : "The control page is locked: Cloudflare Access is not configured yet.";
      return withHeaders(new Response(msg, { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }),
        { "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'" });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return withHeaders(new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } }), {});
    }

    if (path === "/" || path === "/index.html") {
      const res = await env.ASSETS.fetch(new Request(new URL("/index.html", url), request));
      return withHeaders(res, { "Content-Security-Policy": HOME_CSP, "Cache-Control": "no-store" });
    }

    if (path.startsWith("/assets/")) {
      const res = await env.ASSETS.fetch(request);
      const cache = path.includes("/fonts/") ? "public, max-age=31536000, immutable" : "public, max-age=3600";
      return withHeaders(res, { "Cache-Control": res.ok ? cache : "no-store", "Content-Security-Policy": HOME_CSP });
    }

    return withHeaders(new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } }),
      { "Cache-Control": "no-store", "Content-Security-Policy": HOME_CSP });
  },
};
