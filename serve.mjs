#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleGrokRequest } from "./grok/http.mjs";
import { handle1984Request, service1984 } from "./1984/service.mjs";
import { handleRevisitedRequest } from "./revisited/desk.mjs";
import { pipeVideo } from "./1984/stream-file.mjs";
import { clientAddress, createLimiter, isExtraCorsOrigin, trustedProxies } from "./server-limits.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 4020);
const HOST = process.env.HOST ?? "127.0.0.1";
const ISHUM = process.env.ISHUM ?? "http://127.0.0.1:8090";
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".mp4": "video/mp4",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function allowOrigin(req) {
  const origin = req && req.headers && req.headers.origin;
  return origin === "http://127.0.0.1:4020" ||
    origin === "http://127.0.0.1:4021" ||
    origin === "http://localhost:4020" ||
    origin === "http://localhost:4021" ||
    origin === "https://sixpack.wtf" ||
    origin === "https://www.sixpack.wtf" ||
    isExtraCorsOrigin(origin)
    ? origin
    : "";
}

function sendJson(res, status, body, req) {
  const allow = allowOrigin(req);
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  };
  if (allow) {
    headers["access-control-allow-origin"] = allow;
    headers["access-control-allow-methods"] = "GET, POST, OPTIONS";
    headers["access-control-allow-headers"] = "content-type, bypass-tunnel-reminder";
    headers.vary = "Origin";
  }
  const data = JSON.stringify(body);
  res.writeHead(status, headers);
  res.end(data);
}

function streamCors(req) {
  const allow = allowOrigin(req);
  if (!allow) return {};
  return {
    "access-control-allow-origin": allow,
    "access-control-allow-methods": "GET, HEAD, OPTIONS",
    "access-control-allow-headers": "content-type, bypass-tunnel-reminder, range",
    "access-control-expose-headers": "content-length, content-range, accept-ranges",
    vary: "Origin",
  };
}

function serveStreamFile(req, res, url) {
  const cors = streamCors(req);
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors);
    res.end();
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, cors);
    res.end();
    return;
  }
  const ticket = decodeURIComponent(url.pathname.slice("/api/1984/stream/file/".length)).split("/")[0];
  const filePath = service1984().streamFile(ticket);
  if (!filePath) {
    res.writeHead(404, { ...cors, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(JSON.stringify({ ok: false, error: "That play link has expired. Open the title again." }));
    return;
  }
  pipeVideo(req, res, filePath, cors);
}

const TRUSTED_PROXIES = trustedProxies();
const limiter = createLimiter();

function clientIp(req) {
  return clientAddress(req, TRUSTED_PROXIES);
}

function limitApi(req, res, url) {
  if (req.method === "OPTIONS") return false;
  const verdict = limiter.check(clientIp(req), { method: req.method, pathname: url.pathname });
  if (verdict.ok) return false;
  const allow = allowOrigin(req);
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "retry-after": String(Math.max(1, Math.ceil(verdict.retryAfterMs / 1000))),
  };
  if (allow) {
    headers["access-control-allow-origin"] = allow;
    headers.vary = "Origin";
  }
  res.writeHead(429, headers);
  res.end(JSON.stringify({ ok: false, error: "Slow down. Too many requests from this address." }));
  req.resume();
  return true;
}

http
  .createServer((req, res) => {
    const url = new URL(req.url ?? "/", `http://${HOST}:${PORT}`);
    if (url.pathname === "/api" || url.pathname.startsWith("/api/") || url.pathname === "/ishum" || url.pathname.startsWith("/ishum/")) {
      if (limitApi(req, res, url)) return;
    }
    if (url.pathname.startsWith("/api/1984/stream/file/")) {
      serveStreamFile(req, res, url);
      return;
    }
    if (url.pathname === "/api/kworld" || url.pathname.startsWith("/api/kworld/")) {
      url.pathname = "/api/1984" + url.pathname.slice("/api/kworld".length);
    }
    if (url.pathname === "/api/revisited" || url.pathname.startsWith("/api/revisited/")) {
      handleRevisitedRequest(req, res, url, { readBody, sendJson, clientIp });
      return;
    }
    if (url.pathname === "/api/1984" || url.pathname.startsWith("/api/1984/")) {
      handle1984Request(req, res, url, { readBody, sendJson, clientIp });
      return;
    }
    if (url.pathname === "/api/grok" || url.pathname.startsWith("/api/grok/")) {
      handleGrokRequest(req, res, url, { readBody, clientIp });
      return;
    }
    if (url.pathname === "/ishum" || url.pathname.startsWith("/ishum/")) {
      const target = ISHUM + url.pathname.replace(/^\/ishum/, "") + url.search;
      http
        .get(target, (up) => {
          res.writeHead(up.statusCode ?? 502, up.headers);
          up.pipe(res);
        })
        .on("error", () => {
          res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
          res.end("original till not running at " + ISHUM);
        });
      return;
    }
    let filePath = decodeURIComponent(url.pathname);
    if (filePath.endsWith("/")) filePath += "index.html";
    if (filePath === "/") filePath = "/index.html";
    if (filePath === "/1984/stream-media" || filePath.startsWith("/1984/stream-media/")) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("not found");
      return;
    }
    const resolved = path.normalize(path.join(root, filePath));
    if (!resolved.startsWith(root)) {
      res.writeHead(400);
      res.end();
      return;
    }
    fs.readFile(resolved, (err, data) => {
      if (err) {
        const fallback = path.join(root, "404.html");
        fs.readFile(fallback, (e2, body) => {
          res.writeHead(404, { "content-type": "text/html; charset=utf-8" });
          res.end(e2 ? "not found" : body);
        });
        return;
      }
      const type = TYPES[path.extname(resolved)] ?? "application/octet-stream";
      res.writeHead(200, { "content-type": type });
      res.end(data);
    });
  })
  .listen(PORT, HOST, () => {
    service1984();
    console.log(`http://${HOST}:${PORT}/`);
    console.log(`http://${HOST}:${PORT}/till.html`);
    console.log(`http://${HOST}:${PORT}/x402.html`);
    console.log(`http://${HOST}:${PORT}/grok.html`);
    console.log(`http://${HOST}:${PORT}/1984.html`);
  });
