/**
 * Client identity and per-client request limits for serve.mjs.
 *
 * Client address: the socket peer address, unless the peer is a trusted proxy.
 * Forwarded headers (CF-Connecting-IP, then the last X-Forwarded-For entry) are
 * read only when the immediate peer is trusted. SIXPACK_TRUSTED_PROXIES is a
 * comma-separated list of proxy addresses; the word "loopback" means 127.0.0.0/8
 * and ::1. Default: loopback, because the public API is reached through a local
 * tunnel (cloudflared) that connects from loopback. Set it to an empty string to
 * trust no proxy.
 *
 * Limits, per client address, on /api/ requests:
 *   SIXPACK_MIN_INTERVAL_MS   minimum gap between two requests   default 200
 *   SIXPACK_RATE_PER_MIN      requests per rolling minute        default 120
 *   SIXPACK_WRITE_PER_MIN     non-GET requests per minute        default 60
 *   SIXPACK_HELPDESK_PER_MIN  helpdesk questions per minute      default 20
 */

import { normalizeIp } from "./grok/policy.mjs";

function envInt(env, name, fallback) {
  const raw = env[name];
  if (raw === undefined || String(raw).trim() === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

export function isLoopback(ip) {
  const s = normalizeIp(ip);
  return s === "::1" || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(s);
}

export function trustedProxies(env = process.env) {
  const raw = env.SIXPACK_TRUSTED_PROXIES;
  const text = raw === undefined ? "loopback" : String(raw);
  return text
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isTrustedProxy(peer, list) {
  const p = normalizeIp(peer);
  for (const item of list) {
    if (item.toLowerCase() === "loopback") {
      if (isLoopback(p)) return true;
    } else if (normalizeIp(item) === p) {
      return true;
    }
  }
  return false;
}

function headerValue(req, name) {
  const v = req.headers?.[name];
  if (Array.isArray(v)) return v.join(",");
  return typeof v === "string" ? v : "";
}

export function clientAddress(req, list = trustedProxies()) {
  const peer = normalizeIp(req.socket?.remoteAddress || "unknown");
  if (!isTrustedProxy(peer, list)) return peer;
  const cf = headerValue(req, "cf-connecting-ip").trim();
  if (cf) return normalizeIp(cf);
  const xff = headerValue(req, "x-forwarded-for");
  if (xff.trim()) {
    const parts = xff
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    // Walk from the right and skip trusted hops; the first untrusted address is the client.
    for (let i = parts.length - 1; i >= 0; i--) {
      if (!isTrustedProxy(parts[i], list)) return normalizeIp(parts[i]);
    }
  }
  return peer;
}

export function limitConfig(env = process.env) {
  return {
    minIntervalMs: envInt(env, "SIXPACK_MIN_INTERVAL_MS", 200),
    ratePerMin: envInt(env, "SIXPACK_RATE_PER_MIN", 120),
    writePerMin: envInt(env, "SIXPACK_WRITE_PER_MIN", 60),
    helpdeskPerMin: envInt(env, "SIXPACK_HELPDESK_PER_MIN", 20),
    windowMs: 60_000,
  };
}

export function createLimiter(config = limitConfig(), now = () => Date.now()) {
  const rows = new Map();
  let lastSweep = 0;

  function row(key) {
    let r = rows.get(key);
    if (!r) {
      r = { last: 0, all: [], writes: [], helpdesk: [] };
      rows.set(key, r);
    }
    return r;
  }

  function sweep(t) {
    if (t - lastSweep < config.windowMs) return;
    lastSweep = t;
    for (const [k, r] of rows) {
      if (t - r.last > config.windowMs) rows.delete(k);
    }
  }

  function check(ip, { method = "GET", pathname = "" } = {}) {
    const t = now();
    sweep(t);
    const r = row(normalizeIp(ip));
    if (config.minIntervalMs > 0 && r.last && t - r.last < config.minIntervalMs) {
      return { ok: false, reason: "interval", retryAfterMs: config.minIntervalMs - (t - r.last) };
    }
    r.last = t;
    const within = (arr) => arr.filter((x) => t - x < config.windowMs);
    r.all = within(r.all);
    r.writes = within(r.writes);
    r.helpdesk = within(r.helpdesk);
    const isWrite = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
    const isHelpdesk = isWrite && pathname === "/api/grok";
    const retry = (arr) => Math.max(1, config.windowMs - (t - arr[0]));
    if (r.all.length >= config.ratePerMin) return { ok: false, reason: "rate", retryAfterMs: retry(r.all) };
    if (isWrite && r.writes.length >= config.writePerMin) return { ok: false, reason: "write", retryAfterMs: retry(r.writes) };
    if (isHelpdesk && r.helpdesk.length >= config.helpdeskPerMin)
      return { ok: false, reason: "helpdesk", retryAfterMs: retry(r.helpdesk) };
    r.all.push(t);
    if (isWrite) r.writes.push(t);
    if (isHelpdesk) r.helpdesk.push(t);
    return { ok: true };
  }

  return { check, size: () => rows.size };
}

/** Extra CORS origins from SIXPACK_CORS_ORIGINS (comma-separated exact origins). Default: none. */
export function extraCorsOrigins(env = process.env) {
  return String(env.SIXPACK_CORS_ORIGINS || "")
    .split(",")
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter(Boolean);
}

export function isExtraCorsOrigin(origin, env = process.env) {
  return typeof origin === "string" && extraCorsOrigins(env).includes(origin);
}
