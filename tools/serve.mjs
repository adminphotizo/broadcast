// Local preview that runs the real Worker code against dist/ (no wrangler needed).
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import worker from "../worker/index.js";
const DIST = new URL("../dist/", import.meta.url).pathname;
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".png": "image/png", ".woff2": "font/woff2" };
const ASSETS = { async fetch(req) {
  const p = normalize(decodeURIComponent(new URL(req.url).pathname)).replace(/^(\.\.[/\\])+/, "");
  try { return new Response(await readFile(join(DIST, p)), { headers: { "Content-Type": TYPES[extname(p)] || "application/octet-stream" } }); }
  catch { return new Response("Not found", { status: 404 }); }
} };
const port = Number(process.env.PORT || 8787);
http.createServer(async (req, res) => {
  const r = await worker.fetch(new Request(`http://localhost:${port}${req.url}`, { method: req.method }), { ASSETS, ACCESS_AUD: process.env.ACCESS_AUD });
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, () => console.log(`http://localhost:${port}`));
