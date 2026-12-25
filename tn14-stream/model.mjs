/** Pure Testnet-14 stream records. No RPC and no keys. */

export const BLOCK_CAP = 500;
export const TX_CAP = 2000;
export const RATE_WINDOW_MS = 10_000;
export const PREVIEW_CAP = 100;
const SOMPI = 100_000_000n;
const COINBASE = "0100000000000000000000000000000000000000";

export function networkName(value) {
  if (value == null) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "object" && typeof value.toString === "function") {
    const text = value.toString();
    if (text && !text.startsWith("[object ")) return text.trim();
  }
  return String(value).trim();
}

export function isTn14(value) {
  return networkName(value) === "testnet-14";
}

export function isHex64(value) {
  return /^[0-9a-fA-F]{64}$/.test(String(value || "").trim());
}

export function asBigInt(value) {
  if (typeof value === "bigint") return value;
  if (typeof value === "number" && Number.isFinite(value)) return BigInt(Math.trunc(value));
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) return BigInt(value.trim());
  return 0n;
}

export function asString(value) {
  if (value == null || value === "") return "";
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "number" && Number.isFinite(value)) return String(Math.trunc(value));
  return String(value);
}

export function asNumber(value) {
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) return Number(value.trim());
  return 0;
}

export function jsonStringify(value) {
  return JSON.stringify(value, (_key, item) => (typeof item === "bigint" ? item.toString() : item));
}

export function formatTkas(value) {
  const amount = asBigInt(value);
  const neg = amount < 0n;
  const abs = neg ? -amount : amount;
  const whole = abs / SOMPI;
  const frac = (abs % SOMPI).toString().padStart(8, "0").replace(/0+$/, "");
  return (neg ? "-" : "") + whole.toString() + (frac ? "." + frac : "");
}

export function formatDifficulty(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const units = [
    [1e15, "P"],
    [1e12, "T"],
    [1e9, "G"],
    [1e6, "M"],
    [1e3, "K"],
  ];
  for (const [scale, suffix] of units) {
    if (n >= scale) return (n / scale).toFixed(2) + suffix;
  }
  return n >= 100 ? n.toFixed(0) : n.toFixed(2);
}

export function formatHashrate(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  const units = ["H/s", "KH/s", "MH/s", "GH/s", "TH/s", "PH/s"];
  let index = 0;
  let scaled = n;
  while (scaled >= 1000 && index < units.length - 1) {
    scaled /= 1000;
    index += 1;
  }
  const digits = scaled >= 100 || index === 0 ? 0 : 2;
  return scaled.toFixed(digits) + " " + units[index];
}

export function clampLimit(value, fallback = 50, max = 200) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) return fallback;
  return Math.min(n, max);
}

/** Poll when the socket is down, the subscription is unhealthy, or DAA moved without a block event. */
export function shouldPoll(state, now, staleMs = 1500) {
  if (!state || !state.connected) return true;
  if (state.mode !== "live") return true;
  const daa = asBigInt(state.daaScore);
  const seen = asBigInt(state.lastEventDaa);
  if (daa > seen && now - (Number(state.lastBlockAt) || 0) > staleMs) return true;
  return false;
}

export function isCoinbaseSubnetwork(value) {
  return String(value == null ? "" : value).replace(/^0x/i, "").toLowerCase() === COINBASE;
}

function listOf(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value.length === "number") {
    try { return Array.from(value); } catch { return []; }
  }
  return [];
}

function normalizeTx(tx, block, index, ids) {
  const verbose = (tx && tx.verboseData) || {};
  const fromVerbose = String(verbose.transactionId || verbose.transaction_id || "").trim().toLowerCase();
  const fromList = ids[index] ? String(ids[index]).trim().toLowerCase() : "";
  const txid = /^[0-9a-f]{64}$/.test(fromVerbose) ? fromVerbose : fromList;
  const outputs = listOf(tx && tx.outputs).slice(0, 32).map((out) => ({
    amount: asString(out && (out.value ?? out.amount)) || "0",
    address: String((out && out.verboseData && out.verboseData.scriptPublicKeyAddress) || (out && out.address) || ""),
  }));
  const inputs = listOf(tx && tx.inputs).slice(0, 32).map((inp) => {
    const outpoint = (inp && inp.previousOutpoint) || {};
    return {
      transactionId: String(outpoint.transactionId || "").toLowerCase(),
      index: Number(outpoint.index ?? 0),
    };
  });
  return {
    txid,
    isCoinbase: isCoinbaseSubnetwork(tx && (tx.subnetworkId || tx.subnetwork_id)),
    blockHash: block.hash,
    daaScore: block.daaScore,
    timestamp: block.timestamp,
    inputCount: listOf(tx && tx.inputs).length,
    outputCount: listOf(tx && tx.outputs).length,
    inputs,
    outputs,
  };
}

export function normalizeBlock(raw) {
  const block = raw && raw.block && (raw.block.header || raw.block.verboseData) ? raw.block : raw;
  if (!block || typeof block !== "object") return null;
  const header = block.header || {};
  const verbose = block.verboseData || {};
  const hash = String(header.hash || verbose.hash || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hash)) return null;
  const daaScore = asString(header.daaScore ?? verbose.daaScore);
  const timestamp = asNumber(header.timestamp || verbose.blockTime || 0);
  const ids = listOf(verbose.transactionIds);
  const transactions = listOf(block.transactions).map((tx, index) => normalizeTx(tx, { hash, daaScore, timestamp }, index, ids));
  const difficulty = typeof verbose.difficulty === "number" && Number.isFinite(verbose.difficulty) ? verbose.difficulty : null;
  return {
    hash,
    daaScore,
    blueScore: asString(verbose.blueScore ?? header.blueScore),
    timestamp,
    bits: Number(header.bits) || 0,
    difficulty,
    isChainBlock: Boolean(verbose.isChainBlock),
    selectedParentHash: String(verbose.selectedParentHash || "").trim().toLowerCase(),
    txCount: transactions.length,
    nonCoinbaseCount: transactions.filter((tx) => !tx.isCoinbase).length,
    transactions,
  };
}

export function blockFromEvent(event) {
  if (!event || typeof event !== "object") return null;
  const data = event.data && typeof event.data === "object" ? event.data : event;
  return normalizeBlock(data);
}

export function publicTx(tx) {
  return {
    txid: tx.txid,
    isCoinbase: Boolean(tx.isCoinbase),
    blockHash: tx.blockHash,
    daaScore: tx.daaScore,
    timestamp: tx.timestamp,
    inputCount: tx.inputCount,
    outputCount: tx.outputCount,
    inputs: tx.inputs || [],
    outputs: tx.outputs || [],
  };
}

export function publicBlock(block, detail) {
  const row = {
    hash: block.hash,
    daaScore: block.daaScore,
    blueScore: block.blueScore,
    timestamp: block.timestamp,
    txCount: block.txCount,
    nonCoinbaseCount: block.nonCoinbaseCount,
    isChainBlock: Boolean(block.isChainBlock),
    difficulty: block.difficulty,
    bits: block.bits,
    selectedParentHash: block.selectedParentHash || "",
  };
  row.userTxs = (block.transactions || []).filter((tx) => tx && tx.txid && !tx.isCoinbase).slice(0, 8).map((tx) => ({
    txid: tx.txid,
    isCoinbase: false,
    blockHash: tx.blockHash,
    daaScore: tx.daaScore,
    timestamp: tx.timestamp,
    inputCount: tx.inputCount,
    outputCount: tx.outputCount,
    outputs: (tx.outputs || []).slice(0, 2),
  }));
  if (detail) row.transactions = (block.transactions || []).map(publicTx);
  return row;
}

export function createRing() {
  return {
    blocks: [],
    blockByHash: new Map(),
    txs: [],
    txById: new Map(),
  };
}

function insertByDaa(list, item, scoreOf) {
  const score = asBigInt(scoreOf(item));
  let index = 0;
  while (index < list.length && asBigInt(scoreOf(list[index])) > score) index += 1;
  list.splice(index, 0, item);
}

/** Insert one normalized block. Newest DAA stays at the front. Returns false when the hash is already stored. */
export function applyBlockRecord(ring, block) {
  if (!block || !block.hash || ring.blockByHash.has(block.hash)) return false;
  insertByDaa(ring.blocks, block, (item) => item.daaScore);
  ring.blockByHash.set(block.hash, block);
  while (ring.blocks.length > BLOCK_CAP) {
    const old = ring.blocks.pop();
    if (old) ring.blockByHash.delete(old.hash);
  }
  for (const tx of block.transactions || []) {
    if (!tx || !tx.txid || tx.isCoinbase || ring.txById.has(tx.txid)) continue;
    insertByDaa(ring.txs, tx, (item) => item.daaScore);
    ring.txById.set(tx.txid, tx);
  }
  while (ring.txs.length > TX_CAP) {
    const old = ring.txs.pop();
    if (old) ring.txById.delete(old.txid);
  }
  return true;
}

export function ringStats(ring) {
  const newest = ring.blocks[0];
  const oldest = ring.blocks[ring.blocks.length - 1];
  return {
    blocks: ring.blocks.length,
    blockCap: BLOCK_CAP,
    txs: ring.txs.length,
    txCap: TX_CAP,
    newestBlockDaa: newest ? newest.daaScore : null,
    oldestBlockDaa: oldest ? oldest.daaScore : null,
  };
}

export function rollingRates(blocks, now, windowMs = RATE_WINDOW_MS) {
  const at = Number(now) || 0;
  const cutoff = at - windowMs;
  let count = 0;
  let txs = 0;
  let oldest = null;
  for (const block of blocks || []) {
    const ts = Number(block.timestamp) || 0;
    if (ts < cutoff) continue;
    count += 1;
    txs += Number(block.nonCoinbaseCount) || 0;
    if (oldest == null || ts < oldest) oldest = ts;
  }
  const spanMs = oldest == null ? windowMs : Math.max(1000, Math.min(windowMs, at - oldest));
  const seconds = spanMs / 1000;
  return {
    bps: Math.round((count / seconds) * 100) / 100,
    tps: Math.round((txs / seconds) * 100) / 100,
    blocksInWindow: count,
    nonCoinbaseTxsInWindow: txs,
    windowMs: spanMs,
  };
}

export function summarizeUtxos(entries, cap = PREVIEW_CAP) {
  let total = 0n;
  const preview = [];
  const list = listOf(entries);
  for (let i = 0; i < list.length; i += 1) {
    const entry = list[i];
    const amount = asBigInt(entry && (entry.amount ?? entry.value));
    total += amount;
    if (preview.length >= cap) continue;
    const outpoint = (entry && entry.outpoint) || {};
    preview.push({
      transactionId: String(outpoint.transactionId || "").toLowerCase(),
      index: Number(outpoint.index ?? 0),
      amount: amount.toString(),
      tkas: formatTkas(amount),
      address: entry && entry.address != null ? String(entry.address) : "",
      blockDaaScore: asString(entry && entry.blockDaaScore),
      isCoinbase: Boolean(entry && entry.isCoinbase),
    });
  }
  return {
    count: list.length,
    sompi: total.toString(),
    tkas: formatTkas(total),
    preview,
    truncated: list.length > preview.length,
  };
}

export const TX_MISS = "That transaction is not in the in-memory index. This server only keeps non-coinbase transactions seen since it started (about the last 2000). Historical txids mined before the server started need a dedicated indexer.";
