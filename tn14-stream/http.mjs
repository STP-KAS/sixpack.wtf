/** HTTP and SSE for the TN14 stream. Handlers catch their own failures. */

import {
  TX_MISS,
  clampLimit,
  isHex64,
  jsonStringify,
} from "./model.mjs";
import { tn14Service } from "./service.mjs";

function corsHeaders(allow) {
  if (!allow) return {};
  return {
    "access-control-allow-origin": allow,
    "access-control-allow-methods": "GET, OPTIONS",
    "access-control-allow-headers": "content-type, bypass-tunnel-reminder",
    vary: "Origin",
  };
}

function writeJson(res, status, body, tools, req) {
  if (res.writableEnded || res.headersSent) return;
  const allow = tools && typeof tools.allowOrigin === "function" ? tools.allowOrigin(req) : "";
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...corsHeaders(allow),
  };
  res.writeHead(status, headers);
  res.end(jsonStringify(body));
}

function fail(res, tools, req, status, error) {
  try {
    writeJson(res, status, { ok: false, error }, tools, req);
  } catch { /* the socket is already gone */ }
}

export function createTn14Handler(service) {
  return function handle(req, res, url, tools) {
    const run = route(service, req, res, url, tools || {});
    if (run && typeof run.catch === "function") {
      run.catch((err) => {
        console.error("tn14 stream request:", err && (err.message || err));
        fail(res, tools, req, 500, "TN14 stream request failed.");
      });
    }
  };
}

async function route(service, req, res, url, tools) {
  const path = url.pathname;
  const method = req.method || "GET";
  if (method === "OPTIONS") {
    writeJson(res, 204, {}, tools, req);
    return;
  }
  if (method !== "GET" && method !== "HEAD") {
    writeJson(res, 405, { ok: false, error: "GET only." }, tools, req);
    return;
  }
  if (path === "/api/tn14/stream") {
    if (method !== "GET") {
      writeJson(res, 405, { ok: false, error: "GET only." }, tools, req);
      return;
    }
    serveSse(service, req, res, tools);
    return;
  }
  if (path === "/api/tn14" || path === "/api/tn14/" || path === "/api/tn14/stats") {
    writeJson(res, 200, service.stats(), tools, req);
    return;
  }
  if (path === "/api/tn14/blocks") {
    const limit = clampLimit(url.searchParams.get("limit"), 50, 200);
    writeJson(res, 200, { ok: true, networkId: "testnet-14", blocks: service.blocks(limit) }, tools, req);
    return;
  }
  if (path === "/api/tn14/txs") {
    const limit = clampLimit(url.searchParams.get("limit"), 50, 200);
    writeJson(res, 200, {
      ok: true,
      networkId: "testnet-14",
      note: "Non-coinbase transactions kept in memory since this server started. Older txids need a dedicated indexer.",
      txs: service.txs(limit),
    }, tools, req);
    return;
  }
  const blockMatch = path.match(/^\/api\/tn14\/block\/([^/]+)$/);
  if (blockMatch) {
    let hash = blockMatch[1];
    try { hash = decodeURIComponent(hash); } catch { /* keep the raw segment */ }
    if (!isHex64(hash)) {
      writeJson(res, 400, { ok: false, error: "Block hash must be 64 hex characters." }, tools, req);
      return;
    }
    const body = await service.block(hash.toLowerCase());
    writeJson(res, body && body.ok ? 200 : (body && body.status) || 404, body, tools, req);
    return;
  }
  const txMatch = path.match(/^\/api\/tn14\/tx\/([^/]+)$/);
  if (txMatch) {
    let txid = txMatch[1];
    try { txid = decodeURIComponent(txid); } catch { /* keep the raw segment */ }
    if (!isHex64(txid)) {
      writeJson(res, 400, { ok: false, error: "Transaction id must be 64 hex characters." }, tools, req);
      return;
    }
    const body = service.tx(txid.toLowerCase());
    writeJson(res, body && body.ok ? 200 : (body && body.status) || 404, body || { ok: false, error: TX_MISS }, tools, req);
    return;
  }
  const addrMatch = path.match(/^\/api\/tn14\/address\/(.+)$/);
  if (addrMatch) {
    let addr = addrMatch[1];
    try { addr = decodeURIComponent(addr); } catch { /* keep the raw segment */ }
    const body = await service.address(addr);
    writeJson(res, body && body.ok ? 200 : (body && body.status) || 400, body, tools, req);
    return;
  }
  writeJson(res, 404, { ok: false, error: "No such TN14 route." }, tools, req);
}

function serveSse(service, req, res, tools) {
  const allow = tools && typeof tools.allowOrigin === "function" ? tools.allowOrigin(req) : "";
  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-store",
    connection: "keep-alive",
    "x-accel-buffering": "no",
    ...corsHeaders(allow),
  });
  let statsTimer = null;
  let ping = null;
  let closed = false;
  function cleanup() {
    if (closed) return;
    closed = true;
    if (statsTimer) clearInterval(statsTimer);
    if (ping) clearInterval(ping);
    try { service.off("block", onBlock); } catch { /* listener already gone */ }
  }
  const write = (chunk) => {
    try { res.write(chunk); } catch { cleanup(); }
  };
  const onBlock = (block) => {
    try { write("event: block\ndata: " + jsonStringify(block) + "\n\n"); } catch { cleanup(); }
  };
  service.on("block", onBlock);
  try {
    write("retry: 2000\n\n");
    write("event: stats\ndata: " + jsonStringify(service.stats()) + "\n\n");
  } catch { cleanup(); }
  statsTimer = setInterval(() => {
    try { write("event: stats\ndata: " + jsonStringify(service.stats()) + "\n\n"); } catch { cleanup(); }
  }, 2000);
  ping = setInterval(() => write(": keepalive\n\n"), 15000);
  if (statsTimer.unref) statsTimer.unref();
  if (ping.unref) ping.unref();
  req.on("close", cleanup);
  res.on("close", cleanup);
}

export function handleTn14Request(req, res, url, tools) {
  try {
    createTn14Handler(tn14Service())(req, res, url, tools);
  } catch (err) {
    console.error("tn14 stream request:", err && (err.message || err));
    fail(res, tools, req, 500, "TN14 stream request failed.");
  }
}
