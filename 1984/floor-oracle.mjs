/** Desk Floor oracle and Paper owner keys for Paper Hall. Testnet classroom. Not a market.
 *  paper.ag Floor.quote and Floor.open require blake2b(oracle_pk) == oracle and checkSig.
 *  paper.ag Paper.fill requires blake2b(owner_pk) == owner and checkSig (tickets.ag redeem).
 *  This till verifies BIP-340 over those messages. FIXTURE_ORACLE_PRIV is a debugger scalar.
 *  Never fund it. Never print it. */

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const FLOOR_QUOTE_TAG = "K1984/floor/quote";
export const FLOOR_OPEN_TAG = "K1984/floor/open";
export const PAPER_FILL_TAG = "K1984/paper/fill";
export const PAPER_CANCEL_TAG = "K1984/paper/cancel";
export const PAPER_TRANSFER_TAG = "K1984/paper/transfer";
export const PAPER_REDEEM_TAG = "K1984/paper/redeem";

const FIXTURE_ORACLE_PRIV = Uint8Array.from([
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1,
]);

const kit = path.join(path.dirname(fileURLToPath(import.meta.url)), "statement-kit", "node_modules");
let noblePromise;

function loadNoble() {
  if (!noblePromise) {
    const curves = pathToFileURL(path.join(kit, "@noble", "curves", "esm", "secp256k1.js")).href;
    const blake2 = pathToFileURL(path.join(kit, "@noble", "hashes", "esm", "blake2b.js")).href;
    noblePromise = Promise.all([import(curves), import(blake2)]).then(([c, b2]) => ({
      schnorr: c.schnorr,
      blake2b: b2.blake2b,
    }));
  }
  return noblePromise;
}

function hexToBytes(text) {
  const hex = String(text || "").toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]*$/.test(hex) || hex.length % 2) throw new Error("That oracle field is not hex.");
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function u64le(value) {
  const n = BigInt(value || 0);
  if (n < 0n) throw new Error("A quote field cannot be negative.");
  const out = new Uint8Array(8);
  const view = new DataView(out.buffer);
  view.setUint32(0, Number(n & 0xffffffffn), true);
  view.setUint32(4, Number((n >> 32n) & 0xffffffffn), true);
  return out;
}

export function quotePreimage({ paper, cents, nowCents, seq }) {
  const tag = new TextEncoder().encode(FLOOR_QUOTE_TAG);
  const id = new TextEncoder().encode(String(paper || "").toLowerCase());
  const out = new Uint8Array(tag.length + id.length + 24);
  out.set(tag, 0);
  out.set(id, tag.length);
  out.set(u64le(cents), tag.length + id.length);
  out.set(u64le(nowCents), tag.length + id.length + 8);
  out.set(u64le(seq), tag.length + id.length + 16);
  return out;
}

export async function floorOraclePub(priv = FIXTURE_ORACLE_PRIV) {
  const { schnorr } = await loadNoble();
  return schnorr.getPublicKey(priv);
}

export async function floorOracleId(priv = FIXTURE_ORACLE_PRIV) {
  const { blake2b } = await loadNoble();
  return blake2b(await floorOraclePub(priv), { dkLen: 32 });
}

export async function floorOracleIdHex(priv = FIXTURE_ORACLE_PRIV) {
  return bytesToHex(await floorOracleId(priv));
}

export async function signFloorQuote({ paper, cents, nowCents, seq, priv = FIXTURE_ORACLE_PRIV }) {
  const { schnorr, blake2b } = await loadNoble();
  const preimage = quotePreimage({ paper, cents, nowCents, seq });
  const digest = blake2b(preimage, { dkLen: 32 });
  const pk = schnorr.getPublicKey(priv);
  const sig = schnorr.sign(digest, priv);
  return {
    tag: FLOOR_QUOTE_TAG,
    paper: String(paper || "").toLowerCase(),
    cents: String(cents),
    nowCents: String(nowCents),
    seq: String(seq || "0"),
    digest: bytesToHex(digest),
    oracleSig: bytesToHex(sig),
    oraclePk: bytesToHex(pk),
    oracleId: bytesToHex(blake2b(pk, { dkLen: 32 })),
  };
}

export async function verifyFloorQuote({ paper, cents, nowCents, seq, oracleSig, oraclePk, expectedId }) {
  const { schnorr, blake2b } = await loadNoble();
  const pk = hexToBytes(oraclePk);
  const sig = hexToBytes(oracleSig);
  if (pk.length !== 32) throw new Error("That oracle key is not 32 bytes.");
  if (sig.length !== 64) throw new Error("That oracle signature is not 64 bytes.");
  const id = blake2b(pk, { dkLen: 32 });
  const want = expectedId ? hexToBytes(expectedId) : await floorOracleId();
  if (want.length !== 32 || bytesToHex(id) !== bytesToHex(want)) {
    throw new Error("That oracle is not this floor.");
  }
  const preimage = quotePreimage({ paper, cents, nowCents, seq });
  const digest = blake2b(preimage, { dkLen: 32 });
  if (!schnorr.verify(sig, digest, pk)) {
    throw new Error("The floor oracle did not sign this quote.");
  }
  return { ok: true, oracleId: bytesToHex(id), oraclePk: bytesToHex(pk) };
}

export function openPreimage({ paper, shares, cents, seq, address }) {
  const enc = new TextEncoder();
  const tag = enc.encode(FLOOR_OPEN_TAG);
  const id = enc.encode(String(paper || "").toLowerCase());
  const buyer = enc.encode(String(address || "").toLowerCase());
  const out = new Uint8Array(tag.length + id.length + 24 + buyer.length);
  out.set(tag, 0);
  out.set(id, tag.length);
  out.set(u64le(shares), tag.length + id.length);
  out.set(u64le(cents), tag.length + id.length + 8);
  out.set(u64le(seq), tag.length + id.length + 16);
  out.set(buyer, tag.length + id.length + 24);
  return out;
}

export async function signFloorOpen({ paper, shares, cents, seq, address, priv = FIXTURE_ORACLE_PRIV }) {
  const { schnorr, blake2b } = await loadNoble();
  const preimage = openPreimage({ paper, shares, cents, seq, address });
  const digest = blake2b(preimage, { dkLen: 32 });
  const pk = schnorr.getPublicKey(priv);
  const sig = schnorr.sign(digest, priv);
  return {
    tag: FLOOR_OPEN_TAG,
    paper: String(paper || "").toLowerCase(),
    shares: String(shares),
    cents: String(cents),
    seq: String(seq || "0"),
    address: String(address || "").toLowerCase(),
    digest: bytesToHex(digest),
    oracleSig: bytesToHex(sig),
    oraclePk: bytesToHex(pk),
    oracleId: bytesToHex(blake2b(pk, { dkLen: 32 })),
  };
}

export async function verifyFloorOpen({ paper, shares, cents, seq, address, oracleSig, oraclePk, expectedId }) {
  const { schnorr, blake2b } = await loadNoble();
  const pk = hexToBytes(oraclePk);
  const sig = hexToBytes(oracleSig);
  if (pk.length !== 32) throw new Error("That oracle key is not 32 bytes.");
  if (sig.length !== 64) throw new Error("That oracle signature is not 64 bytes.");
  const id = blake2b(pk, { dkLen: 32 });
  const want = expectedId ? hexToBytes(expectedId) : await floorOracleId();
  if (want.length !== 32 || bytesToHex(id) !== bytesToHex(want)) {
    throw new Error("That oracle is not this floor.");
  }
  const preimage = openPreimage({ paper, shares, cents, seq, address });
  const digest = blake2b(preimage, { dkLen: 32 });
  if (!schnorr.verify(sig, digest, pk)) {
    throw new Error("The floor oracle did not sign this open.");
  }
  return { ok: true, oracleId: bytesToHex(id), oraclePk: bytesToHex(pk) };
}

export function otherOraclePriv() {
  const priv = new Uint8Array(FIXTURE_ORACLE_PRIV);
  priv[31] = 2;
  return priv;
}

function asPriv(bytes) {
  const out = new Uint8Array(bytes);
  if (out.every((b) => b === 0)) out[31] = 1;
  return out;
}

export async function paperOwnerPriv(address, seed = FIXTURE_ORACLE_PRIV) {
  const { blake2b } = await loadNoble();
  const enc = new TextEncoder();
  const tag = enc.encode("K1984/paper/owner");
  const addr = enc.encode(String(address || "").toLowerCase());
  const msg = new Uint8Array(tag.length + addr.length);
  msg.set(tag, 0);
  msg.set(addr, tag.length);
  return asPriv(blake2b(msg, { dkLen: 32, key: seed }));
}

export async function paperOwnerId(address, seed = FIXTURE_ORACLE_PRIV) {
  const { schnorr, blake2b } = await loadNoble();
  const pk = schnorr.getPublicKey(await paperOwnerPriv(address, seed));
  return blake2b(pk, { dkLen: 32 });
}

export async function paperOwnerIdHex(address, seed = FIXTURE_ORACLE_PRIV) {
  return bytesToHex(await paperOwnerId(address, seed));
}

function actionPreimage(tagStr, { escrow, paper, shares, live, address, extra }) {
  const enc = new TextEncoder();
  const tag = enc.encode(tagStr);
  const id = enc.encode(String(escrow || ""));
  const ticker = enc.encode(String(paper || "").toLowerCase());
  const buyer = enc.encode(String(address || "").toLowerCase());
  const more = extra ? enc.encode(String(extra).toLowerCase()) : new Uint8Array(0);
  const out = new Uint8Array(tag.length + id.length + ticker.length + 16 + buyer.length + more.length);
  out.set(tag, 0);
  out.set(id, tag.length);
  out.set(ticker, tag.length + id.length);
  out.set(u64le(shares), tag.length + id.length + ticker.length);
  out.set(u64le(live), tag.length + id.length + ticker.length + 8);
  out.set(buyer, tag.length + id.length + ticker.length + 16);
  if (more.length) out.set(more, tag.length + id.length + ticker.length + 16 + buyer.length);
  return out;
}

export function fillPreimage(fields) {
  return actionPreimage(PAPER_FILL_TAG, fields);
}

export function cancelPreimage(fields) {
  return actionPreimage(PAPER_CANCEL_TAG, fields);
}

export function transferPreimage(fields) {
  return actionPreimage(PAPER_TRANSFER_TAG, fields);
}

export function redeemPreimage(fields) {
  return actionPreimage(PAPER_REDEEM_TAG, fields);
}

export async function signPaperFill({ escrow, paper, shares, live, address, priv }) {
  const { schnorr, blake2b } = await loadNoble();
  const key = priv || (await paperOwnerPriv(address));
  const preimage = fillPreimage({ escrow, paper, shares, live, address });
  const digest = blake2b(preimage, { dkLen: 32 });
  const pk = schnorr.getPublicKey(key);
  const sig = schnorr.sign(digest, key);
  return {
    tag: PAPER_FILL_TAG,
    escrow: String(escrow || ""),
    paper: String(paper || "").toLowerCase(),
    shares: String(shares),
    live: String(live),
    address: String(address || "").toLowerCase(),
    digest: bytesToHex(digest),
    ownerSig: bytesToHex(sig),
    ownerPk: bytesToHex(pk),
    ownerId: bytesToHex(blake2b(pk, { dkLen: 32 })),
  };
}

async function verifyPaperAction(tag, missing, { escrow, paper, shares, live, address, extra, ownerSig, ownerPk, expectedId }) {
  const { schnorr, blake2b } = await loadNoble();
  const pk = hexToBytes(ownerPk);
  const sig = hexToBytes(ownerSig);
  if (pk.length !== 32) throw new Error("That owner key is not 32 bytes.");
  if (sig.length !== 64) throw new Error("That owner signature is not 64 bytes.");
  const id = blake2b(pk, { dkLen: 32 });
  const want = expectedId ? hexToBytes(expectedId) : await paperOwnerId(address);
  if (want.length !== 32 || bytesToHex(id) !== bytesToHex(want)) {
    throw new Error("That key is not this paper's owner.");
  }
  const preimage = actionPreimage(tag, { escrow, paper, shares, live, address, extra });
  const digest = blake2b(preimage, { dkLen: 32 });
  if (!schnorr.verify(sig, digest, pk)) {
    throw new Error(missing);
  }
  return { ok: true, ownerId: bytesToHex(id), ownerPk: bytesToHex(pk) };
}

export async function verifyPaperFill(input) {
  return verifyPaperAction(PAPER_FILL_TAG, "The paper owner did not sign this fill.", input);
}

export async function signPaperCancel({ escrow, paper, shares, live, address, priv }) {
  const { schnorr, blake2b } = await loadNoble();
  const key = priv || (await paperOwnerPriv(address));
  const preimage = cancelPreimage({ escrow, paper, shares, live, address });
  const digest = blake2b(preimage, { dkLen: 32 });
  const pk = schnorr.getPublicKey(key);
  const sig = schnorr.sign(digest, key);
  return {
    tag: PAPER_CANCEL_TAG,
    escrow: String(escrow || ""),
    paper: String(paper || "").toLowerCase(),
    shares: String(shares),
    live: String(live),
    address: String(address || "").toLowerCase(),
    digest: bytesToHex(digest),
    ownerSig: bytesToHex(sig),
    ownerPk: bytesToHex(pk),
    ownerId: bytesToHex(blake2b(pk, { dkLen: 32 })),
  };
}

export async function verifyPaperCancel(input) {
  return verifyPaperAction(PAPER_CANCEL_TAG, "The paper owner did not sign this cancel.", input);
}

export async function signPaperTransfer({ escrow, paper, shares, live, address, to, priv }) {
  const { schnorr, blake2b } = await loadNoble();
  const key = priv || (await paperOwnerPriv(address));
  const extra = String(to || "").toLowerCase();
  const preimage = transferPreimage({ escrow, paper, shares, live, address, extra });
  const digest = blake2b(preimage, { dkLen: 32 });
  const pk = schnorr.getPublicKey(key);
  const sig = schnorr.sign(digest, key);
  return {
    tag: PAPER_TRANSFER_TAG,
    escrow: String(escrow || ""),
    paper: String(paper || "").toLowerCase(),
    shares: String(shares),
    live: String(live),
    address: String(address || "").toLowerCase(),
    to: extra,
    digest: bytesToHex(digest),
    ownerSig: bytesToHex(sig),
    ownerPk: bytesToHex(pk),
    ownerId: bytesToHex(blake2b(pk, { dkLen: 32 })),
  };
}

export async function verifyPaperTransfer(input) {
  return verifyPaperAction(PAPER_TRANSFER_TAG, "The paper owner did not sign this transfer.", {
    ...input,
    extra: String(input.to || "").toLowerCase(),
  });
}

export async function signPaperRedeem({ escrow, paper, shares, live, address, priv }) {
  const { schnorr, blake2b } = await loadNoble();
  const key = priv || (await paperOwnerPriv(address));
  const preimage = redeemPreimage({ escrow, paper, shares, live, address });
  const digest = blake2b(preimage, { dkLen: 32 });
  const pk = schnorr.getPublicKey(key);
  const sig = schnorr.sign(digest, key);
  return {
    tag: PAPER_REDEEM_TAG,
    escrow: String(escrow || ""),
    paper: String(paper || "").toLowerCase(),
    shares: String(shares),
    live: String(live),
    address: String(address || "").toLowerCase(),
    digest: bytesToHex(digest),
    ownerSig: bytesToHex(sig),
    ownerPk: bytesToHex(pk),
    ownerId: bytesToHex(blake2b(pk, { dkLen: 32 })),
  };
}

export async function verifyPaperRedeem(input) {
  return verifyPaperAction(PAPER_REDEEM_TAG, "The paper owner did not sign this redeem.", input);
}
