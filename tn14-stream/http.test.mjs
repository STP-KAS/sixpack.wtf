import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createTn14Handler } from "./http.mjs";
import { TX_MISS } from "./model.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HASH = "ab".repeat(32);

function fakeService() {
  const listeners = new Set();
  return {
    listeners,
    stats() {
      return { ok: true, networkId: "testnet-14", daaScore: 12n, bps: 1.5, tps: 0.25 };
    },
    blocks(limit) {
      return [{ hash: HASH, daaScore: "12", txCount: 2, nonCoinbaseCount: 1 }].slice(0, limit);
    },
    txs() {
      return [{ txid: "cd".repeat(32), isCoinbase: false }];
    },
    async block(hash) {
      if (hash === HASH) return { ok: true, source: "ring", block: { hash } };
      return { ok: false, status: 404, error: "That block is not in the ring buffer and the node did not return it." };
    },
    tx() {
      return { ok: false, status: 404, error: TX_MISS };
    },
    async address(addr) {
      if (!String(addr).toLowerCase().startsWith("kaspatest:")) {
        return { ok: false, status: 400, error: "A kaspatest: address is required. Mainnet addresses are refused." };
      }
      return {
        ok: true,
        networkId: "testnet-14",
        address: addr,
        sompi: "300",
        tkas: "0.000003",
        utxoCount: 150,
        preview: Array.from({ length: 100 }, (_item, index) => ({ index, amount: "2" })),
        previewCap: 100,
        truncated: true,
      };
    },
    on(_type, fn) { listeners.add(fn); },
    off(_type, fn) { listeners.delete(fn); },
  };
}

async function listen(handler) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    handler(req, res, url, { allowOrigin: () => "http://127.0.0.1:4021" });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

function get(port, pathname, method = "GET") {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port, path: pathname, method }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch { json = null; }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on("error", reject);
    req.end();
  });
}

test("TN14 routes return json, cap previews, and explain a missing txid", async () => {
  const service = fakeService();
  const server = await listen(createTn14Handler(service));
  const port = server.address().port;
  try {
    const stats = await get(port, "/api/tn14/stats");
    assert.equal(stats.status, 200);
    assert.equal(stats.json.networkId, "testnet-14");
    assert.equal(stats.json.daaScore, "12");
    assert.equal(stats.headers["access-control-allow-origin"], "http://127.0.0.1:4021");
    const blocks = await get(port, "/api/tn14/blocks?limit=50");
    assert.equal(blocks.status, 200);
    assert.equal(blocks.json.blocks[0].hash, HASH);
    const txs = await get(port, "/api/tn14/txs?limit=50");
    assert.equal(txs.json.txs[0].isCoinbase, false);
    assert.match(txs.json.note, /indexer/);
    const block = await get(port, "/api/tn14/block/" + HASH);
    assert.equal(block.json.block.hash, HASH);
    const missingBlock = await get(port, "/api/tn14/block/" + "ff".repeat(32));
    assert.equal(missingBlock.status, 404);
    const bad = await get(port, "/api/tn14/block/zz");
    assert.equal(bad.status, 400);
    const tx = await get(port, "/api/tn14/tx/" + "cd".repeat(32));
    assert.equal(tx.status, 404);
    assert.match(tx.json.error, /dedicated indexer/);
    const address = await get(port, "/api/tn14/address/" + encodeURIComponent("kaspatest:qp4example"));
    assert.equal(address.status, 200);
    assert.equal(address.json.utxoCount, 150);
    assert.equal(address.json.sompi, "300");
    assert.equal(address.json.preview.length, 100);
    assert.equal(address.json.truncated, true);
    const mainnet = await get(port, "/api/tn14/address/" + encodeURIComponent("kaspa:qqqq"));
    assert.equal(mainnet.status, 400);
    const post = await get(port, "/api/tn14/stats", "POST");
    assert.equal(post.status, 405);
    const nope = await get(port, "/api/tn14/nope");
    assert.equal(nope.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("sse sends stats and block events and drops the listener on disconnect", async () => {
  const service = fakeService();
  const server = await listen(createTn14Handler(service));
  const port = server.address().port;
  try {
    const seen = await new Promise((resolve, reject) => {
      const req = http.get({ hostname: "127.0.0.1", port, path: "/api/tn14/stream" }, (res) => {
        assert.equal(res.statusCode, 200);
        assert.match(String(res.headers["content-type"]), /text\/event-stream/);
        let buf = "";
        res.on("data", (chunk) => {
          buf += chunk.toString("utf8");
          if (buf.includes("event: stats") && service.listeners.size === 1 && !buf.includes("event: block")) {
            for (const fn of service.listeners) fn({ hash: HASH, daaScore: "13" });
          }
          if (buf.includes("event: block") && buf.includes(": keepalive") === false && buf.includes("event: block")) {
            req.destroy();
            resolve(buf);
          }
        });
      });
      req.on("error", (err) => {
        if (err.code !== "ECONNRESET") reject(err);
      });
      setTimeout(() => reject(new Error("sse timed out")), 2000);
    });
    assert.match(seen, /event: stats/);
    assert.match(seen, /"networkId":"testnet-14"/);
    assert.match(seen, /event: block/);
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(service.listeners.size, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("a throwing stats read becomes JSON and does not escape the handler", async () => {
  const service = fakeService();
  service.stats = () => { throw new Error("boom"); };
  const server = await listen(createTn14Handler(service));
  const port = server.address().port;
  try {
    const res = await get(port, "/api/tn14/stats");
    assert.equal(res.status, 500);
    assert.equal(res.json.ok, false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("the page, nav, and intro stay on Testnet-14 with no outside stream calls", () => {
  const nav = fs.readFileSync(path.join(root, "nav.js"), "utf8");
  const intro = fs.readFileSync(path.join(root, "intro.js"), "utf8");
  const html = fs.readFileSync(path.join(root, "tn14-stream.html"), "utf8");
  const js = fs.readFileSync(path.join(root, "tn14-stream.js"), "utf8");
  const css = fs.readFileSync(path.join(root, "tn14-stream.css"), "utf8");
  const serve = fs.readFileSync(path.join(root, "serve.mjs"), "utf8");
  assert.match(nav, /tn14-stream\.html/);
  assert.match(nav, /TN14 Stream/);
  assert.match(nav, /file !== "tn14-stream\.html"/);
  assert.match(intro, /tn14-stream\.html/);
  assert.match(html, /Kaspa Testnet-14 Live Stream/);
  assert.match(html, /no monetary value/i);
  assert.match(html, /Testnet-14/);
  assert.match(serve, /\/api\/tn14/);
  assert.match(serve, /handle1984Request/);
  const blob = [html, js, css].join("\n");
  // The top disclaimer links out to supertypo's explorers; links are fine, loading or calling them is not.
  assert.doesNotMatch([js, css].join("\n"), /api-tn10\.kaspa\.org|tn10\.kaspa\.stream|explorer-tn10|unpkg\.com|jsdelivr|googleapis/i);
  assert.doesNotMatch(html, /api-tn10\.kaspa\.org|explorer-tn10|unpkg\.com|jsdelivr|googleapis/i);
  assert.doesNotMatch(html, /<(script|link|iframe|img)[^>]+kaspa\.stream/i);
  assert.match(html, /<aside class="stream-note"/);
  assert.ok(html.indexOf('<aside class="stream-note"') < html.indexOf("<h1>"), "disclaimer sits above the heading");
  for (const href of ["https://kaspa.stream/", "https://tn10.kaspa.stream/", "https://tn14.kaspa.stream/"]) {
    assert.ok(html.includes('href="' + href + '" target="_blank" rel="noopener noreferrer"'), href);
  }
  assert.doesNotMatch(js.replace("http://www.w3.org/2000/svg", ""), /https?:\/\//i);
});
