/** Local Desk TN14 Borsh wRPC. Testnet-14 only. No keys.
 * A dropped socket or a bad RPC answer is caught here and never thrown into serve.mjs. */

import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  PREVIEW_CAP,
  applyBlockRecord,
  asString,
  blockFromEvent,
  createRing,
  formatDifficulty,
  formatHashrate,
  formatTkas,
  isTn14,
  networkName,
  publicBlock,
  publicTx,
  ringStats,
  rollingRates,
  shouldPoll,
  summarizeUtxos,
  TX_MISS,
} from "./model.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SDK = path.join(ROOT, "kaspa-wasm32-sdk");
const WASM = process.env.KASPA_WASM || path.join(SDK, "nodejs", "kaspa", "kaspa.js");
const WS_FROM =
  process.env.KASPA_WS_FROM ||
  path.join(SDK, "examples", "nodejs", "javascript", "transactions", "simple-transaction.js");
const RPC_URL = "ws://127.0.0.1:17210";
const NETWORK = "testnet-14";
const SEED_MAX = 30;
const POLL_CAP = 40;

let kaspaPromise = null;

export async function loadKaspaSdk() {
  if (!kaspaPromise) {
    kaspaPromise = (async () => {
      const require = createRequire(pathToFileURL(WS_FROM).href);
      globalThis.WebSocket = require("websocket").w3cwebsocket;
      const kaspa = await import(pathToFileURL(WASM).href);
      kaspa.initConsolePanicHook?.();
      return kaspa;
    })();
  }
  return kaspaPromise;
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(label)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function emptyStats() {
  return {
    ok: true,
    networkId: NETWORK,
    daaScore: null,
    blueScore: null,
    blockCount: null,
    headerCount: null,
    bps: 0,
    tps: 0,
    windowMs: 10000,
    blocksInWindow: 0,
    nonCoinbaseTxsInWindow: 0,
    mempoolSize: null,
    peerCount: null,
    difficulty: null,
    difficultyText: null,
    hashrate: null,
    hashrateText: null,
    circulatingSupply: null,
    nodeVersion: null,
    synced: null,
    rpc: { connected: false, mode: "down", lastError: "" },
    ring: ringStats(createRing()),
  };
}

export function createTn14Service(deps = {}) {
  const loadSdk = deps.loadSdk || loadKaspaSdk;
  const url = deps.url || RPC_URL;
  const now = deps.now || Date.now;
  const setTimer = deps.setInterval || setInterval;
  const clearTimer = deps.clearInterval || clearInterval;
  const ring = createRing();
  const emitter = new EventEmitter();
  emitter.setMaxListeners(0);
  const quiet = deps.quiet !== false;

  let client = null;
  let generation = 0;
  let opening = null;
  let connected = false;
  let mode = "down";
  let refused = false;
  let stopped = false;
  let started = false;
  let lastError = "";
  let lastLog = 0;
  let lastBlockAt = 0;
  let lastEventDaa = "0";
  let daaScore = "0";
  let downSince = 0;
  let pollTimer = null;
  let statsTimer = null;
  let polling = false;
  let statsBusy = false;
  let statsCache = emptyStats();

  function note(err) {
    lastError = String(err && (err.message || err) || "rpc error").slice(0, 280);
    const at = now();
    if (!quiet && at - lastLog > 10000) {
      lastLog = at;
      console.error("tn14 stream:", lastError);
    }
  }

  function snapshot() {
    const rates = rollingRates(ring.blocks, now());
    const body = {
      ...statsCache,
      ok: true,
      networkId: NETWORK,
      bps: rates.bps,
      tps: rates.tps,
      windowMs: rates.windowMs,
      blocksInWindow: rates.blocksInWindow,
      nonCoinbaseTxsInWindow: rates.nonCoinbaseTxsInWindow,
      rpc: { connected, mode, lastError },
      ring: ringStats(ring),
    };
    body.difficultyText = formatDifficulty(body.difficulty);
    body.hashrateText = formatHashrate(body.hashrate);
    return body;
  }

  function accept(raw) {
    try {
      const ready = raw && typeof raw.hash === "string" && Array.isArray(raw.transactions) && !raw.header;
      const block = ready ? raw : blockFromEvent(raw && raw.header ? { block: raw } : raw);
      if (!block) return false;
      if (!applyBlockRecord(ring, block)) return false;
      lastBlockAt = now();
      if (asBigIntSafe(block.daaScore) > asBigIntSafe(lastEventDaa)) lastEventDaa = block.daaScore || "0";
      emitter.emit("block", publicBlock(block, false));
      return true;
    } catch (err) {
      note(err);
      return false;
    }
  }

  async function dropClient() {
    const old = client;
    client = null;
    connected = false;
    generation += 1;
    if (mode === "live") mode = "down";
    if (!old) return;
    try { old.removeAllEventListeners?.(); } catch { /* already closed */ }
    try { await old.disconnect(); } catch { /* already closed */ }
  }

  async function seed(rpc, gen) {
    let hash = "";
    try {
      const sink = await rpc.getSink();
      if (gen !== generation || stopped) return;
      hash = String((sink && sink.sink) || "").toLowerCase();
    } catch (err) {
      note(err);
      return;
    }
    const found = [];
    for (let i = 0; i < SEED_MAX && hash; i += 1) {
      if (gen !== generation || stopped) return;
      if (ring.blockByHash.has(hash)) break;
      let res;
      try {
        res = await rpc.getBlock({ hash, includeTransactions: true });
      } catch (err) {
        note(err);
        break;
      }
      const block = blockFromEvent(res);
      if (!block) break;
      found.push(block);
      hash = block.selectedParentHash || "";
    }
    found.sort((a, b) => {
      const diff = asBigIntSafe(a.daaScore) - asBigIntSafe(b.daaScore);
      if (diff < 0n) return -1;
      if (diff > 0n) return 1;
      return (a.timestamp || 0) - (b.timestamp || 0);
    });
    for (const block of found) accept(block);
  }

  function refuse(name) {
    refused = true;
    connected = false;
    mode = "down";
    note(new Error("Refusing network " + (name || "unknown") + ". This stream is Testnet-14 only."));
  }

  async function onConnect(rpc, gen) {
    try {
      const info = await rpc.getServerInfo();
      if (gen !== generation || stopped) return;
      const name = networkName(info && info.networkId);
      if (!isTn14(name)) {
        refuse(name);
        await dropClient();
        return;
      }
      connected = true;
      downSince = 0;
      lastError = "";
      try {
        await rpc.subscribeBlockAdded();
        if (gen !== generation || stopped) return;
        mode = "live";
      } catch (err) {
        note(err);
        mode = "polling";
      }
      await refreshStats();
      await seed(rpc, gen);
    } catch (err) {
      if (gen !== generation || stopped) return;
      note(err);
      connected = false;
      mode = "polling";
    }
  }

  async function open() {
    if (stopped || refused) return;
    if (client && connected) return;
    if (opening) return opening;
    const gen = ++generation;
    opening = (async () => {
      let rpc = null;
      try {
        const kaspa = await loadSdk();
        if (stopped || refused || gen !== generation) return;
        if (client) {
          const old = client;
          client = null;
          connected = false;
          try { old.removeAllEventListeners?.(); } catch { /* already closed */ }
          try { await old.disconnect(); } catch { /* already closed */ }
        }
        if (stopped || refused || gen !== generation) return;
        rpc = new kaspa.RpcClient({
          url,
          encoding: kaspa.Encoding.Borsh,
          networkId: NETWORK,
        });
        rpc.addEventListener("connect", () => {
          if (gen !== generation || stopped) return;
          onConnect(rpc, gen).catch((err) => note(err));
        });
        rpc.addEventListener("disconnect", () => {
          if (gen !== generation) return;
          connected = false;
          if (!downSince) downSince = now();
          if (mode === "live") mode = "polling";
        });
        rpc.addEventListener("block-added", (event) => {
          if (gen !== generation || stopped) return;
          if (accept(event)) mode = "live";
        });
        client = rpc;
        downSince = now();
        await withTimeout(rpc.connect(), 8000, "The local Testnet-14 node did not answer.");
      } catch (err) {
        note(err);
        connected = false;
        mode = "down";
        if (client === rpc) client = null;
        if (rpc) {
          try { rpc.removeAllEventListeners?.(); } catch { /* already closed */ }
          try { await rpc.disconnect(); } catch { /* already closed */ }
        }
      }
    })().finally(() => {
      if (opening) opening = null;
    });
    return opening;
  }

  async function pollOnce() {
    if (polling || stopped || refused) return;
    const rpc = client;
    const gen = generation;
    if (!rpc) return;
    polling = true;
    try {
      const dag = await rpc.getBlockDagInfo();
      if (gen !== generation || stopped) return;
      const name = networkName(dag && dag.network);
      if (name && !isTn14(name)) {
        refuse(name);
        await dropClient();
        return;
      }
      if (dag && dag.virtualDaaScore != null) daaScore = asString(dag.virtualDaaScore);
      const sink = String((dag && dag.sink) || "").toLowerCase();
      const cursor = (ring.blocks[0] && ring.blocks[0].hash) || "";
      if (cursor && sink && cursor !== sink && rpc.getBlocks) {
        try {
          const page = await rpc.getBlocks({
            lowHash: cursor,
            includeBlocks: true,
            includeTransactions: true,
          });
          if (gen !== generation || stopped) return;
          const blocks = ((page && page.blocks) || []).slice(-POLL_CAP);
          for (const raw of blocks) accept(raw);
        } catch (err) {
          note(err);
        }
      }
      const want = [];
      if (sink) want.push(sink);
      for (const hash of ((dag && dag.virtualParentHashes) || []).slice(0, 6)) want.push(String(hash).toLowerCase());
      for (const hash of want) {
        if (!hash || ring.blockByHash.has(hash)) continue;
        if (gen !== generation || stopped) return;
        try {
          const res = await rpc.getBlock({ hash, includeTransactions: true });
          if (gen !== generation || stopped) return;
          accept(res);
        } catch (err) {
          note(err);
        }
      }
      try {
        await rpc.subscribeBlockAdded();
      } catch (err) {
        note(err);
        if (mode === "live") mode = "polling";
      }
    } catch (err) {
      note(err);
      connected = false;
      mode = "down";
      if (client === rpc) await dropClient();
    } finally {
      polling = false;
    }
  }

  async function refreshStats() {
    if (statsBusy) return snapshot();
    statsBusy = true;
    const rpc = client;
    const next = { ...statsCache, ok: true, networkId: NETWORK, rpc: { connected, mode, lastError }, ring: ringStats(ring) };
    try {
      if (!rpc || !connected) {
        statsCache = next;
        return snapshot();
      }
      const [server, dag, blue, info, peers, supply, rate] = await Promise.all([
        rpc.getServerInfo().catch((err) => { note(err); return null; }),
        rpc.getBlockDagInfo().catch((err) => { note(err); return null; }),
        rpc.getSinkBlueScore ? rpc.getSinkBlueScore().catch(() => null) : null,
        rpc.getInfo ? rpc.getInfo().catch(() => null) : null,
        rpc.getConnectedPeerInfo ? rpc.getConnectedPeerInfo().catch(() => null) : null,
        rpc.getCoinSupply ? rpc.getCoinSupply().catch(() => null) : null,
        rpc.estimateNetworkHashesPerSecond
          ? rpc.estimateNetworkHashesPerSecond({ windowSize: 1000 }).catch(() => null)
          : null,
      ]);
      if (stopped) return snapshot();
      if (server) {
        const name = networkName(server.networkId);
        if (!isTn14(name)) {
          refuse(name);
          await dropClient();
          next.rpc = { connected, mode, lastError };
          statsCache = next;
          return snapshot();
        }
        next.nodeVersion = server.serverVersion ? String(server.serverVersion) : null;
        next.synced = Boolean(server.isSynced);
      }
      if (dag) {
        const name = networkName(dag.network);
        if (name && !isTn14(name)) {
          refuse(name);
          await dropClient();
          next.rpc = { connected, mode, lastError };
          statsCache = next;
          return snapshot();
        }
        next.daaScore = dag.virtualDaaScore == null ? null : asString(dag.virtualDaaScore);
        next.blockCount = dag.blockCount == null ? null : asString(dag.blockCount);
        next.headerCount = dag.headerCount == null ? null : asString(dag.headerCount);
        next.difficulty = typeof dag.difficulty === "number" && Number.isFinite(dag.difficulty) ? dag.difficulty : null;
        if (next.daaScore) daaScore = next.daaScore;
      }
      if (blue && blue.blueScore != null) next.blueScore = asString(blue.blueScore);
      if (info && info.mempoolSize != null) next.mempoolSize = Number(info.mempoolSize);
      else if (!info && rpc.getMempoolEntries) {
        try {
          const mem = await rpc.getMempoolEntries({ includeOrphanPool: false, filterTransactionPool: false });
          next.mempoolSize = ((mem && mem.mempoolEntries) || []).length;
        } catch { /* leave mempool unknown */ }
      }
      if (peers && Array.isArray(peers.peerInfo)) next.peerCount = peers.peerInfo.length;
      if (supply && supply.circulatingSompi != null) {
        const sompi = asString(supply.circulatingSompi);
        next.circulatingSupply = {
          sompi,
          tkas: formatTkas(sompi),
          maxSompi: supply.maxSompi == null ? null : asString(supply.maxSompi),
        };
      } else if (supply && supply.circulatingSompi == null) {
        next.circulatingSupply = null;
      }
      if (rate && rate.networkHashesPerSecond != null) next.hashrate = asString(rate.networkHashesPerSecond);
      if (server || dag) {
        lastError = "";
        next.rpc = { connected, mode, lastError };
      }
      statsCache = next;
      return snapshot();
    } catch (err) {
      note(err);
      next.rpc = { connected, mode, lastError };
      statsCache = next;
      return snapshot();
    } finally {
      statsBusy = false;
    }
  }

  function tick() {
    if (stopped || refused) return;
    if (!client) {
      open().catch((err) => note(err));
      return;
    }
    if (!connected && downSince && now() - downSince > 8000) {
      dropClient().then(() => open()).catch((err) => note(err));
      return;
    }
    if (!connected) return;
    if (shouldPoll({ connected, mode, daaScore, lastEventDaa, lastBlockAt }, now())) {
      if (mode === "live") mode = "polling";
      pollOnce().catch((err) => note(err));
    }
  }

  function start() {
    if (started) return;
    started = true;
    stopped = false;
    open().catch((err) => note(err));
    pollTimer = setTimer(() => {
      try { tick(); } catch (err) { note(err); }
    }, deps.pollMs || 1000);
    statsTimer = setTimer(() => {
      refreshStats().catch((err) => note(err));
    }, deps.statsMs || 2000);
    if (pollTimer && pollTimer.unref) pollTimer.unref();
    if (statsTimer && statsTimer.unref) statsTimer.unref();
  }

  async function stop() {
    stopped = true;
    started = false;
    refused = false;
    if (pollTimer) clearTimer(pollTimer);
    if (statsTimer) clearTimer(statsTimer);
    pollTimer = null;
    statsTimer = null;
    await dropClient();
    emitter.removeAllListeners();
  }

  async function blockDetail(hash) {
    const key = String(hash || "").toLowerCase();
    const cached = ring.blockByHash.get(key);
    if (cached) return { ok: true, source: "ring", block: publicBlock(cached, true) };
    const rpc = client;
    if (!rpc || !connected) {
      return { ok: false, status: 404, error: "That block is not in the ring buffer, and the local Testnet-14 node is not connected." };
    }
    try {
      const res = await rpc.getBlock({ hash: key, includeTransactions: true });
      const block = blockFromEvent(res);
      if (!block) return { ok: false, status: 404, error: "That block is not in the ring buffer and the node did not return it." };
      return { ok: true, source: "rpc", block: publicBlock(block, true) };
    } catch (err) {
      note(err);
      return { ok: false, status: 404, error: "That block is not in the ring buffer and the node did not return it." };
    }
  }

  function txDetail(txid) {
    const found = ring.txById.get(String(txid || "").toLowerCase());
    if (!found) return { ok: false, status: 404, error: TX_MISS };
    return { ok: true, source: "ring", tx: publicTx(found) };
  }

  async function addressDetail(address) {
    const text = String(address || "").trim();
    let parsed = text;
    try {
      const kaspa = await loadSdk();
      if (!text.toLowerCase().startsWith("kaspatest:")) {
        return { ok: false, status: 400, error: "A kaspatest: address is required. Mainnet addresses are refused. tKAS has no monetary value." };
      }
      if (kaspa.Address && typeof kaspa.Address.validate === "function" && !kaspa.Address.validate(text)) {
        return { ok: false, status: 400, error: "That is not a valid kaspatest address." };
      }
      if (typeof kaspa.Address === "function") {
        const obj = new kaspa.Address(text);
        const prefix = String(obj.prefix || "");
        if (prefix && prefix !== "kaspatest") {
          return { ok: false, status: 400, error: "A kaspatest: address is required. Mainnet addresses are refused." };
        }
        parsed = String(obj);
      }
    } catch {
      return { ok: false, status: 400, error: "That is not a valid kaspatest address." };
    }
    const rpc = client;
    if (!rpc || !connected) return { ok: false, status: 503, error: "The local Testnet-14 node is not connected." };
    try {
      const res = await rpc.getUtxosByAddresses({ addresses: [parsed] });
      const summary = summarizeUtxos(res && res.entries, PREVIEW_CAP);
      return {
        ok: true,
        networkId: NETWORK,
        address: parsed,
        sompi: summary.sompi,
        tkas: summary.tkas,
        utxoCount: summary.count,
        preview: summary.preview,
        previewCap: PREVIEW_CAP,
        truncated: summary.truncated,
      };
    } catch (err) {
      note(err);
      return { ok: false, status: 503, error: "The local Testnet-14 node did not return UTXOs for that address." };
    }
  }

  return {
    start,
    stop,
    stats: snapshot,
    refreshStats,
    blocks(limit) { return ring.blocks.slice(0, limit).map((block) => publicBlock(block, false)); },
    txs(limit) { return ring.txs.slice(0, limit).map((tx) => publicTx(tx)); },
    block: blockDetail,
    tx: txDetail,
    address: addressDetail,
    on(type, fn) { emitter.on(type, fn); },
    off(type, fn) { emitter.off(type, fn); },
    ingest(raw) { return accept(raw); },
  };
}

function asBigIntSafe(value) {
  try {
    if (typeof value === "bigint") return value;
    if (typeof value === "number" && Number.isFinite(value)) return BigInt(Math.trunc(value));
    if (typeof value === "string" && /^-?\d+$/.test(value)) return BigInt(value);
  } catch { /* not an integer */ }
  return 0n;
}

let singleton = null;
let signalsHooked = false;

export function tn14Service() {
  if (!singleton) singleton = createTn14Service({ quiet: false });
  return singleton;
}

export function startTn14Stream() {
  try {
    const svc = tn14Service();
    svc.start();
    if (!signalsHooked) {
      signalsHooked = true;
      const halt = () => {
        const force = setTimeout(() => process.exit(0), 1500);
        if (force.unref) force.unref();
        svc.stop().catch(() => {}).finally(() => process.exit(0));
      };
      process.once("SIGINT", halt);
      process.once("SIGTERM", halt);
    }
    return svc;
  } catch (err) {
    console.error("tn14 stream did not start:", err && (err.message || err));
    return null;
  }
}

export async function stopTn14Stream() {
  if (!singleton) return;
  await singleton.stop();
}
