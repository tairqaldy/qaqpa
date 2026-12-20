// The public edge when the API is reached through a Cloudflare tunnel (docs/production.md, "Vercel and a tunnel"):
//   cloudflared -> this (127.0.0.1:3102) -> apps/server (127.0.0.1:3101)
// It passes /api/* only, answers 404 for /api/admin* and /api/demo* (those stay on the owner's machine, as the
// Caddy edge does for Funnel), and replaces X-Forwarded-For with the address Cloudflare saw (CF-Connecting-IP),
// so with TRUST_PROXY=1 the API's rate limits key on that and not on a header any client can write.
// Run: node infra/tunnel-edge.mjs   (EDGE_PORT, API_PORT to change the ports)
import http from "node:http";

const UP = { host: "127.0.0.1", port: Number(process.env.API_PORT || 3101) };
const PORT = Number(process.env.EDGE_PORT || 3102);
const BLOCKED = /^\/api\/(admin|demo)(\/|$)/;

function publicPath(url) {
  let path = (url || "/").split("?")[0];
  try { path = decodeURIComponent(path); } catch { return null; }
  path = path.replace(/\\/g, "/").replace(/\/{2,}/g, "/").toLowerCase();
  if (!path.startsWith("/api/") || BLOCKED.test(path) || path.split("/").includes("..")) return null;
  return path;
}

http
  .createServer((req, res) => {
    if (!publicPath(req.url)) {
      res.writeHead(404, { "content-type": "text/plain", "cache-control": "no-store" });
      return res.end("not found\n");
    }
    const headers = { ...req.headers, host: `${UP.host}:${UP.port}` };
    delete headers["x-forwarded-for"];
    const ip = req.headers["cf-connecting-ip"];
    if (typeof ip === "string" && ip) headers["x-forwarded-for"] = ip;
    const up = http.request({ ...UP, method: req.method, path: req.url, headers }, (r) => {
      res.writeHead(r.statusCode || 502, r.headers);
      r.pipe(res);
    });
    up.on("error", () => {
      if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain" });
      res.end("API unavailable\n");
    });
    req.pipe(up);
  })
  .listen(PORT, "127.0.0.1", () => console.log(`tunnel edge on 127.0.0.1:${PORT} -> ${UP.host}:${UP.port}`));
