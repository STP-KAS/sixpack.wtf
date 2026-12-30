import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  clientAddress,
  createLimiter,
  isExtraCorsOrigin,
  limitConfig,
  trustedProxies,
} from "./server-limits.mjs";
import { grokCors } from "./grok/http.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));

function req(peer, headers = {}) {
  return { socket: { remoteAddress: peer }, headers };
}

// Documentation address ranges (RFC 5737) stand in for client addresses.
const CLIENT_A = "192.0.2.10";
const CLIENT_B = "198.51.100.20";
const SPOOF = "203.0.113.30";

test("trusted proxy list defaults to loopback and can be emptied", () => {
  assert.deepEqual(trustedProxies({}), ["loopback"]);
  assert.deepEqual(trustedProxies({ SIXPACK_TRUSTED_PROXIES: "" }), []);
  assert.deepEqual(trustedProxies({ SIXPACK_TRUSTED_PROXIES: "loopback, 192.0.2.1" }), ["loopback", "192.0.2.1"]);
});

test("spoofed forwarded headers from an untrusted peer are ignored", () => {
  const list = trustedProxies({});
  assert.equal(clientAddress(req(CLIENT_A, { "x-forwarded-for": SPOOF }), list), CLIENT_A);
  assert.equal(clientAddress(req(CLIENT_A, { "cf-connecting-ip": SPOOF }), list), CLIENT_A);
  assert.equal(clientAddress(req("::ffff:" + CLIENT_A, { "x-forwarded-for": SPOOF }), list), CLIENT_A);
  const none = trustedProxies({ SIXPACK_TRUSTED_PROXIES: "" });
  assert.equal(clientAddress(req("127.0.0.1", { "x-forwarded-for": SPOOF }), none), "127.0.0.1");
  assert.equal(clientAddress(req("127.0.0.1", { "cf-connecting-ip": SPOOF }), none), "127.0.0.1");
});

test("a trusted loopback tunnel hop supplies the client address", () => {
  const list = trustedProxies({});
  assert.equal(clientAddress(req("127.0.0.1", { "cf-connecting-ip": CLIENT_A, "x-forwarded-for": SPOOF }), list), CLIENT_A);
  assert.equal(clientAddress(req("::1", { "x-forwarded-for": CLIENT_B }), list), CLIENT_B);
  // Rightmost untrusted entry wins, so a client-prepended value is not used.
  assert.equal(clientAddress(req("127.0.0.1", { "x-forwarded-for": SPOOF + ", " + CLIENT_B }), list), CLIENT_B);
  assert.equal(clientAddress(req("127.0.0.1", {}), list), "127.0.0.1");
  // IPv4-mapped loopback is the same trusted hop Node reports on a dual-stack socket.
  assert.equal(clientAddress(req("::ffff:127.0.0.1", { "cf-connecting-ip": CLIENT_A }), list), CLIENT_A);
  assert.equal(clientAddress(req("::ffff:127.0.0.1", { "x-forwarded-for": CLIENT_B }), list), CLIENT_B);
});

test("a forwarded header cannot mint a new identity", () => {
  const list = trustedProxies({});
  assert.equal(clientAddress(req("127.0.0.1", { "cf-connecting-ip": "not-an-ip" }), list), "127.0.0.1");
  assert.equal(
    clientAddress(req("127.0.0.1", { "cf-connecting-ip": SPOOF + ", " + CLIENT_A, "x-forwarded-for": CLIENT_B }), list),
    "127.0.0.1"
  );
  assert.equal(clientAddress(req("127.0.0.1", { "cf-connecting-ip": "::ffff:127.0.0.1" }), list), "127.0.0.1");
  // A trailing loopback hop must not uncover the client-chosen entry to its left.
  assert.equal(clientAddress(req("127.0.0.1", { "x-forwarded-for": SPOOF + ", 127.0.0.1" }), list), "127.0.0.1");
  assert.equal(clientAddress(req("127.0.0.1", { "x-forwarded-for": SPOOF + ", ::ffff:127.0.0.1" }), list), "127.0.0.1");
  assert.equal(clientAddress(req("::ffff:127.0.0.1", { "x-forwarded-for": "127.999.1.1" }), list), "127.0.0.1");
});

test("default limits are 200 ms, 120/min, 60 writes/min, 20 helpdesk/min, 120 helpdesk/day", () => {
  assert.deepEqual(limitConfig({}), {
    minIntervalMs: 200,
    ratePerMin: 120,
    writePerMin: 60,
    helpdeskPerMin: 20,
    helpdeskPerDay: 120,
    windowMs: 60000,
    dayMs: 86400000,
    maxRows: 4096,
  });
  const cfg = limitConfig({
    SIXPACK_MIN_INTERVAL_MS: "50",
    SIXPACK_RATE_PER_MIN: "10",
    SIXPACK_WRITE_PER_MIN: "5",
    SIXPACK_HELPDESK_PER_MIN: "2",
    SIXPACK_HELPDESK_PER_DAY: "9",
  });
  assert.equal(cfg.minIntervalMs, 50);
  assert.equal(cfg.ratePerMin, 10);
  assert.equal(cfg.writePerMin, 5);
  assert.equal(cfg.helpdeskPerMin, 2);
  assert.equal(cfg.helpdeskPerDay, 9);
});

test("minimum gap between requests is enforced per client", () => {
  let t = 1_000_000;
  const lim = createLimiter({ minIntervalMs: 200, ratePerMin: 120, writePerMin: 60, helpdeskPerMin: 20, windowMs: 60000 }, () => t);
  assert.equal(lim.check(CLIENT_A, { method: "GET", pathname: "/api/1984" }).ok, true);
  t += 50;
  const second = lim.check(CLIENT_A, { method: "GET", pathname: "/api/1984" });
  assert.equal(second.ok, false);
  assert.equal(second.reason, "interval");
  assert.equal(lim.check(CLIENT_B, { method: "GET", pathname: "/api/1984" }).ok, true);
  t += 200;
  assert.equal(lim.check(CLIENT_A, { method: "GET", pathname: "/api/1984" }).ok, true);
});

test("SI stream pictures are not counted, and the shelf skips only the gap", () => {
  let t = 2_000_000;
  const media = createLimiter({ minIntervalMs: 200, ratePerMin: 3, writePerMin: 60, helpdeskPerMin: 20, windowMs: 60000 }, () => t);
  assert.equal(media.check(CLIENT_A, { method: "GET", pathname: "/api/1984" }).ok, true);
  for (let i = 0; i < 10; i++) {
    t += 5;
    assert.equal(media.check(CLIENT_A, { method: "GET", pathname: "/api/1984/stream/file/abc" }).ok, true);
    assert.equal(media.check(CLIENT_A, { method: "HEAD", pathname: "/api/1984/stream/file/abc" }).ok, true);
  }
  t += 200;
  assert.equal(media.check(CLIENT_A, { method: "GET", pathname: "/api/1984" }).ok, true);

  t = 3_000_000;
  const shelf = createLimiter({ minIntervalMs: 200, ratePerMin: 3, writePerMin: 60, helpdeskPerMin: 20, windowMs: 60000 }, () => t);
  assert.equal(shelf.check(CLIENT_A, { method: "GET", pathname: "/api/1984/stream" }).ok, true);
  t += 10;
  assert.equal(shelf.check(CLIENT_A, { method: "GET", pathname: "/api/1984/stream/quote" }).ok, true);
  t += 10;
  assert.equal(shelf.check(CLIENT_A, { method: "GET", pathname: "/api/1984/stream/open" }).ok, true);
  t += 10;
  const blocked = shelf.check(CLIENT_A, { method: "GET", pathname: "/api/1984" });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "interval");
  t += 200;
  const over = shelf.check(CLIENT_A, { method: "GET", pathname: "/api/1984/stream" });
  assert.equal(over.ok, false);
  assert.equal(over.reason, "rate");
  t += 200;
  const buy = shelf.check(CLIENT_A, { method: "POST", pathname: "/api/1984/stream/buy" });
  assert.equal(buy.ok, false);
  assert.equal(buy.reason, "rate");
});

test("per-minute caps are enforced: general, writes, helpdesk", () => {
  let t = 5_000_000;
  const cfg = { minIntervalMs: 0, ratePerMin: 10, writePerMin: 5, helpdeskPerMin: 2, windowMs: 60000 };
  const lim = createLimiter(cfg, () => t);
  for (let i = 0; i < 10; i++) {
    t += 1000;
    assert.equal(lim.check(CLIENT_A, { method: "GET", pathname: "/api/1984" }).ok, true, "get " + i);
  }
  t += 1000;
  const over = lim.check(CLIENT_A, { method: "GET", pathname: "/api/1984" });
  assert.equal(over.ok, false);
  assert.equal(over.reason, "rate");
  t += 60000;
  assert.equal(lim.check(CLIENT_A, { method: "GET", pathname: "/api/1984" }).ok, true);

  const w = createLimiter(cfg, () => t);
  for (let i = 0; i < 5; i++) {
    t += 1000;
    assert.equal(w.check(CLIENT_B, { method: "POST", pathname: "/api/1984/guest" }).ok, true, "write " + i);
  }
  t += 1000;
  const wOver = w.check(CLIENT_B, { method: "POST", pathname: "/api/1984/guest" });
  assert.equal(wOver.ok, false);
  assert.equal(wOver.reason, "write");

  const h = createLimiter(cfg, () => t);
  for (let i = 0; i < 2; i++) {
    t += 1000;
    assert.equal(h.check(SPOOF, { method: "POST", pathname: "/api/grok" }).ok, true, "helpdesk " + i);
  }
  t += 1000;
  const hOver = h.check(SPOOF, { method: "POST", pathname: "/api/grok" });
  assert.equal(hOver.ok, false);
  assert.equal(hOver.reason, "helpdesk");
});

test("helpdesk daily cap is its own day window", () => {
  let t = 8_000_000;
  const lim = createLimiter(
    {
      minIntervalMs: 0,
      ratePerMin: 100,
      writePerMin: 100,
      helpdeskPerMin: 5,
      helpdeskPerDay: 3,
      windowMs: 60000,
      dayMs: 86400000,
      maxRows: 100,
    },
    () => t
  );
  for (let i = 0; i < 3; i++) {
    t += 60000;
    assert.equal(lim.check(CLIENT_A, { method: "POST", pathname: "/api/grok" }).ok, true, "day " + i);
  }
  t += 60000;
  const over = lim.check(CLIENT_A, { method: "POST", pathname: "/api/grok" });
  assert.equal(over.ok, false);
  assert.equal(over.reason, "helpdesk-day");
  t += 86400000;
  assert.equal(lim.check(CLIENT_A, { method: "POST", pathname: "/api/grok" }).ok, true);
});

test("per-address maps evict idle rows and refuse to grow without a bound", () => {
  let t = 9_000_000;
  const lim = createLimiter(
    {
      minIntervalMs: 0,
      ratePerMin: 10,
      writePerMin: 10,
      helpdeskPerMin: 10,
      helpdeskPerDay: 10,
      windowMs: 1000,
      dayMs: 1000,
      maxRows: 2,
    },
    () => t
  );
  assert.equal(lim.check("192.0.2.1", { method: "GET", pathname: "/api/1984" }).ok, true);
  assert.equal(lim.check("192.0.2.2", { method: "GET", pathname: "/api/1984" }).ok, true);
  const blocked = lim.check("192.0.2.3", { method: "GET", pathname: "/api/1984" });
  assert.equal(blocked.ok, false);
  assert.equal(lim.size(), 2);
  t += 1001;
  assert.equal(lim.check("192.0.2.3", { method: "GET", pathname: "/api/1984" }).ok, true);
  assert.equal(lim.size(), 1);
});

test("CORS does not allow arbitrary disposable tunnel origins by default", () => {
  for (const origin of ["https://abc-def.trycloudflare.com", "https://xyz.loca.lt", "https://abc123.lhr.life"]) {
    const h = grokCors({ headers: { origin } });
    assert.equal(h["access-control-allow-origin"], undefined, origin);
  }
  assert.equal(grokCors({ headers: { origin: "https://sixpack.wtf" } })["access-control-allow-origin"], "https://sixpack.wtf");
  assert.equal(grokCors({ headers: { origin: "http://127.0.0.1:4020" } })["access-control-allow-origin"], "http://127.0.0.1:4020");
  assert.equal(isExtraCorsOrigin("https://abc-def.trycloudflare.com", {}), false);
  assert.equal(isExtraCorsOrigin("https://preview.example", { SIXPACK_CORS_ORIGINS: "https://preview.example" }), true);
});

async function waitFor(url, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.status) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("server did not start");
}

test("live local server: spoofed header ignored, gap and cap enforced", async () => {
  const port = 41000 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, ["serve.mjs"], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      SIXPACK_TRUSTED_PROXIES: "",
      SIXPACK_MIN_INTERVAL_MS: "300",
      SIXPACK_RATE_PER_MIN: "4",
      SIXPACK_WRITE_PER_MIN: "3",
      SIXPACK_HELPDESK_PER_MIN: "2",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const base = "http://127.0.0.1:" + port;
  try {
    await waitFor(base + "/grok.html");
    // Peer is loopback but no proxy is trusted: spoofed headers must not split the bucket.
    const a = await fetch(base + "/api/grok", {
      headers: { origin: "https://sixpack.wtf", "x-forwarded-for": CLIENT_A },
    });
    assert.equal(a.status, 200);
    assert.equal(a.headers.get("access-control-allow-origin"), "https://sixpack.wtf");
    const b = await fetch(base + "/api/grok", {
      headers: { origin: "https://sixpack.wtf", "x-forwarded-for": CLIENT_B, "cf-connecting-ip": SPOOF },
    });
    assert.equal(b.status, 429, "second request inside the minimum gap is refused");
    assert.equal(b.headers.get("access-control-allow-origin"), "https://sixpack.wtf");
    assert.match(b.headers.get("retry-after") || "", /^[1-9]/);
    await new Promise((r) => setTimeout(r, 350));
    const c = await fetch(base + "/api/grok", { headers: { "x-forwarded-for": SPOOF } });
    assert.equal(c.status, 200);
    let last = 0;
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r, 350));
      last = (await fetch(base + "/api/grok", { headers: { "x-forwarded-for": CLIENT_A } })).status;
    }
    assert.equal(last, 429, "cap of 4 per minute is enforced despite changing spoofed headers");
    const cors = await fetch(base + "/api/grok", { headers: { origin: "https://abc-def.trycloudflare.com" } });
    assert.equal(cors.headers.get("access-control-allow-origin"), null);
  } finally {
    child.kill("SIGTERM");
  }
});
