/**
 * Client identity and per-client request limits for serve.mjs.
 *
 * Client address: the socket peer address, unless the peer is a trusted proxy.
 * Forwarded headers are read only when the immediate peer is trusted.
 * SIXPACK_TRUSTED_PROXIES is a comma-separated list of proxy addresses; the word
 * "loopback" means 127.0.0.0/8 and ::1, including IPv4-mapped ::ffff:127.0.0.1.
 * Default: loopback, because the public API is reached through a local tunnel
 * (cloudflared) that connects from loopback. Set it to an empty string to trust
 * no proxy.
 *
 * A forwarded value counts only when it is exactly one IP address.
 * CF-Connecting-IP wins when it is one address and that address is not itself a
 * trusted proxy. If the header is present but unusable, the peer is used and
 * X-Forwarded-For is not consulted. Otherwise only the rightmost X-Forwarded-For
 * entry is eligible. Entries to its left are ignored, so a client cannot hide a
 * chosen identity behind a trailing loopback hop.
 *
 * Limits, per client address, on /api/ requests:
 *   SIXPACK_MIN_INTERVAL_MS    minimum gap between two requests     default 200
 *   SIXPACK_RATE_PER_MIN       requests per rolling minute          default 120
 *   SIXPACK_WRITE_PER_MIN      non-GET requests per minute          default 60
 *   SIXPACK_HELPDESK_PER_MIN   helpdesk questions per minute        default 20
 *   SIXPACK_HELPDESK_PER_DAY   helpdesk questions per rolling day   default 120
 *   SIXPACK_MAX_CLIENTS        cap on tracked addresses             default 4096
 */

import net from "node:net";
import { normalizeIp } from "./grok/policy.mjs";

function envInt(env, name, fallback, min = 0) {
  const raw = env[name];
  if (raw === undefined || String(raw).trim() === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= min ? Math.floor(n) : fallback;
}

/** One IP address, or "" when the value is missing, a list, or not an address. */
export function canonicalIp(value) {
  const raw = String(value || "").trim();
  if (!raw || raw.includes(",")) return "";
  const s = normalizeIp(raw);
  if (!s || s === "unknown" || net.isIP(s) === 0) return "";
  return s;
}

export function isLoopback(ip) {
  const s = canonicalIp(ip);
  return s === "::1" || (net.isIP(s) === 4 && s.startsWith("127."));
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
  const p = canonicalIp(peer);
  if (!p) return false;
  for (const item of list) {
    if (item.toLowerCase() === "loopback") {
      if (isLoopback(p)) return true;
    } else if (canonicalIp(item) === p) {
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
  const peer = canonicalIp(req.socket?.remoteAddress) || "unknown";
  if (!isTrustedProxy(peer, list)) return peer;
  const cfRaw = headerValue(req, "cf-connecting-ip").trim();
  if (cfRaw) {
    const cf = canonicalIp(cfRaw);
    if (cf && !isTrustedProxy(cf, list)) return cf;
    return peer;
  }
  const xff = headerValue(req, "x-forwarded-for");
  if (xff.trim()) {
    const parts = xff
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const last = canonicalIp(parts[parts.length - 1] || "");
    if (last && !isTrustedProxy(last, list)) return last;
  }
  return peer;
}

/**
 * SI stream pictures are not API calls. GET and HEAD of /api/1984/stream/file/
 * are video byte ranges and are not counted. The shelf, the quote, and the open
 * link skip the minimum gap so a title can load, and they still count toward
 * the per-minute cap. A buy stays on the normal gap and the write cap.
 */

export function limitConfig(env = process.env) {
  return {
    minIntervalMs: envInt(env, "SIXPACK_MIN_INTERVAL_MS", 200),
    ratePerMin: envInt(env, "SIXPACK_RATE_PER_MIN", 120),
    writePerMin: envInt(env, "SIXPACK_WRITE_PER_MIN", 60),
    helpdeskPerMin: envInt(env, "SIXPACK_HELPDESK_PER_MIN", 20),
    helpdeskPerDay: envInt(env, "SIXPACK_HELPDESK_PER_DAY", 120, 1),
    windowMs: 60_000,
    dayMs: 24 * 60 * 60 * 1000,
    maxRows: envInt(env, "SIXPACK_MAX_CLIENTS", 4096, 1),
  };
}

export function createLimiter(config = limitConfig(), now = () => Date.now()) {
  const rows = new Map();
  const days = new Map();
  const windowMs = config.windowMs ?? 60_000;
  const dayMs = config.dayMs ?? 24 * 60 * 60 * 1000;
  const maxRows = config.maxRows ?? 4096;
  const helpdeskPerDay = config.helpdeskPerDay ?? 120;
  let lastSweep = 0;
  let lastDaySweep = 0;

  function sweep(t, force) {
    if (!force && t - lastSweep < windowMs && rows.size < maxRows) return;
    lastSweep = t;
    for (const [k, r] of rows) {
      const mark = r.seen || r.last || 0;
      if (!mark || t - mark > windowMs) rows.delete(k);
    }
  }

  function sweepDays(t, force) {
    if (!force && t - lastDaySweep < windowMs && days.size < maxRows) return;
    lastDaySweep = t;
    for (const [k, stamps] of days) {
      const fresh = stamps.filter((x) => t - x < dayMs);
      if (fresh.length === 0) days.delete(k);
      else if (fresh.length !== stamps.length) days.set(k, fresh);
    }
  }

  function check(ip, { method = "GET", pathname = "" } = {}) {
    const raw = String(pathname || "");
    const route = raw.length > 1 && raw.endsWith("/") ? raw.slice(0, -1) : raw;
    const read = method === "GET" || method === "HEAD";
    const stream = route === "/api/1984/stream" || route.startsWith("/api/1984/stream/");
    if (read && route.startsWith("/api/1984/stream/file/")) return { ok: true };
    const t = now();
    const key = canonicalIp(ip) || normalizeIp(ip) || "unknown";
    sweep(t, rows.size >= maxRows);
    let r = rows.get(key);
    if (!r) {
      if (rows.size >= maxRows) {
        return { ok: false, reason: "rate", retryAfterMs: windowMs };
      }
      r = { last: 0, seen: 0, all: [], writes: [], helpdesk: [] };
      rows.set(key, r);
    }
    r.seen = t;
    const gap = !(read && stream);
    if (gap && config.minIntervalMs > 0 && r.last && t - r.last < config.minIntervalMs) {
      return { ok: false, reason: "interval", retryAfterMs: config.minIntervalMs - (t - r.last) };
    }
    r.last = t;
    const within = (arr) => arr.filter((x) => t - x < windowMs);
    r.all = within(r.all);
    r.writes = within(r.writes);
    r.helpdesk = within(r.helpdesk);
    const isWrite = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
    const isHelpdesk = isWrite && route === "/api/grok";
    const retry = (arr, span) => Math.max(1, span - (t - arr[0]));
    if (r.all.length >= config.ratePerMin) return { ok: false, reason: "rate", retryAfterMs: retry(r.all, windowMs) };
    if (isWrite && r.writes.length >= config.writePerMin) {
      return { ok: false, reason: "write", retryAfterMs: retry(r.writes, windowMs) };
    }
    if (isHelpdesk && r.helpdesk.length >= config.helpdeskPerMin) {
      return { ok: false, reason: "helpdesk", retryAfterMs: retry(r.helpdesk, windowMs) };
    }
    let dayStamps = null;
    if (isHelpdesk && helpdeskPerDay > 0) {
      sweepDays(t, days.size >= maxRows);
      dayStamps = days.get(key) || [];
      dayStamps = dayStamps.filter((x) => t - x < dayMs);
      if (dayStamps.length === 0) {
        if (!days.has(key) && days.size >= maxRows) {
          return { ok: false, reason: "helpdesk-day", retryAfterMs: dayMs };
        }
      } else if (dayStamps.length >= helpdeskPerDay) {
        days.set(key, dayStamps);
        return { ok: false, reason: "helpdesk-day", retryAfterMs: retry(dayStamps, dayMs) };
      }
    }
    r.all.push(t);
    if (isWrite) r.writes.push(t);
    if (isHelpdesk) {
      r.helpdesk.push(t);
      if (helpdeskPerDay > 0) {
        const next = dayStamps || [];
        next.push(t);
        days.set(key, next);
      }
    }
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
