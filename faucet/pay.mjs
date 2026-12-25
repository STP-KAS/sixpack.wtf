import { homedir } from "node:os";
/**
 * Pay tKAS from groks-wallet on Testnet-14.
 * Keys stay in groks-wallet/secrets (gitignored). Never imported into git here.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { freeCoins, holdCoins, releaseCoins, withCoinLock } from "./coin-reserve.mjs";
import { pageFeeRate, payFeeRate } from "./fee-rate.mjs";
import { FROM, isBuildWallet, sompiToTkas } from "./policy.mjs";

const WASM =
  process.env.KASPA_WASM ||
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "kaspa-wasm32-sdk", "nodejs", "kaspa", "kaspa.js");
const WS_FROM =
  process.env.KASPA_WS_FROM ||
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "kaspa-wasm32-sdk", "examples", "nodejs", "javascript", "transactions", "simple-transaction.js");
const SECRET =
  process.env.FAUCET_SECRET ||
  `${homedir().replace(/\\/g, "/")}/Documents/kaspa/groks-wallet/secrets/wallet.txt`;
const RPC_URL = process.env.FAUCET_RPC || "127.0.0.1:17210";
/** A refused local port still takes about two seconds. Remember that and do not wait it out on the next send. */
const LOCAL_WAIT_MS = 1500;
const LOCAL_DOWN_MS = 60_000;
/** The page rate is already 87 times the standard. A slow quote must not hold the click. */
const FEE_WAIT_MS = 400;
let localDownUntil = 0;
/** One local socket for the next send. A failed send drops it. */
let keptPayRpc = null;

/** Try the desk node until it misses. After that, go straight to a public Testnet-10 node. */
export function rpcConnectPlan(now, downUntil) {
  return now < downUntil ? "public" : "local";
}
const MAX_INPUTS = 80;
/** One click may join this many batches. More than that stays on the page as a finished error. */
const MAX_BATCHES = 40;
/** Build wallet only. 3,000,000 tKAS needs about 9,000 batches of these small coins. */
const BUILD_BATCHES = 15_000;
const COINBASE_MATURITY = 1000n;

/** Coinbase outputs cannot be spent until 1000 DAA scores have passed. */
export function isMatureEntry(entry, virtualDaa) {
  if (entry?.isCoinbase !== true) return true;
  const born = BigInt(entry.blockDaaScore ?? 0);
  return BigInt(virtualDaa) >= born + COINBASE_MATURITY;
}
const FAST_RESOLVERS = [
  "https://eric.kaspa.stream",
  "https://maxim.kaspa.stream",
  "https://troy.kaspa.stream",
  "https://mike.kaspa.red",
  "https://jack.kaspa.blue",
];
// TN14 copy: public TN10 fallback list removed.
const FALLBACK_WSS = [];

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(label)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function closeRpc(rpc) {
  if (!rpc) return;
  await withTimeout(rpc.disconnect(), 2000, "The Testnet-10 node stayed open.").catch(() => undefined);
}

/** The balance is there, but the pieces are too small for this request. */
export function splitSendMessage(have, fit) {
  return (
    "This wallet holds " +
    sompiToTkas(have) +
    " tKAS. The coins are too small to send this amount. One request can gather " +
    sompiToTkas(fit) +
    " tKAS."
  );
}

export function shortSendMessage(have) {
  return "This wallet holds " + sompiToTkas(have) + " tKAS. That is less than this send.";
}

async function openRpc(kaspa, net, url, ms) {
  const rpc = new kaspa.RpcClient({
    url,
    encoding: kaspa.Encoding.Borsh,
    networkId: net,
  });
  try {
    await withTimeout(rpc.connect(), ms, "Testnet-10 node did not answer.");
    const info = await withTimeout(rpc.getServerInfo(), 8000, "Testnet-10 node did not answer.");
    const id = String(info.networkId || "");
    if (!id.includes("testnet-14")) {
      throw new Error("node is not Testnet-14");
    }
    if (!info.isSynced) throw new Error("Testnet-10 node is not synced.");
    return rpc;
  } catch (err) {
    await closeRpc(rpc);
    throw err;
  }
}

async function publicUrls() {
  // TN14 copy: never ask a public resolver. Local Desk wRPC only.
  return [];
}

async function connectRpc(kaspa, net, onStep) {
  if (onStep) onStep("Connecting to Testnet-14");
  // TN14 copy: always try the local Desk TN14 node.
  try {
    return await openRpc(kaspa, net, RPC_URL, LOCAL_WAIT_MS);
  } catch {
    localDownUntil = Date.now() + LOCAL_DOWN_MS;
  }
  // TN14 copy: no public TN10 fallback. Only the local Desk TN14 node.
  throw new Error("The local Testnet-14 node did not answer. No public fallback in the TN14 copy.");
}

let kaspaPromise;

async function sdk() {
  if (kaspaPromise) return kaspaPromise;
  kaspaPromise = (async () => {
    const require = createRequire(WS_FROM);
    globalThis.WebSocket = require("websocket").w3cwebsocket;
    const kaspa = await import(pathToFileURL(WASM).href);
    kaspa.initConsolePanicHook?.();
    return kaspa;
  })();
  return kaspaPromise;
}

function loadKey() {
  const secret = readFileSync(SECRET, "utf8");
  const pkLine = secret.split(/\r?\n/).find((l) => l.startsWith("receive-0-private-key:"));
  const fromLine = secret.split(/\r?\n/).find((l) => l.startsWith("receive-0:"));
  if (!pkLine || !fromLine) throw new Error("Faucet secret file is incomplete.");
  const fromAddr = fromLine.slice("receive-0:".length).trim();
  if (fromAddr !== FROM) throw new Error("Faucet key is not groks-wallet.");
  return { privHex: pkLine.split(":")[1].trim(), fromAddr };
}

const TESTNET_ADDRESS = /^kaspatest:[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{50,80}$/i;
const FEE_RESERVE = 50_000_000n;
const FEE_RESERVE_GRAMS = 250_000n;
/** 87× × 250k grams is 21.75 tKAS. A funded tab of about 5 tKAS cannot spare that. */
const FEE_RESERVE_CAP = 200_000_000n;

/**
 * Miner-fee coins to leave in the wallet. Cap the 87× phantom so a classroom
 * funded tab can still lock. Shrink further when the spare room is smaller.
 */
export function feeReserveFor(rate, have = 0n, want = 0n) {
  const scaled = BigInt(Math.ceil(Number(rate) || 0)) * FEE_RESERVE_GRAMS;
  let fee = scaled > FEE_RESERVE ? scaled : FEE_RESERVE;
  if (fee > FEE_RESERVE_CAP) fee = FEE_RESERVE_CAP;
  const room = BigInt(have) > BigInt(want) ? BigInt(have) - BigInt(want) : 0n;
  if (room > 0n && fee > room) {
    fee = room > FEE_RESERVE * 2n ? FEE_RESERVE : room / 2n;
    if (fee < 1n) fee = 1n;
  }
  return fee;
}

/**
 * How many of the largest coins cover `want` plus one fee reserve per batch.
 * The count can be higher than one transaction. The caller joins those coins.
 */
export function selectCovering(amounts, want, feeReserve, maxInputs, maxBatches = 400) {
  const piles = [...amounts].map((amount) => BigInt(amount)).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
  const picked = [];
  let sum = 0n;
  const cap = maxInputs * maxBatches;
  const need = BigInt(want);
  const fee = BigInt(feeReserve);
  for (const pile of piles) {
    picked.push(pile);
    sum += pile;
    const batches = BigInt(Math.max(1, Math.ceil(picked.length / maxInputs)));
    if (sum >= need + fee * batches) return { count: picked.length, sum, ok: true };
    if (picked.length >= cap) break;
  }
  return { count: picked.length, sum, ok: false };
}

/**
 * Leave one fee coin behind when the rest still covers the send.
 * Never park the largest coin. A 87x page fee reserve can be tens of tKAS,
 * and parking the only covering coin then reports gather 0 on leftover dust.
 */
export function spareFeeCoin(entries, want, feeReserve, maxInputs, maxBatches) {
  if (!Array.isArray(entries) || entries.length <= 1) return entries;
  const fee = BigInt(feeReserve);
  let keepAt = -1;
  for (let i = entries.length - 1; i >= 1; i -= 1) {
    if (BigInt(entries[i].amount) >= fee) {
      keepAt = i;
      break;
    }
  }
  if (keepAt < 0) return entries;
  const next = entries.filter((_, index) => index !== keepAt);
  const plan = selectCovering(
    next.map((entry) => entry.amount),
    want,
    fee,
    maxInputs,
    maxBatches
  );
  return plan.ok ? next : entries;
}

async function feeRateFor(rpc, rateOf = payFeeRate) {
  try {
    const quoted = await withTimeout(rpc.getFeeEstimate({}), FEE_WAIT_MS, "Reading the Testnet 10 fee took too long.");
    return rateOf(quoted);
  } catch {
    return rateOf(null);
  }
}

/** Doubled ordinary fee from a synced Testnet 10 node. No key and no spend. The faucet uses this. */
export async function quotedPayFeeRate() {
  const kaspa = await sdk();
  const net = new kaspa.NetworkId("testnet-14");
  const rpc = await connectRpc(kaspa, net);
  try {
    return await feeRateFor(rpc);
  } finally {
    await closeRpc(rpc);
  }
}

/** Six times the ordinary fee from a synced Testnet 10 node. No key and no spend. 1984 uses this. */
export async function quotedPageFeeRate() {
  const kaspa = await sdk();
  const net = new kaspa.NetworkId("testnet-14");
  const rpc = await connectRpc(kaspa, net);
  try {
    return await feeRateFor(rpc, pageFeeRate);
  } finally {
    await closeRpc(rpc);
  }
}

function assertPayAddress(value) {
  const address = String(value || "").trim();
  if (/^kaspa:/i.test(address) && !/^kaspatest:/i.test(address)) {
    throw new Error("Mainnet wallets are refused. Use a Testnet-14 address.");
  }
  if (!TESTNET_ADDRESS.test(address)) throw new Error("Use a Testnet-14 kaspatest: address.");
  return address;
}

/** New Testnet-10 key. Caller stores it. Do not log the return value. */
export async function mintTestnetAddress() {
  const kaspa = await sdk();
  const keypair = kaspa.Keypair.random();
  let privHex = String(keypair.privateKey || "").trim().toLowerCase();
  if (privHex.startsWith("0x")) privHex = privHex.slice(2);
  if (!/^[0-9a-f]{64}$/.test(privHex)) throw new Error("Test wallet was not created.");
  let address = "";
  try {
    address = String(new kaspa.PrivateKey(privHex).toAddress("testnet-14")).trim();
  } catch {
    throw new Error("Test wallet was not created.");
  }
  if (!TESTNET_ADDRESS.test(address)) throw new Error("Test wallet was not a Testnet-14 address.");
  return { address, key: privHex };
}

/**
 * Send tKAS from a hex key the caller already holds.
 * drain sends the mature balance back, leaving a small fee remainder.
 */
function withSpendLock(fn) {
  return withCoinLock(fn);
}

async function borrowPayRpc(kaspa, net, step) {
  if (keptPayRpc) return keptPayRpc;
  keptPayRpc = await connectRpc(kaspa, net, step);
  return keptPayRpc;
}

async function discardPayRpc(rpc) {
  if (keptPayRpc === rpc) keptPayRpc = null;
  await closeRpc(rpc);
}

function coinsFromPending(pending) {
  const inputs = pending && pending.transaction && pending.transaction.inputs;
  if (!inputs) return [];
  return [...inputs].map((input) => ({ outpoint: input.previousOutpoint || input.previous_outpoint }));
}

function pendingFeeSompi(pending, entries) {
  const tx = pending && pending.transaction;
  if (!tx || !Array.isArray(entries)) return null;
  const amounts = new Map();
  for (const entry of entries) {
    const op = entry.outpoint || {};
    amounts.set(String(op.transactionId).toLowerCase() + ":" + Number(op.index), BigInt(entry.amount));
  }
  let incoming = 0n;
  for (const input of tx.inputs || []) {
    const prev = input.previousOutpoint || input.previous_outpoint;
    if (!prev) return null;
    const key = String(prev.transactionId).toLowerCase() + ":" + Number(prev.index);
    if (!amounts.has(key)) return null;
    incoming += amounts.get(key);
  }
  let outgoing = 0n;
  for (const output of tx.outputs || []) outgoing += BigInt(output.value ?? output.amount ?? 0);
  return incoming > outgoing ? incoming - outgoing : 0n;
}

function assertFeeCap(pending, entries, maxFeeSompi) {
  if (maxFeeSompi == null) return;
  const fee = pendingFeeSompi(pending, entries);
  if (fee == null || fee > BigInt(maxFeeSompi)) {
    throw new Error("The water fee cap stopped this. Nothing was sent.");
  }
}

async function openIsolatedRpc(kaspa, net) {
  try {
    return await openRpc(kaspa, net, RPC_URL, 8000);
  } catch {
    /* A busy local socket should not stop the other coins. */
  }
  // TN14 copy: no public TN10 fallback.
  throw new Error("The local Testnet-14 node did not answer. No public fallback in the TN14 copy.");
}

/** Cafe water reads coins first, reserves one under the lock, then broadcasts beside the others. */
export async function payFromKey({ privHex, fromAddr, toAddr, sompi, drain, onStep, rateOf, spare, maxFeeSompi, isolated }) {
  if (!isolated) {
    return withSpendLock(() => payFromKeyInner({ privHex, fromAddr, toAddr, sompi, drain, onStep, rateOf, spare, maxFeeSompi }));
  }
  const kaspa = await sdk();
  const net = new kaspa.NetworkId("testnet-14");
  const from = assertPayAddress(fromAddr);
  const rpc = await openIsolatedRpc(kaspa, net);
  let prepared = null;
  try {
    const dag = await withTimeout(rpc.getBlockDagInfo(), 8000, "Reading Testnet-10 tip took too long.");
    const listed = await withTimeout(
      rpc.getUtxosByAddresses([from]),
      20000,
      "Reading coins took too long."
    );
    const rate = await feeRateFor(rpc, rateOf || payFeeRate);
    prepared = await withSpendLock(() =>
      payFromKeyInner({
        privHex,
        fromAddr,
        toAddr,
        sompi,
        drain,
        onStep,
        rateOf,
        spare,
        maxFeeSompi,
        detached: true,
        preset: {
          rpc,
          entries: listed.entries,
          virtualDaa: dag.virtualDaaScore ?? 0,
          rate,
        },
      })
    );
    const txids = [];
    for (const batch of prepared.batches || []) {
      const txid = await withTimeout(
        batch.pending.submit(prepared.rpc),
        20000,
        "The Testnet-10 node did not take the send."
      );
      txids.push(String(txid));
    }
    if (!txids.length) throw new Error(splitSendMessage(0n, 0n));
    return { ok: true, from: prepared.from, to: prepared.to, sompi: prepared.sent, txids };
  } catch (err) {
    for (const batch of (prepared && prepared.batches) || []) releaseCoins(batch.used);
    throw err;
  } finally {
    await closeRpc(rpc);
  }
}

async function payFromKeyInner({ privHex, fromAddr, toAddr, sompi, drain, onStep, rateOf, spare, maxFeeSompi, detached, preset }) {
  const step = (name, extra) => {
    if (onStep) onStep(name, extra);
  };
  const from = assertPayAddress(fromAddr);
  const to = assertPayAddress(toAddr);
  if (from.toLowerCase() === to.toLowerCase()) throw new Error("That address cannot pay itself.");
  const kaspa = await sdk();
  let privateKey;
  try {
    privateKey = new kaspa.PrivateKey(String(privHex || "").trim());
  } catch {
    throw new Error("The signing key could not be read.");
  }
  const derived = String(privateKey.toAddress("testnet-14")).trim();
  if (derived.toLowerCase() !== from.toLowerCase()) throw new Error("The signing key does not match the address.");
  const net = new kaspa.NetworkId("testnet-14");
  let rpc = null;
  const txids = [];
  const signed = [];
  let sent = 0n;
  try {
    if (preset) {
      rpc = preset.rpc;
    } else {
      rpc = await borrowPayRpc(kaspa, net, step);
    }
    step("Gathering coins");
    let entries;
    let virtualDaa;
    if (preset) {
      entries = [...(preset.entries || [])];
      virtualDaa = preset.virtualDaa ?? 0;
    } else {
      const dag = await withTimeout(rpc.getBlockDagInfo(), 8000, "Reading Testnet-10 tip took too long.");
      virtualDaa = dag.virtualDaaScore ?? 0;
      const listed = await withTimeout(
        rpc.getUtxosByAddresses([from]),
        isBuildWallet(to) ? 180_000 : 20_000,
        "Reading coins took too long."
      );
      entries = listed.entries;
    }
    entries = freeCoins([...entries].filter((entry) => isMatureEntry(entry, virtualDaa))).sort((a, b) => {
      const aa = BigInt(a.amount);
      const bb = BigInt(b.amount);
      return aa < bb ? 1 : aa > bb ? -1 : 0;
    });
    const rate = preset && preset.rate != null ? preset.rate : await feeRateFor(rpc, rateOf || payFeeRate);
    const slack = BigInt(Math.ceil(rate)) * 50_000n;
    if (drain) {
      const changeFloor = slack > 20_000_000n ? slack : 20_000_000n;
      const picked = entries.slice(0, MAX_INPUTS);
      let acc = 0n;
      for (const entry of picked) acc += BigInt(entry.amount);
      if (acc <= 1000n) return { ok: true, from, to, sompi: "0", txids, dust: true };
      let chunk;
      if (acc > changeFloor + 1000n) chunk = acc - changeFloor;
      else if (acc > slack) chunk = acc - slack;
      else chunk = acc / 2n;
      if (chunk <= 0n) return { ok: true, from, to, sompi: "0", txids, dust: true };
      step("Signing the send");
      const { transactions } = await kaspa.createTransactions({
        entries: picked,
        outputs: [{ address: to, amount: chunk }],
        priorityFee: 0n,
        feeRate: rate,
        changeAddress: to,
        networkId: net,
      });
      for (const pending of transactions) {
        assertFeeCap(pending, picked, maxFeeSompi);
        const used = coinsFromPending(pending);
        holdCoins(used);
        try {
          await pending.sign([privateKey]);
          step("Broadcasting");
          const txid = await withTimeout(pending.submit(rpc), 20000, "The Testnet-10 node did not take the send.");
          txids.push(String(txid));
          step("Broadcasting", { txids: txids.slice() });
        } catch (err) {
          releaseCoins(used);
          throw err;
        }
      }
      return { ok: true, from, to, sompi: chunk.toString(), txids };
    }
    const want = BigInt(sompi);
    if (want <= 0n) throw new Error("Type a tKAS amount above zero.");
    let haveAll = 0n;
    for (const entry of entries) haveAll += BigInt(entry.amount);
    const feeReserve = feeReserveFor(rate, haveAll, want);
    const batchCap = isBuildWallet(to) ? BUILD_BATCHES : MAX_BATCHES;
    if (spare && !drain) {
      entries = spareFeeCoin(entries, want, feeReserve, MAX_INPUTS, batchCap);
    }
    const plan = selectCovering(
      entries.map((entry) => entry.amount),
      want,
      feeReserve,
      MAX_INPUTS,
      batchCap
    );
    const sendLimit = MAX_INPUTS * batchCap;
    if (!plan.ok || plan.count > sendLimit) {
      let have = 0n;
      for (const entry of entries) have += BigInt(entry.amount);
      if (have < want) throw new Error(shortSendMessage(have));
      const picked = entries.slice(0, Math.min(entries.length, sendLimit));
      let fit = 0n;
      for (const entry of picked) fit += BigInt(entry.amount);
      const batches = BigInt(Math.max(1, Math.ceil(picked.length / MAX_INPUTS) || 1));
      fit = fit > feeReserve * batches ? fit - feeReserve * batches : 0n;
      throw new Error(splitSendMessage(have, fit));
    }
    let cursor = 0;
    let guard = 0;
    const guardMax = Math.max(1, Math.ceil(plan.count / MAX_INPUTS));
    while (sent < want && cursor < entries.length && guard < guardMax) {
      guard += 1;
      const need = want - sent + feeReserve;
      const picked = [];
      let acc = 0n;
      while (cursor < entries.length && picked.length < MAX_INPUTS && acc < need) {
        picked.push(entries[cursor]);
        acc += BigInt(entries[cursor].amount);
        cursor += 1;
      }
      if (!picked.length || acc <= feeReserve) break;
      const chunk = acc - feeReserve > want - sent ? want - sent : acc - feeReserve;
      if (chunk <= 0n) break;
      step("Signing the send", { detail: guard + " of " + guardMax });
      const { transactions } = await kaspa.createTransactions({
        entries: picked,
        outputs: [{ address: to, amount: chunk }],
        priorityFee: 0n,
        feeRate: rate,
        changeAddress: from,
        networkId: net,
      });
      for (const pending of transactions) {
        assertFeeCap(pending, picked, maxFeeSompi);
        const used = coinsFromPending(pending);
        holdCoins(used);
        try {
          await pending.sign([privateKey]);
          if (detached) {
            signed.push({ pending, used });
            continue;
          }
          step("Broadcasting", { detail: guard + " of " + guardMax });
          const txid = await withTimeout(pending.submit(rpc), 20000, "The Testnet-10 node did not take the send.");
          txids.push(String(txid));
          step("Broadcasting", { detail: guard + " of " + guardMax, txids: txids.slice() });
        } catch (err) {
          releaseCoins(used);
          throw err;
        }
      }
      sent += chunk;
    }
    if (detached) {
      if (!signed.length) throw new Error(splitSendMessage(0n, 0n));
      return { ok: true, detached: true, rpc, batches: signed, from, to, sent: sent.toString() };
    }
    if (!txids.length) throw new Error(splitSendMessage(0n, 0n));
    return { ok: true, from, to, sompi: sent.toString(), txids };
  } catch (err) {
    for (const batch of signed) releaseCoins(batch.used);
    if (!preset) {
      if (detached) await closeRpc(rpc);
      else await discardPayRpc(rpc);
    }
    throw err;
  }
}

export async function payTn10(toAddr, sompi, onStep, rateOf) {
  const { privHex, fromAddr } = loadKey();
  return payFromKey({ privHex, fromAddr, toAddr, sompi, onStep, rateOf });
}
