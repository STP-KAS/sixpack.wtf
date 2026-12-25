/** TN14 copy: read the local Desk TN14 node over Borsh wRPC. No keys.
 * The TN10 REST API (api-tn10.kaspa.org) and the TN10 KNS resolver are not used here.
 * There is no KNS index for TN14 yet, so .kas names resolve only on this square. */

import { RESERVE, assertTestnet, normalizeKasName } from "./money.mjs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const COINBASE = "0100000000000000000000000000000000000000";
const PRICE = "https://api.kaspa.org/info/price";
/** Stand-in only. A test double still speaks the old REST shape. Live reads never call these. */
const TN10_REST = "https://api-tn10.kaspa.org";
const KNS_REST = "https://api.knsdomains.org/tn10/api/v1";
const TN14_SDK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "kaspa-wasm32-sdk");
const WASM = process.env.KASPA_WASM || path.join(TN14_SDK, "nodejs", "kaspa", "kaspa.js");
const WS_FROM =
  process.env.KASPA_WS_FROM ||
  path.join(TN14_SDK, "examples", "nodejs", "javascript", "transactions", "simple-transaction.js");
/** Local Desk TN14 Borsh wRPC. Port 18210 is the JSON wRPC on the same node. */
const LOCAL_RPC = process.env.FAUCET_RPC || "127.0.0.1:17210";
/** How far behind the sink a transaction lookup walks the selected chain. */
const LOOKBACK = 600;

let kaspaPromise = null;
let rpc = null;
let opening = null;

async function sdk() {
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

async function dropRpc() {
  const old = rpc;
  rpc = null;
  if (old) await old.disconnect().catch(() => undefined);
}

/** Drop the shared wRPC socket. Tests call this so node --test can exit. */
export async function closeChain() {
  if (opening) await opening.catch(() => undefined);
  await dropRpc();
}

/** True when the caller passed an in-process double. The live server passes global fetch. */
function standIn(fetchImpl) {
  return typeof fetchImpl === "function" && fetchImpl !== globalThis.fetch;
}

/** One shared socket to the local TN14 node. It refuses any node that is not synced testnet-14. */
async function localRpc() {
  if (rpc) return rpc;
  if (!opening) {
    opening = (async () => {
      const kaspa = await sdk();
      const client = new kaspa.RpcClient({ url: LOCAL_RPC, encoding: kaspa.Encoding.Borsh, networkId: "testnet-14" });
      try {
        await withTimeout(client.connect(), 3000, "The local Testnet-14 node did not answer.");
        const info = await withTimeout(client.getServerInfo(), 3000, "The local Testnet-14 node did not answer.");
        if (!String(info.networkId || "").includes("testnet-14")) throw new Error("The local node is not Testnet 14.");
        if (!info.isSynced) throw new Error("The local Testnet-14 node is not synced.");
        rpc = client;
        return client;
      } catch (err) {
        await client.disconnect().catch(() => undefined);
        throw err;
      }
    })().finally(() => {
      opening = null;
    });
  }
  return opening;
}

async function call(run) {
  const client = await localRpc();
  try {
    return await run(client);
  } catch (err) {
    await dropRpc();
    throw err;
  }
}

function sompiText(value) {
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "number" && Number.isFinite(value)) return BigInt(Math.trunc(value)).toString();
  if (typeof value === "string" && /^-?\d+$/.test(value)) return value;
  return "0";
}

function subnetworkHex(value) {
  const text = String(value == null ? "" : value).replace(/^0x/i, "").toLowerCase();
  return /^[0-9a-f]{40}$/.test(text) ? text : "0000000000000000000000000000000000000000";
}

/** Map one full-verbosity accepted transaction into the REST shape extractPayment already reads. */
function acceptedToRest(tx) {
  const verbose = tx && tx.verboseData;
  const txid = String((verbose && verbose.transactionId) || "").trim().toLowerCase();
  const inputs = Array.isArray(tx && tx.inputs) ? tx.inputs : [];
  const outputs = Array.isArray(tx && tx.outputs) ? tx.outputs : [];
  return {
    transaction_id: txid,
    subnetwork_id: subnetworkHex(tx && tx.subnetworkId),
    is_accepted: true,
    inputs: inputs.map((inp) => {
      const entry = inp && inp.verboseData && inp.verboseData.utxoEntry;
      const ev = entry && entry.verboseData;
      return { previous_outpoint_address: ev && ev.scriptPublicKeyAddress ? String(ev.scriptPublicKeyAddress) : "" };
    }),
    outputs: outputs.map((out) => {
      const ov = out && out.verboseData;
      return { script_public_key_address: ov && ov.scriptPublicKeyAddress ? String(ov.scriptPublicKeyAddress) : "", amount: sompiText(out && out.value) };
    }),
  };
}

function parentOf(header) {
  const levels = (header && (header.parentsByLevel || header.parents)) || [];
  const first = levels[0];
  if (Array.isArray(first) && first[0]) return String(first[0]);
  if (first && first.parentHashes && first.parentHashes[0]) return String(first.parentHashes[0]);
  if (header && header.selectedParentHash) return String(header.selectedParentHash);
  return "";
}

export function parsePrice(body) {
  const n = Number(body && body.price);
  if (!Number.isFinite(n) || n <= 0) throw new Error("The price oracle has no KAS quote.");
  return n;
}

export function parseBalance(body) {
  if (body == null || body === "") throw new Error("No balance.");
  if (typeof body === "bigint") return body;
  if (typeof body === "number") {
    if (!Number.isFinite(body)) throw new Error("Balance was not a number.");
    return BigInt(Math.trunc(body));
  }
  if (typeof body === "string" && /^-?\d+$/.test(body)) return BigInt(body);
  if (typeof body === "object") {
    if (body.balance != null && typeof body.balance !== "object") return parseBalance(body.balance);
    if (body.confirmed != null) return parseBalance(body.confirmed);
  }
  throw new Error("Balance was not a number.");
}

export function extractPayment(tx, { from, to, need }) {
  const body = tx && (tx.transaction || tx);
  if (!body || typeof body !== "object") throw new Error("Transaction not found on Testnet 10.");
  if (body.is_accepted === false) throw new Error("That transaction is not accepted yet. Wait and claim it again.");
  const sub = String(body.subnetwork_id || "");
  if (sub === COINBASE) throw new Error("A coinbase cannot pay a shop or mint a ledger tag.");
  const txid = String(body.transaction_id || body.transactionId || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(txid)) throw new Error("Missing transaction id.");
  const inputs = Array.isArray(body.inputs) ? body.inputs : [];
  if (!inputs.length) throw new Error("That transaction has no sender.");
  const fromL = assertTestnet(from).toLowerCase();
  const toL = assertTestnet(to).toLowerCase();
  let fromSeen = false;
  for (const inp of inputs) {
    const resolved = inp && inp.previous_outpoint_resolved;
    const addr = String(
      (inp && inp.previous_outpoint_address) || (resolved && resolved.script_public_key_address) || ""
    ).toLowerCase();
    if (addr === fromL) fromSeen = true;
  }
  if (!fromSeen) throw new Error("That transaction was not sent by this address.");
  let paid = 0n;
  for (const out of body.outputs || []) {
    const addr = String(out.script_public_key_address || "").toLowerCase();
    if (addr === toL) paid += BigInt(out.amount || 0);
  }
  const needBi = BigInt(need);
  if (paid < needBi) {
    throw new Error("The payment is smaller than the quote. Send at least the quoted tKAS to the reserve.");
  }
  return { txid, paid };
}

export function parseKns(body, domain) {
  if (!body || body.success !== true || !body.data) return null;
  const owner = String(body.data.owner || "");
  if (/^kaspa:/i.test(owner) && !/^kaspatest:/i.test(owner)) {
    throw new Error("That name points at a mainnet address. Mainnet is refused.");
  }
  if (!/^kaspatest:/i.test(owner)) return null;
  if (body.data.asset && String(body.data.asset).toLowerCase() !== domain.toLowerCase()) return null;
  return { domain, address: assertTestnet(owner) };
}

export async function fetchPrice(fetchImpl) {
  const res = await fetchImpl(PRICE, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error("The price oracle did not answer.");
  return parsePrice(await res.json());
}

/** Balance in sompi. A test double still hits the old REST URL. Live reads use the local TN14 node. */
export async function fetchBalance(address, fetchImpl) {
  const clean = assertTestnet(address);
  if (standIn(fetchImpl)) {
    const url = TN10_REST + "/addresses/" + encodeURIComponent(clean) + "/balance";
    const res = await fetchImpl(url, { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error("Testnet-10 did not return a balance.");
    return parseBalance(await res.json());
  }
  const res = await call((client) => withTimeout(client.getBalanceByAddress({ address: clean }), 5000, "The local Testnet-14 node did not return a balance."));
  return parseBalance(res && res.balance != null ? res.balance.toString() : null);
}

function koniTxId(tx) {
  return String((tx && tx.verboseData && tx.verboseData.transactionId) || "").toLowerCase();
}

function koniSompi(tx) {
  let sompi = 0n;
  for (const out of (tx && tx.outputs) || []) {
    const raw = out && (out.amount != null ? out.amount : out.value);
    try { sompi += BigInt(raw || 0); } catch { /* skip a bad output */ }
  }
  return sompi;
}

function koniCoinbase(tx) {
  const sub = String((tx && (tx.subnetworkId || tx.subnetwork_id)) || "").toLowerCase().replace(/^0x/, "");
  return sub === COINBASE;
}

export function parseKoniTip(dag, block) {
  const blue = String((dag && (dag.virtualDaaScore || dag.blueScore)) || "");
  const verbose = block && block.verboseData;
  const header = block && block.header;
  const hash = String(
    (verbose && verbose.hash) || (header && header.hash) || (dag && dag.sink) || ""
  ).toLowerCase();
  const accepted = /^[0-9a-f]{64}$/.test(hash) ? { id: hash, blue } : null;
  const txs = [];
  let reward = null;
  const list = block && Array.isArray(block.transactions) ? block.transactions : [];
  for (const tx of list) {
    const id = koniTxId(tx);
    if (!/^[0-9a-f]{64}$/.test(id)) continue;
    const sompi = koniSompi(tx).toString();
    if (koniCoinbase(tx)) {
      if (!reward) reward = { id, sompi };
      continue;
    }
    txs.push({ id, sompi });
    if (txs.length >= 4) break;
  }
  return { blue, txs, accepted, reward };
}

export async function fetchKoni(fetchImpl) {
  if (standIn(fetchImpl)) {
    const dagRes = await fetchImpl(TN10_REST + "/info/blockdag", { headers: { accept: "application/json" } });
    if (!dagRes.ok) throw new Error("Testnet-10 did not return the tip.");
    const dag = await dagRes.json();
    const sink = String((dag && dag.sink) || "");
    if (!/^[0-9a-f]{64}$/.test(sink)) throw new Error("Testnet-10 tip was empty.");
    const blockRes = await fetchImpl(TN10_REST + "/blocks/" + sink, { headers: { accept: "application/json" } });
    if (!blockRes.ok) throw new Error("Testnet-10 did not return that block.");
    const block = await blockRes.json();
    return { ok: true, network: "testnet-14", ...parseKoniTip(dag, block) };
  }
  const { dag, block } = await call(async (client) => {
    const dag = await withTimeout(client.getBlockDagInfo(), 3000, "The local Testnet-14 node did not return the tip.");
    const sink = String((dag && dag.sink) || "");
    if (!/^[0-9a-f]{64}$/.test(sink)) throw new Error("Testnet-14 tip was empty.");
    const got = await withTimeout(client.getBlock({ hash: sink, includeTransactions: true }), 3000, "The local Testnet-14 node did not return that block.");
    return { dag, block: (got && (got.block || got)) || {} };
  });
  return { ok: true, network: "testnet-14", ...parseKoniTip(dag, block) };
}

/** Accepted transaction in the REST shape. A test double uses one URL. Live walks the local TN14 chain. */
export async function fetchTx(txid, fetchImpl) {
  const id = String(txid || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(id)) throw new Error("Paste the 64-character transaction id.");
  if (standIn(fetchImpl)) {
    const url = TN10_REST + "/transactions/" + id + "?resolve_previous_outpoints=light";
    const res = await fetchImpl(url, { headers: { accept: "application/json" } });
    if (res.status === 404) throw new Error("That transaction is not on Testnet 10 yet.");
    if (!res.ok) throw new Error("Testnet-10 did not return that transaction.");
    return res.json();
  }
  return call(async (client) => {
    const dag = await withTimeout(client.getBlockDagInfo(), 3000, "The local Testnet-14 node did not return the tip.");
    let hash = String((dag && dag.sink) || "").toLowerCase();
    for (let i = 0; i < LOOKBACK && /^[0-9a-f]{64}$/.test(hash); i += 1) {
      const got = await withTimeout(client.getBlock({ hash, includeTransactions: false }), 3000, "The local Testnet-14 node did not return that block.");
      const header = ((got && (got.block || got)) || {}).header || {};
      const next = parentOf(header).toLowerCase();
      if (!next) break;
      hash = next;
    }
    const chain = await withTimeout(
      client.getVirtualChainFromBlockV2({ startHash: hash, dataVerbosityLevel: "High" }),
      20000,
      "The local Testnet-14 node did not return the accepted transactions."
    );
    for (const group of (chain && chain.chainBlockAcceptedTransactions) || []) {
      for (const tx of (group && group.acceptedTransactions) || []) {
        const rest = acceptedToRest(tx);
        if (rest.transaction_id === id) return rest;
      }
    }
    throw new Error("That transaction is not on Testnet 14 yet.");
  });
}

/** Live TN14 has no KNS index, so a real fetch returns null. A test double still parses the old owner URL. */
export async function resolveName(name, fetchImpl) {
  const domain = normalizeKasName(name);
  if (!domain) throw new Error("Type a .kas name, letters and numbers, or keep the kaspatest address.");
  if (!standIn(fetchImpl)) return null;
  const url = KNS_REST + "/" + encodeURIComponent(domain) + "/owner";
  let res;
  try {
    res = await fetchImpl(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(8000) });
  } catch {
    throw new Error("The KNS testnet index did not answer.");
  }
  if (res.status === 404) return null;
  const body = await res.json().catch(() => null);
  if (!res.ok && !body) throw new Error("KNS did not answer.");
  return parseKns(body, domain);
}

export function paymentFromTx(tx, from, need) {
  return extractPayment(tx, { from, to: RESERVE, need });
}
