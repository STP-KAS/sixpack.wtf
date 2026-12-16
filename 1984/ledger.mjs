/** Village ledger. Tag balances. The chain check happens before these functions run. */

import {
  GLOBAL_REDEEM_CAP,
  MAX_REDEEM_SOMPI,
  MIN_REDEEM_SOMPI,
  PRACTICE_CENTS,
  RAILS,
  RESERVE,
  assertTestnet,
  centsForSompi,
  classroomRail,
  dayKey,
  lockShare,
  railName,
  sompiForCents,
} from "./money.mjs";
import {
  extensionFor,
  holderMint,
  normalizeTick,
  olafExtension,
  requireIncrease,
  standardTransfer,
  tokenExtension,
} from "./kcc20.mjs";
import { burnNotes, cleanPool, depositNote, emptyPool, moveNotes } from "./olaf-pool.mjs";
import { kusdHolding } from "./kusd.mjs";
import {
  cancelOpen,
  creditShares,
  debitShares,
  escrowById,
  fillOpen,
  moveFilledEscrows,
  paperById,
  paperHolding,
  pruneOrphanShares,
  publicPaper,
  quoteCents,
  recordFill,
  recordOpen,
  redeemFilled,
  redeemShares,
  stepQuote,
} from "./paper.mjs";
import {
  paperOwnerIdHex,
  verifyFloorOpen,
  verifyFloorQuote,
  verifyPaperCancel,
  verifyPaperFill,
  verifyPaperRedeem,
  verifyPaperTransfer,
} from "./floor-oracle.mjs";
import { chainPublic } from "./peg-book.mjs";
import { accountNames } from "./layer.mjs";
import { publicSeal } from "./seal.mjs";
import { SHOPS, huntById, itemBySku, shopById } from "./world.mjs";
import {
  AMM_PAIR,
  emptyCore,
  getPair,
  mintedShares,
  publicDex,
  quoteBuy,
  quoteRatioOut,
  quoteRatioPay,
  quoteTake,
  readCore,
  readDex,
  registerPair,
  registryAuthorizesAsset,
  sideOf,
} from "./dex-pool.mjs";

export { publicDex } from "./dex-pool.mjs";

export function freshState() {
  return { accounts: {}, txids: {}, receipts: [], redeemedSompi: "0", seq: "0", hunts: {}, mints: {}, offers: [] };
}

export function defaultRules() {
  return { dailyCapCents: 0, shops: [], rails: [], confirmOverCents: 0 };
}

const SHOP_IDS = new Set(SHOPS.map((s) => s.id));

export function normalizeRules(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const daily = Number(src.dailyCapCents ?? 0);
  const confirm = Number(src.confirmOverCents ?? 0);
  if (!Number.isInteger(daily) || daily < 0 || daily > 10_000_000) {
    throw new Error("Daily cap must be a whole number of cents, from 0 to 100000.00.");
  }
  if (!Number.isInteger(confirm) || confirm < 0 || confirm > 10_000_000) {
    throw new Error("Confirm line must be a whole number of cents.");
  }
  const shops = Array.isArray(src.shops) ? src.shops.map(String) : [];
  const rails = Array.isArray(src.rails) ? src.rails.map(String) : [];
  if (shops.some((id) => !SHOP_IDS.has(id))) throw new Error("Unknown shop in the spending rule.");
  if (rails.some((id) => id !== "olaf" && !RAILS.includes(id))) throw new Error("Unknown rail in the spending rule.");
  return {
    dailyCapCents: daily,
    confirmOverCents: confirm,
    shops: [...new Set(shops)],
    rails: [...new Set(rails)],
  };
}

function clone(state) {
  return structuredClone(state);
}

function ensure(state, address) {
  const key = address.toLowerCase();
  if (!state.accounts[key]) {
    state.accounts[key] = {
      address,
      poc: "0",
      kusdt: "0",
      pocBacked: "0",
      kusdtBacked: "0",
      pocLiability: "0",
      kusdtLiability: "0",
      liability: "0",
      kusdtFrozen: false,
      practice: false,
      roadster: false,
      rules: defaultRules(),
      spentDay: "",
      spentCents: "0",
      seq: "0",
      poolKas: "0",
      poolShares: "0",
      fiat: "0",
    };
  }
  settleRails(state.accounts[key]);
  return state.accounts[key];
}

/** Older rows stored one sompi pool. Split it by the locked tags. A later quote is not a price. */
function splitLock(account) {
  if (account.pocLiability != null && account.kusdtLiability != null) {
    return { poc: bi(account.pocLiability), kusdt: bi(account.kusdtLiability) };
  }
  const legacy = bi(account.liability);
  const pocBacked = bi(account.pocBacked);
  const kusdtBacked = bi(account.kusdtBacked);
  const backed = pocBacked + kusdtBacked;
  if (legacy <= 0n || backed <= 0n) return { poc: 0n, kusdt: 0n };
  const poc = (legacy * pocBacked) / backed;
  return { poc, kusdt: legacy - poc };
}

function settleRails(account) {
  const split = splitLock(account);
  account.pocLiability = String(split.poc);
  account.kusdtLiability = String(split.kusdt);
  account.liability = String(split.poc + split.kusdt);
}

function syncLiability(account) {
  account.liability = String(bi(account.pocLiability) + bi(account.kusdtLiability));
}

function liabilityField(rail) {
  return rail === "poc" ? "pocLiability" : "kusdtLiability";
}

function bi(value) {
  return BigInt(value || 0);
}

export function checkRules(account, { shop, rail, cents, confirmed }, today) {
  const rules = normalizeRules(account.rules);
  const cost = BigInt(cents);
  if (rules.rails.length && !rules.rails.includes(rail)) {
    throw new Error("Your spending rule blocks the " + railName(rail) + " rail.");
  }
  if (shop && rules.shops.length && !rules.shops.includes(shop)) {
    throw new Error("Your spending rule blocks this shop.");
  }
  if (rules.dailyCapCents > 0) {
    const spent = account.spentDay === today ? bi(account.spentCents) : 0n;
    if (spent + cost > BigInt(rules.dailyCapCents)) throw new Error("Daily spending cap reached.");
  }
  if (rules.confirmOverCents > 0 && cost > BigInt(rules.confirmOverCents) && !confirmed) {
    return { needsConfirm: true };
  }
  return { needsConfirm: false };
}

function bumpSpent(account, today, cents) {
  const spent = account.spentDay === today ? bi(account.spentCents) : 0n;
  account.spentDay = today;
  account.spentCents = String(spent + cents);
}

function pushReceipt(state, account, row) {
  state.seq = String(bi(state.seq) + 1n);
  if (row.rail === "kusdt") account.seq = String(bi(account.seq) + 1n);
  const receipt = {
    id: state.seq,
    at: row.at,
    address: account.address,
    kind: row.kind,
    shop: row.shop || "",
    sku: row.sku || "",
    rail: row.rail,
    cents: String(row.cents),
    sompi: row.sompi ? String(row.sompi) : "0",
    txid: row.txid || "",
    seq: state.seq,
    kusdtSeq: account.seq,
    note: row.note || "",
  };
  state.receipts.push(receipt);
  if (state.receipts.length > 400) state.receipts.splice(0, state.receipts.length - 400);
  return receipt;
}

function fields(rail) {
  return rail === "poc" ? ["poc", "pocBacked"] : ["kusdt", "kusdtBacked"];
}

/** Shops burn practice coins first. Burning locked units extinguishes that share of the lock. */
function takeToken(account, rail, cents) {
  const [field, backedField] = fields(rail);
  const have = bi(account[field]);
  if (have < cents) throw new Error("Not enough " + railName(rail) + ".");
  const backed = bi(account[backedField]);
  const practice = have - backed;
  const fromPractice = practice >= cents ? cents : practice;
  const fromBacked = cents - fromPractice;
  if (fromBacked > 0n) {
    const box = liabilityField(rail);
    const share = lockShare(account[box], backed, fromBacked);
    account[box] = String(bi(account[box]) - share);
    syncLiability(account);
  }
  account[field] = String(have - cents);
  account[backedField] = String(backed - fromBacked);
}

/** Redeems burn the locked cents themselves. Practice coins cannot be cashed out. */
function takeBacked(account, rail, cents) {
  const [field, backedField] = fields(rail);
  const have = bi(account[field]);
  const backed = bi(account[backedField]);
  if (backed < cents) throw new Error("Practice coins spend in the shops. Only locked tKAS can be redeemed.");
  if (have < cents) throw new Error("Not enough " + railName(rail) + ".");
  account[field] = String(have - cents);
  account[backedField] = String(backed - cents);
}

export function publicAccount(state, address) {
  const clean = assertTestnet(address);
  const account = state.accounts[clean.toLowerCase()];
  const base = account || {
    address: clean,
    poc: "0",
    kusdt: "0",
    pocBacked: "0",
    kusdtBacked: "0",
    pocLiability: "0",
    kusdtLiability: "0",
    liability: "0",
    kusdtFrozen: false,
    practice: false,
    rules: defaultRules(),
    spentDay: "",
    spentCents: "0",
    seq: "0",
    poolKas: "0",
    poolShares: "0",
    fiat: "0",
  };
  const receipts = state.receipts.filter((row) => row.address.toLowerCase() === clean.toLowerCase()).slice(-12);
  const locks = splitLock(base);
  const chain = chainPublic(base);
  return {
    address: clean,
    poc: String(bi(base.poc) + chain.pocCents),
    kusdt: String(bi(base.kusdt) + chain.kusdtCents),
    pocBacked: String(bi(base.pocBacked) + chain.pocCents),
    kusdtBacked: String(bi(base.kusdtBacked) + chain.kusdtCents),
    pocLiability: String(locks.poc + chain.pocSompi),
    kusdtLiability: String(locks.kusdt + chain.kusdtSompi),
    liability: String(locks.poc + locks.kusdt + chain.pocSompi + chain.kusdtSompi),
    kusdtFrozen: !!base.kusdtFrozen || chain.kusdtFrozen,
    peg: chain.count > 0,
    practice: !!base.practice,
    roadster: !!base.roadster,
    stream: Array.isArray(base.stream) ? base.stream.slice() : [],
    displayName: typeof base.displayName === "string" ? base.displayName : "",
    knsName: typeof base.knsName === "string" ? base.knsName : "",
    knsNames: accountNames(base),
    seal: publicSeal(base.seal),
    rules: base.rules,
    spentDay: base.spentDay,
    spentCents: base.spentCents,
    seq: base.seq,
    tokens: tokenHoldings(state, base),
    olafPending: pendingFor(state, clean),
    ...kusdHolding(state, clean),
    ...paperHolding(state, clean),
    receipts,
    poolKas: String(bi(base.poolKas)),
    poolShares: String(readDex(state).holders[clean.toLowerCase()] || base.poolShares || "0"),
    fiat: String(bi(base.fiat)),
  };
}

export function publicMints(state) {
  const book = (state && state.mints) || {};
  const accounts = (state && state.accounts) || {};
  return Object.keys(book)
    .map((extension) => {
      const row = book[extension];
      const holders = Object.keys(accounts)
        .map((address) => {
          const bag = accounts[address] && accounts[address].tokens;
          return { address, amount: String((bag && bag[extension]) || "0") };
        })
        .filter((item) => item.amount !== "0")
        .sort((a, b) => {
          const left = bi(a.amount);
          const right = bi(b.amount);
          if (left === right) return a.address.localeCompare(b.address);
          return left > right ? -1 : 1;
        });
      const cap = bi(row.cap);
      const supply = bi(row.supply);
      return {
        name: row.name,
        extension,
        supply: String(row.supply || "0"),
        cap: String(row.cap || "0"),
        opener: typeof row.opener === "string" ? row.opener : "",
        sealed: row.sealed === true,
        ...(row.remaining != null ? { remaining: String(row.remaining) } : {}),
        done: cap > 0n && supply >= cap,
        holderCount: holders.length,
        holders,
        txs: mintTxs(state, row),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function publicOffers(state) {
  const rows = (state && state.offers) || [];
  return rows.map((row) => ({
    id: String(row.id || ""),
    address: row.address || "",
    payName: row.payName || "",
    payAmount: String(row.payAmount || "0"),
    recvName: row.recvName || "",
    recvAmount: String(row.recvAmount || "0"),
    at: row.at || 0,
  }));
}

function mintTxs(state, row) {
  const logged = Array.isArray(row.moves) ? row.moves : [];
  const source = logged.length
    ? logged
    : ((state && state.receipts) || []).filter((item) => item.kind === "mint" && item.sku === row.name);
  return source.slice(-40).map((item) => ({
    id: String(item.id || ""),
    at: item.at || 0,
    address: item.address || "",
    to: item.to || "",
    amount: item.amount != null && item.amount !== "" ? String(item.amount) : "",
    op: item.op || "",
    note: item.note || "",
  }));
}

function rememberMint(state, book, receipt, move) {
  if (!Array.isArray(book.moves)) book.moves = [];
  if (!book.moves.length) {
    book.moves = ((state && state.receipts) || [])
      .filter((item) => item.kind === "mint" && item.sku === book.name && item.id !== receipt.id)
      .slice(-39)
      .map((item) => ({
        id: item.id,
        at: item.at,
        address: item.address,
        to: "",
        amount: "",
        op: "",
        note: item.note || "",
      }));
  }
  book.moves.push({
    id: receipt.id,
    at: receipt.at,
    address: move.address,
    to: move.to || "",
    amount: move.amount,
    op: move.op,
    note: receipt.note || "",
  });
  if (book.moves.length > 40) book.moves.splice(0, book.moves.length - 40);
}

function tokenHoldings(state, account) {
  const bag = (account && account.tokens) || {};
  const book = (state && state.mints) || {};
  return Object.keys(bag)
    .map((extension) => ({
      name: book[extension] ? book[extension].name : "",
      extension,
      amount: String(bag[extension] || "0"),
    }))
    .filter((row) => row.name && row.name !== "OLAF" && row.amount !== "0")
    .sort((a, b) => a.name.localeCompare(b.name));
}

const MAX_MINT = 1_000_000_000_000_000_000n;

function wholeAmount(value) {
  const text = String(value ?? "").trim();
  if (!/^[0-9]+$/.test(text)) throw new Error("Type a whole amount above zero.");
  const amount = BigInt(text);
  if (amount <= 0n) throw new Error("Type a whole amount above zero.");
  if (amount > MAX_MINT) throw new Error("That amount is too large. One mint can be at most " + MAX_MINT.toString() + ".");
  return amount;
}

function wholeCap(value) {
  const text = String(value ?? "").trim();
  if (text === "" || text === "0") return 0n;
  if (!/^[0-9]+$/.test(text)) throw new Error("Type a whole number. 0 means no cap.");
  const cap = BigInt(text);
  if (cap > MAX_MINT) throw new Error("That cap is too large.");
  return cap;
}

function bagOf(account) {
  if (!account.tokens) account.tokens = {};
  return account.tokens;
}

function heldOf(account, extension) {
  return bi(bagOf(account)[extension]);
}

function setHeld(account, extension, amount) {
  bagOf(account)[extension] = String(amount);
}

function openBook(state, name) {
  const extension = tokenExtension(name);
  const book = state.mints && state.mints[extension];
  if (!book || book.name !== name) throw new Error("That token is not open yet. Open it first.");
  return { extension, book };
}

function tradeResult(next, address, receipt) {
  return {
    state: next,
    result: {
      ok: true,
      receipt,
      account: publicAccount(next, address),
      mints: publicMints(next),
      offers: publicOffers(next),
    },
  };
}

/**
 * One name for another, on this square. The pay side waits here until someone takes it.
 * Two standard transfers, one extension each. Not Zealous Swap and not Kaspa.com.
 */
function applyOffer(state, input, now, address, option) {
  const next = clone(state);
  if (!Array.isArray(next.offers)) next.offers = [];
  if (option === "take" || option === "pull") {
    const found = next.offers.findIndex((row) => String(row.id) === String(input.offer || ""));
    if (found < 0) throw new Error("That offer is gone.");
    const offer = next.offers[found];
    const maker = ensure(next, offer.address);
    const pay = bi(offer.payAmount);
    const recv = bi(offer.recvAmount);
    if (option === "pull") {
      if (maker.address.toLowerCase() !== address.toLowerCase()) {
        throw new Error("Only the address that offered can pull it back.");
      }
      const before = heldOf(maker, offer.payExtension);
      standardTransfer([{ amount: pay, extension: offer.payExtension }], [{ amount: pay, extension: offer.payExtension }]);
      holderMint(before, before + pay, offer.payExtension, maker.address);
      setHeld(maker, offer.payExtension, before + pay);
      next.offers.splice(found, 1);
      const book = next.mints[offer.payExtension];
      const receipt = pushReceipt(next, maker, {
        at: now,
        kind: "mint",
        sku: offer.payName,
        rail: "poc",
        cents: 0n,
        note: "Pulled back " + offer.payAmount + " " + offer.payName + ". The offer is off this square. Not a covenant.",
      });
      if (book) rememberMint(next, book, receipt, { address, to: "", amount: offer.payAmount, op: "pull" });
      return tradeResult(next, address, receipt);
    }
    if (maker.address.toLowerCase() === address.toLowerCase()) {
      throw new Error("Pull your own offer back.");
    }
    const taker = ensure(next, address);
    const takerRecv = heldOf(taker, offer.recvExtension);
    if (takerRecv < recv) throw new Error("Not enough " + offer.recvName + ".");
    const makerRecv = heldOf(maker, offer.recvExtension);
    const takerPay = heldOf(taker, offer.payExtension);
    standardTransfer([{ amount: pay, extension: offer.payExtension }], [{ amount: pay, extension: offer.payExtension }]);
    standardTransfer([{ amount: recv, extension: offer.recvExtension }], [{ amount: recv, extension: offer.recvExtension }]);
    holderMint(takerPay, takerPay + pay, offer.payExtension, taker.address);
    holderMint(makerRecv, makerRecv + recv, offer.recvExtension, maker.address);
    setHeld(taker, offer.recvExtension, takerRecv - recv);
    setHeld(maker, offer.recvExtension, makerRecv + recv);
    setHeld(taker, offer.payExtension, takerPay + pay);
    next.offers.splice(found, 1);
    const receipt = pushReceipt(next, taker, {
      at: now,
      kind: "mint",
      sku: offer.payName,
      rail: "poc",
      cents: 0n,
      note: "Traded " + offer.recvAmount + " " + offer.recvName + " for " + offer.payAmount + " " + offer.payName + " on this square. Not Zealous Swap. Not Kaspa.com. No covenant.",
    });
    const payBook = next.mints[offer.payExtension];
    const recvBook = next.mints[offer.recvExtension];
    if (payBook) rememberMint(next, payBook, receipt, { address, to: maker.address, amount: offer.payAmount, op: "trade" });
    if (recvBook) rememberMint(next, recvBook, receipt, { address: maker.address, to: address, amount: offer.recvAmount, op: "trade" });
    return tradeResult(next, address, receipt);
  }
  const payName = normalizeTick(input.name);
  const recvName = normalizeTick(input.recvName);
  if (payName === recvName) throw new Error("Trade two different names.");
  const payAmount = wholeAmount(input.amount);
  const recvAmount = wholeAmount(input.recvAmount);
  const paySide = openBook(next, payName);
  const recvSide = openBook(next, recvName);
  const maker = ensure(next, address);
  const held = heldOf(maker, paySide.extension);
  if (held < payAmount) throw new Error("Not enough " + payName + ".");
  standardTransfer(
    [{ amount: payAmount, extension: paySide.extension }],
    [{ amount: payAmount, extension: paySide.extension }]
  );
  setHeld(maker, paySide.extension, held - payAmount);
  const receipt = pushReceipt(next, maker, {
    at: now,
    kind: "mint",
    sku: payName,
    rail: "poc",
    cents: 0n,
    note: "Offered " + payAmount.toString() + " " + payName + " for " + recvAmount.toString() + " " + recvName + ". The pay side waits on this square. Not Zealous Swap. Not Kaspa.com. No covenant.",
  });
  next.offers.push({
    id: receipt.id,
    address: maker.address,
    payName,
    payExtension: paySide.extension,
    payAmount: payAmount.toString(),
    recvName,
    recvExtension: recvSide.extension,
    recvAmount: recvAmount.toString(),
    at: now,
  });
  rememberMint(next, paySide.book, receipt, { address, to: "", amount: payAmount.toString(), op: "offer" });
  return tradeResult(next, address, receipt);
}

function pendingFor(state, address) {
  const book = (state.olaf && state.olaf.pending) || {};
  const want = String(address || "").toLowerCase();
  return Object.keys(book)
    .filter((txid) => book[txid] && String(book[txid].address || "").toLowerCase() === want)
    .map((txid) => ({ txid, cents: String(book[txid].cents), sompi: String(book[txid].sompi) }));
}

/** Drop the old public OLAF mint. A version-2 pool is a note list, not a balance. */
export function ensureOlaf(state, now) {
  void now;
  if (!state.mints || typeof state.mints !== "object" || Array.isArray(state.mints)) state.mints = {};
  if (!state.accounts || typeof state.accounts !== "object" || Array.isArray(state.accounts)) state.accounts = {};
  if (!Array.isArray(state.receipts)) state.receipts = [];
  if (!state.txids || typeof state.txids !== "object" || Array.isArray(state.txids)) state.txids = {};
  if (state.seq == null) state.seq = "0";
  const extension = olafExtension();
  let retired = false;
  for (const account of Object.values(state.accounts)) {
    if (account && account.tokens && Object.prototype.hasOwnProperty.call(account.tokens, extension)) {
      delete account.tokens[extension];
      retired = true;
    }
  }
  for (const key of Object.keys(state.mints)) {
    const row = state.mints[key];
    if (key === extension || (row && row.name === "OLAF")) {
      delete state.mints[key];
      retired = true;
    }
  }
  if (!state.olaf || state.olaf.version !== 2) {
    retired = true;
    state.olaf = emptyPool();
  } else {
    const raw = JSON.stringify(state.olaf);
    state.olaf = cleanPool(state.olaf);
    if (raw.includes("spendSecret") || raw.includes("\"witness\"")) retired = true;
  }
  return { state, minted: false, retired };
}

function olafReceipt(next, address, now, cents, sompi, txid, note) {
  const account = ensure(next, address);
  return pushReceipt(next, account, {
    at: now,
    kind: "convert",
    rail: "olaf",
    cents,
    sompi,
    txid,
    note,
  });
}

/** Shield tKAS into a note. The witness is checked and is not written onto the book. */
export function applyOlafBuy(state, input, now) {
  const address = assertTestnet(input.address);
  if (address.toLowerCase() === RESERVE.toLowerCase()) throw new Error("The reserve does not shield OLAF for itself.");
  if (!input.payment || !input.payment.txid) throw new Error("Shielding OLAF needs an accepted Testnet-10 transaction.");
  const paid = bi(input.payment.paid);
  if (paid <= 0n) throw new Error("Shielding OLAF needs an accepted Testnet-10 transaction.");
  const cents = centsForSompi(paid, input.usdPerKas);
  if (cents <= 0n) throw new Error("That payment is too small at the live price to buy 0.01 OLAF.");
  const txid = String(input.payment.txid).trim().toLowerCase();
  const seen = state.txids && state.txids[txid];
  if (seen) {
    if (seen.kind !== "convert" || seen.rail !== "olaf" || !sameAddress(seen.address, address)) {
      throw new Error("That transaction was already used.");
    }
    const pending = state.olaf && state.olaf.pending && state.olaf.pending[txid];
    if (pending) {
      return {
        state,
        result: {
          ok: true,
          pending: true,
          peg: false,
          cents: String(pending.cents),
          sompi: String(pending.sompi),
          txid,
          account: publicAccount(state, address),
        },
      };
    }
    const found = convertReceipt(state, txid, "olaf");
    const receipt = found || {
      id: seen.receiptId,
      at: now,
      address,
      kind: "convert",
      shop: "",
      sku: "",
      rail: "olaf",
      cents: String(cents),
      sompi: String(paid),
      txid,
      seq: seen.receiptId || "",
      kusdtSeq: "",
      note: "Shielded OLAF at the live quote.",
    };
    return {
      state,
      result: { ok: true, peg: false, receipt, account: publicAccount(state, address), cents: String(found ? found.cents : cents) },
    };
  }
  const next = clone(state);
  ensureOlaf(next, now);
  depositNote(next.olaf, input.note, cents, paid);
  const receipt = olafReceipt(
    next,
    address,
    now,
    cents,
    paid,
    txid,
    "Shielded OLAF at the live quote. 100 cents are 1.00 OLAF. The tKAS stays in the square reserve as backing. The till checked the witness and did not keep it. Not a covenant."
  );
  next.txids[txid] = { address, kind: "convert", rail: "olaf", receiptId: receipt.id };
  return {
    state: next,
    result: { ok: true, peg: false, receipt, account: publicAccount(next, address), cents: String(cents) },
  };
}

/** The tKAS arrived and the note did not match. The payment stays owed until a note is sealed. */
export function holdOlafPayment(state, input, now) {
  const address = assertTestnet(input.address);
  if (!input.payment || !input.payment.txid) throw new Error("Shielding OLAF needs an accepted Testnet-10 transaction.");
  const paid = bi(input.payment.paid);
  const cents = centsForSompi(paid, input.usdPerKas);
  if (cents <= 0n || paid <= 0n) throw new Error("That payment is too small at the live price to buy 0.01 OLAF.");
  const txid = String(input.payment.txid).trim().toLowerCase();
  const seen = state.txids && state.txids[txid];
  if (seen) {
    const pending = state.olaf && state.olaf.pending && state.olaf.pending[txid];
    if (pending && sameAddress(pending.address, address)) {
      return {
        state,
        result: { ok: true, pending: true, cents: String(pending.cents), sompi: String(pending.sompi), txid, account: publicAccount(state, address) },
      };
    }
    throw new Error("That transaction was already used.");
  }
  const next = clone(state);
  ensureOlaf(next, now);
  next.olaf.pending[txid] = { address, cents: String(cents), sompi: String(paid) };
  const receipt = olafReceipt(
    next,
    address,
    now,
    cents,
    paid,
    txid,
    "tKAS is waiting to be shielded. The dollar amount is fixed at this quote. Not a covenant."
  );
  next.txids[txid] = { address, kind: "convert", rail: "olaf", pending: true, receiptId: receipt.id };
  return {
    state: next,
    result: { ok: true, pending: true, cents: String(cents), sompi: String(paid), txid, receipt, account: publicAccount(next, address) },
  };
}

/** Seal a waiting payment. The witness is checked and is not written onto the book. */
export function claimOlaf(state, input, now) {
  const address = assertTestnet(input.address);
  const txid = String(input.txid || "").trim().toLowerCase();
  const next = clone(state);
  ensureOlaf(next, now);
  const pending = next.olaf.pending[txid];
  if (!pending || !sameAddress(pending.address, address)) throw new Error("That payment is not waiting to be shielded.");
  depositNote(next.olaf, input.note, pending.cents, pending.sompi);
  delete next.olaf.pending[txid];
  if (next.txids[txid]) next.txids[txid].pending = false;
  const receipt = olafReceipt(
    next,
    address,
    now,
    pending.cents,
    pending.sompi,
    txid,
    "Shielded the waiting OLAF note. The till checked the witness and did not keep it. Not a covenant."
  );
  return {
    state: next,
    result: { ok: true, pending: false, cents: String(pending.cents), receipt, account: publicAccount(next, address) },
  };
}

/** Move notes. The pool total stays. No address and no amount is written onto the book. */
export function applyOlafSend(state, input, now) {
  const address = assertTestnet(input.address);
  void now;
  const next = clone(state);
  ensureOlaf(next, now);
  const beforeCents = next.olaf.cents;
  const beforeSompi = next.olaf.sompi;
  moveNotes(next.olaf, input.inputs, input.outputs);
  if (next.olaf.cents !== beforeCents || next.olaf.sompi !== beforeSompi) {
    throw new Error("The shielded notes do not balance.");
  }
  return {
    state: next,
    result: {
      ok: true,
      private: true,
      account: publicAccount(next, address),
      cents: next.olaf.cents,
      sompi: next.olaf.sompi,
    },
  };
}

/** Open a token, mint more of it, send it, or trade two names. An open name stays on this ledger. */
export function applyToken(state, input, now) {
  const address = assertTestnet(input.address);
  const option = String(input.option || "");
  if (option === "offer" || option === "take" || option === "pull") {
    return applyOffer(state, input, now, address, option);
  }
  if (option !== "new" && option !== "more" && option !== "send") {
    throw new Error("Pick open a new token, mint more, send, or trade.");
  }
  const name = normalizeTick(input.name);
  const extension = tokenExtension(name);
  const amount = wholeAmount(input.amount);
  const next = clone(state);
  if (!next.mints) next.mints = {};
  const existing = next.mints[extension];
  if (option === "new") {
    if (existing) throw new Error("That token is already open. Mint more of it.");
    const cap = wholeCap(input.cap);
    if (cap > 0n && cap < amount) {
      throw new Error("The cap is smaller than this amount. Type 0 for no cap, or raise the cap to at least " + amount.toString() + ".");
    }
    next.mints[extension] = { name, extension, supply: "0", cap: String(cap), opener: address };
  } else if (!existing || existing.name !== name) {
    throw new Error("That token is not open yet. Open it first.");
  }
  const book = next.mints[extension];
  if (option === "more") {
    const opener = String(book.opener || "");
    if (!opener || opener.toLowerCase() !== address.toLowerCase()) {
      throw new Error("Only the address that opened this token can mint more.");
    }
  }
  const account = ensure(next, address);
  if (!account.tokens) account.tokens = {};
  const held = bi(account.tokens[extension]);
  if (option === "send") {
    const to = assertTestnet(input.to);
    if (to.toLowerCase() === address.toLowerCase()) throw new Error("Send it to another address.");
    if (held < amount) throw new Error("Not enough " + name + ".");
    const dest = ensure(next, to);
    if (!dest.tokens) dest.tokens = {};
    const destHeld = bi(dest.tokens[extension]);
    standardTransfer(
      [{ amount, extension }],
      [{ amount, extension }]
    );
    holderMint(destHeld, destHeld + amount, extension, to);
    account.tokens[extension] = String(held - amount);
    dest.tokens[extension] = String(destHeld + amount);
    const receipt = pushReceipt(next, account, {
      at: now,
      kind: "mint",
      sku: name,
      rail: "poc",
      cents: 0n,
      note: "Sent " + amount.toString() + " " + name + " on this ledger. Not a covenant.",
    });
    rememberMint(next, book, receipt, { address, to, amount: amount.toString(), op: "send" });
    return {
      state: next,
      result: { ok: true, receipt, account: publicAccount(next, address), mints: publicMints(next) },
    };
  }
  const supply = bi(book.supply);
  const cap = bi(book.cap);
  if (cap > 0n && supply + amount > cap) throw new Error("That mint passes the cap.");
  holderMint(held, held + amount, extension, address);
  account.tokens[extension] = String(held + amount);
  book.supply = String(supply + amount);
  const opened = option === "new";
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "mint",
    sku: name,
    rail: "poc",
    cents: 0n,
    note: opened
      ? "Opened " + name + " on this ledger." + (cap === 0n ? " Cap 0 means no cap." : "") + " KCC-20 is Final. This open name is not the POCencept or KUSDT covenant."
      : "Minted " + amount.toString() + " more " + name + ". The amount increased.",
  });
  rememberMint(next, book, receipt, { address, to: "", amount: amount.toString(), op: opened ? "new" : "more" });
  return {
    state: next,
    result: { ok: true, receipt, account: publicAccount(next, address), mints: publicMints(next), token: book },
  };
}

export function applyPractice(state, input, now) {
  const address = assertTestnet(input.address);
  if (address.toLowerCase() === RESERVE.toLowerCase()) {
    throw new Error("The reserve does not take a practice purse.");
  }
  const next = clone(state);
  const account = ensure(next, address);
  if (account.practice) throw new Error("The practice purse was already taken for this address.");
  account.poc = String(bi(account.poc) + PRACTICE_CENTS);
  account.kusdt = String(bi(account.kusdt) + PRACTICE_CENTS);
  account.practice = true;
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "practice",
    rail: "poc",
    cents: PRACTICE_CENTS,
    note: "Practice purse. Not backed. Cannot be redeemed for tKAS.",
  });
  return { state: next, result: { ok: true, receipt, account: publicAccount(next, address) } };
}

export function applyRules(state, input, now) {
  const address = assertTestnet(input.address);
  const rules = normalizeRules(input.rules);
  const next = clone(state);
  const account = ensure(next, address);
  account.rules = rules;
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "rules",
    rail: "poc",
    cents: 0n,
    note: "Spending rules saved on this address.",
  });
  return { state: next, result: { ok: true, receipt, rules, account: publicAccount(next, address) } };
}

export function applyFreeze(state, input, now) {
  const address = assertTestnet(input.address);
  const next = clone(state);
  const account = ensure(next, address);
  account.kusdtFrozen = !!input.frozen;
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "freeze",
    rail: "kusdt",
    cents: 0n,
    note: account.kusdtFrozen
      ? "KUSDT frozen. This is the tether-style switch. POCencept has no such switch."
      : "KUSDT unfrozen.",
  });
  return { state: next, result: { ok: true, receipt, account: publicAccount(next, address) } };
}

export function applySpend(state, input, now) {
  const address = assertTestnet(input.address);
  const shop = shopById(input.shop);
  if (!shop) throw new Error("That shop is not on the square.");
  if (shop.id === "paper") throw new Error("Paper is bought on the paper desk.");
  const item = itemBySku(shop.id, input.sku);
  if (!item) throw new Error("That item is not on this counter.");
  input = { ...input, rail: classroomRail(input.rail) };
  if (input.rail !== "olaf" && !RAILS.includes(input.rail)) throw new Error("Pick tKAS or K Dollar.");
  const cents = BigInt(item.cents);
  const today = dayKey(now);
  if (input.rail === "kas" && input.payment && state.txids && state.txids[input.payment.txid]) {
    const need = sompiForCents(cents, input.usdPerKas);
    if (bi(input.payment.paid) < need) throw new Error("The payment is smaller than the quote.");
    const txid = input.payment.txid;
    const seen = state.txids[txid];
    if (!sameKasSpend(state, seen, address, shop, item, txid)) {
      throw new Error("That transaction was already used.");
    }
    const found = spendReceipt(state, txid, shop.id, item.sku);
    const receipt = found || {
      id: seen.receiptId,
      at: now,
      address,
      kind: "spend",
      shop: shop.id,
      sku: item.sku,
      rail: "kas",
      cents: String(cents),
      sompi: "0",
      txid,
      seq: seen.receiptId || "",
      kusdtSeq: "",
      note: shop.name + " · " + item.name,
    };
    return {
      state,
      result: { ok: true, receipt, account: publicAccount(state, address), item: item.name, shop: shop.name },
    };
  }
  const peek = ensure(clone(state), address);
  const gate = checkRules(peek, { shop: shop.id, rail: input.rail, cents, confirmed: !!input.confirmed }, today);
  if (gate.needsConfirm) {
    return {
      state,
      result: {
        ok: false,
        needsConfirm: true,
        cents: item.cents,
        error: "This is over your confirm line. Confirm it to pay.",
      },
    };
  }
  const next = clone(state);
  const account = ensure(next, address);
  if (input.rail === "kusdt" && account.kusdtFrozen) {
    throw new Error("KUSDT is frozen on this address. POCencept and tKAS are not.");
  }
  let sompi = 0n;
  let txid = "";
  if (input.rail === "olaf") {
    ensureOlaf(next, now);
    burnNotes(next.olaf, input.inputs, input.change, cents);
  } else if (input.rail === "kas") {
    const need = sompiForCents(cents, input.usdPerKas);
    if (!input.payment || bi(input.payment.paid) < need) {
      throw new Error("The payment is smaller than the quote.");
    }
    sompi = bi(input.payment.paid);
    txid = input.payment.txid;
    if (next.txids[txid]) throw new Error("That transaction was already used.");
  } else {
    const prepaid = bi(input.prepaidCents || 0);
    if (prepaid < 0n || prepaid > cents) throw new Error("The covenant part does not match this price.");
    const due = cents - prepaid;
    if (due > 0n) takeToken(account, input.rail, due);
    sompi = bi(input.chainSompi || 0);
    txid = input.chainTxid || "";
  }
  bumpSpent(account, today, cents);
  if (item.sku === "keys") account.roadster = true;
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "spend",
    shop: shop.id,
    sku: item.sku,
    rail: input.rail,
    cents,
    sompi,
    txid,
    note: shop.name + " · " + item.name + (input.rail === "olaf"
      ? " · OLAF note burned. The change stays shielded. Not a zero-knowledge proof. Not a covenant."
      : ""),
  });
  if (input.rail === "kas") {
    next.txids[txid] = { address, kind: "spend", shop: shop.id, sku: item.sku, rail: "kas", receiptId: receipt.id };
  }
  return {
    state: next,
    result: { ok: true, receipt, account: publicAccount(next, address), item: item.name, shop: shop.name },
  };
}

function creditToken(account, rail, cents) {
  const [field] = fields(rail);
  account[field] = String(bi(account[field]) + cents);
}

export function applyPaperBuy(state, input, now) {
  const address = assertTestnet(input.address);
  const row = paperById(input.paper);
  if (!row) throw new Error("That paper is not on this floor.");
  const shares = BigInt(input.shares);
  if (shares <= 0n) throw new Error("Type a share count above zero.");
  input = { ...input, rail: classroomRail(input.rail) };
  if (input.rail !== "kas" && !RAILS.includes(input.rail)) throw new Error("Pick tKAS or K Dollar.");
  if (input.rail === "olaf") throw new Error("Paper does not take OLAF.");
  const peek = ensure(clone(state), address);
  const quote = quoteCents(state, row.id);
  const cents = quote * shares;
  const today = dayKey(now);
  const gate = checkRules(peek, { shop: "paper", rail: input.rail, cents, confirmed: !!input.confirmed }, today);
  if (gate.needsConfirm) {
    return {
      state,
      result: {
        ok: false,
        needsConfirm: true,
        cents: String(cents),
        error: "This is over your confirm line. Confirm it to pay.",
      },
    };
  }
  const next = clone(state);
  const account = ensure(next, address);
  if (input.rail === "kusdt" && account.kusdtFrozen) {
    throw new Error("KUSDT is frozen on this address. POCencept and tKAS are not.");
  }
  let sompi = 0n;
  let txid = "";
  if (input.rail === "kas") {
    const need = sompiForCents(cents, input.usdPerKas);
    if (!input.payment || bi(input.payment.paid) < need) {
      throw new Error("The payment is smaller than the quote.");
    }
    sompi = bi(input.payment.paid);
    txid = input.payment.txid;
    if (next.txids[txid]) throw new Error("That transaction was already used.");
  } else {
    const prepaid = bi(input.prepaidCents || 0);
    if (prepaid < 0n || prepaid > cents) throw new Error("The covenant part does not match this price.");
    const due = cents - prepaid;
    if (due > 0n) takeToken(account, input.rail, due);
    sompi = bi(input.chainSompi || 0);
    txid = input.chainTxid || "";
  }
  bumpSpent(account, today, cents);
  creditShares(next, address, row.id, shares);
  const escrowId = recordFill(next, {
    address,
    paper: row.id,
    shares: String(shares),
    cents: String(cents),
    rail: input.rail,
  });
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "paper-buy",
    shop: "paper",
    sku: row.id,
    rail: input.rail,
    cents,
    sompi,
    txid,
    note: "Quill's Paper · " + row.ticker + " × " + String(shares) + " · escrow filled. Testnet paper. Not a security.",
  });
  if (input.rail === "kas") {
    next.txids[txid] = { address, kind: "paper-buy", shop: "paper", sku: row.id, rail: "kas", receiptId: receipt.id };
  }
  return {
    state: next,
    result: {
      ok: true,
      peg: false,
      filled: true,
      escrow: escrowId,
      paper: row.id,
      ticker: row.ticker,
      shares: String(shares),
      cents: String(cents),
      quote: String(quote),
      receipt,
      account: publicAccount(next, address),
      book: publicPaper(next),
    },
  };
}

export function applyPaperSell(state, input, now) {
  const address = assertTestnet(input.address);
  const row = paperById(input.paper);
  if (!row) throw new Error("That paper is not on this floor.");
  const shares = BigInt(input.shares);
  if (shares <= 0n) throw new Error("Type a share count above zero.");
  input = { ...input, rail: classroomRail(input.rail) };
  if (input.rail !== "poc" && input.rail !== "kusdt") {
    throw new Error("Sell paper back to K Dollar. tKAS stays a buy rail on this desk.");
  }
  const next = clone(state);
  const account = ensure(next, address);
  if (input.rail === "kusdt" && account.kusdtFrozen) {
    throw new Error("KUSDT is frozen on this address. POCencept still pays.");
  }
  const quote = quoteCents(next, row.id);
  const cents = quote * shares;
  redeemShares(next, address, row.id, shares);
  creditToken(account, input.rail, cents);
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "paper-sell",
    shop: "paper",
    sku: row.id,
    rail: input.rail,
    cents,
    note: "Quill's Paper · sold " + row.ticker + " × " + String(shares) + " · redeem burned the share.",
  });
  return {
    state: next,
    result: {
      ok: true,
      paper: row.id,
      ticker: row.ticker,
      shares: String(shares),
      cents: String(cents),
      quote: String(quote),
      receipt,
      account: publicAccount(next, address),
      book: publicPaper(next),
    },
  };
}

export async function applyPaperTransfer(state, input, now) {
  const address = assertTestnet(input.address);
  const to = assertTestnet(input.to);
  if (address.toLowerCase() === to.toLowerCase()) throw new Error("Send the paper to another address.");
  const row = paperById(input.paper);
  if (!row) throw new Error("That paper is not on this floor.");
  const shares = BigInt(input.shares);
  if (shares <= 0n) throw new Error("Type a share count above zero.");
  if (!input.ownerSig || !input.ownerPk) {
    throw new Error("The paper owner did not sign this transfer.");
  }
  const ownerId = await paperOwnerIdHex(address);
  const checked = await verifyPaperTransfer({
    escrow: String(input.escrow || ""),
    paper: row.id,
    shares: String(shares),
    live: "2",
    address,
    to,
    ownerSig: input.ownerSig,
    ownerPk: input.ownerPk,
    expectedId: ownerId,
  });
  const next = clone(state);
  ensure(next, address);
  ensure(next, to);
  debitShares(next, address, row.id, shares);
  creditShares(next, to, row.id, shares);
  moveFilledEscrows(next, address, to, row.id, shares);
  const nextOwnerId = await paperOwnerIdHex(to);
  for (const escrow of Object.values(next.paper.escrows || {})) {
    if (Number(escrow.live) !== 2) continue;
    if (String(escrow.address).toLowerCase() !== String(to).toLowerCase()) continue;
    if (String(escrow.paper) !== row.id) continue;
    escrow.ownerId = nextOwnerId;
  }
  pruneOrphanShares(next);
  const fromAccount = ensure(next, address);
  const receipt = pushReceipt(next, fromAccount, {
    at: now,
    kind: "paper-transfer",
    shop: "paper",
    sku: row.id,
    rail: "paper",
    cents: 0n,
    note: "Quill's Paper · transferred " + row.ticker + " × " + String(shares) + " · Argent Paper.transfer.",
  });
  return {
    state: next,
    result: {
      ok: true,
      paper: row.id,
      ticker: row.ticker,
      shares: String(shares),
      from: address,
      to,
      owner: true,
      transfer: "checkSig",
      ownerId: checked.ownerId,
      nextOwnerId,
      receipt,
      account: publicAccount(next, address),
      toAccount: publicAccount(next, to),
      book: publicPaper(next),
    },
  };
}

export async function applyPaperOpen(state, input, now) {
  const address = assertTestnet(input.address);
  const row = paperById(input.paper);
  if (!row) throw new Error("That paper is not on this floor.");
  const shares = BigInt(input.shares);
  if (shares <= 0n) throw new Error("Type a share count above zero.");
  input = { ...input, rail: classroomRail(input.rail) };
  if (input.rail !== "kas" && !RAILS.includes(input.rail)) throw new Error("Pick tKAS or K Dollar.");
  if (input.rail === "olaf") throw new Error("Paper does not take OLAF.");
  if (!input.oracleSig || !input.oraclePk) {
    throw new Error("The floor oracle did not sign this open.");
  }
  const peek = ensure(clone(state), address);
  const quote = quoteCents(state, row.id);
  const cents = quote * shares;
  const seq = (state.paper && state.paper.seq) || "0";
  const checked = await verifyFloorOpen({
    paper: row.id,
    shares: String(shares),
    cents: String(quote),
    seq,
    address,
    oracleSig: input.oracleSig,
    oraclePk: input.oraclePk,
  });
  const today = dayKey(now);
  const gate = checkRules(peek, { shop: "paper", rail: input.rail, cents, confirmed: !!input.confirmed }, today);
  if (gate.needsConfirm) {
    return {
      state,
      result: {
        ok: false,
        needsConfirm: true,
        cents: String(cents),
        error: "This is over your confirm line. Confirm it to pay.",
      },
    };
  }
  const next = clone(state);
  const account = ensure(next, address);
  if (input.rail === "kusdt" && account.kusdtFrozen) {
    throw new Error("KUSDT is frozen on this address. POCencept and tKAS are not.");
  }
  let sompi = 0n;
  let txid = "";
  let prepaid = 0n;
  if (input.rail === "kas") {
    const need = sompiForCents(cents, input.usdPerKas);
    if (!input.payment || bi(input.payment.paid) < need) {
      throw new Error("The payment is smaller than the quote.");
    }
    sompi = bi(input.payment.paid);
    txid = input.payment.txid;
    if (next.txids[txid]) throw new Error("That transaction was already used.");
  } else {
    prepaid = bi(input.prepaidCents || 0);
    if (prepaid < 0n || prepaid > cents) throw new Error("The covenant part does not match this price.");
    const due = cents - prepaid;
    if (due > 0n) takeToken(account, input.rail, due);
    sompi = bi(input.chainSompi || 0);
    txid = input.chainTxid || "";
  }
  bumpSpent(account, today, cents);
  const ownerId = await paperOwnerIdHex(address);
  const escrowId = recordOpen(next, {
    address,
    paper: row.id,
    shares: String(shares),
    cents: String(cents),
    rail: input.rail,
    ownerId,
  });
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "paper-open",
    shop: "paper",
    sku: row.id,
    rail: input.rail,
    cents,
    sompi,
    txid,
    note: "Quill's Paper · " + row.ticker + " × " + String(shares) + " · Argent Floor.open escrow. Testnet paper. Not a security.",
  });
  if (input.rail === "kas") {
    next.txids[txid] = { address, kind: "paper-open", shop: "paper", sku: row.id, rail: "kas", receiptId: receipt.id };
  }
  return {
    state: next,
    result: {
      ok: true,
      peg: prepaid > 0n,
      filled: false,
      live: 1,
      escrow: escrowId,
      paper: row.id,
      ticker: row.ticker,
      shares: String(shares),
      cents: String(cents),
      quote: String(quote),
      oracle: true,
      open: "checkSig",
      oracleId: checked.oracleId,
      receipt,
      account: publicAccount(next, address),
      book: publicPaper(next),
    },
  };
}

export async function applyPaperFill(state, input, now) {
  const address = assertTestnet(input.address);
  if (!input.ownerSig || !input.ownerPk) {
    throw new Error("The paper owner did not sign this fill.");
  }
  const peek = escrowById(state, input.escrow);
  if (!peek) throw new Error("That escrow is not on this floor.");
  const ownerId = peek.ownerId || (await paperOwnerIdHex(address));
  const checked = await verifyPaperFill({
    escrow: String(peek.id),
    paper: peek.paper,
    shares: String(peek.shares),
    live: String(peek.live),
    address,
    ownerSig: input.ownerSig,
    ownerPk: input.ownerPk,
    expectedId: ownerId,
  });
  const next = clone(state);
  ensure(next, address);
  const row = fillOpen(next, input.escrow, address);
  if (!row.ownerId) row.ownerId = checked.ownerId;
  const paper = paperById(row.paper);
  const account = ensure(next, address);
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "paper-fill",
    shop: "paper",
    sku: row.paper,
    rail: row.rail,
    cents: bi(row.cents),
    note: "Quill's Paper · " + (paper ? paper.ticker : row.paper) + " × " + row.shares + " · Argent Paper.fill. Testnet paper. Not a security.",
  });
  return {
    state: next,
    result: {
      ok: true,
      filled: true,
      live: 2,
      escrow: String(row.id),
      paper: row.paper,
      ticker: paper ? paper.ticker : row.paper,
      shares: row.shares,
      cents: row.cents,
      owner: true,
      fill: "checkSig",
      ownerId: checked.ownerId,
      receipt,
      account: publicAccount(next, address),
      book: publicPaper(next),
    },
  };
}

export async function applyPaperCancel(state, input, now) {
  const address = assertTestnet(input.address);
  if (!input.ownerSig || !input.ownerPk) {
    throw new Error("The paper owner did not sign this cancel.");
  }
  const peek = escrowById(state, input.escrow);
  if (!peek) throw new Error("That escrow is not on this floor.");
  const ownerId = peek.ownerId || (await paperOwnerIdHex(address));
  const checked = await verifyPaperCancel({
    escrow: String(peek.id),
    paper: peek.paper,
    shares: String(peek.shares),
    live: String(peek.live),
    address,
    ownerSig: input.ownerSig,
    ownerPk: input.ownerPk,
    expectedId: ownerId,
  });
  const next = clone(state);
  const account = ensure(next, address);
  const row = cancelOpen(next, input.escrow, address);
  const paper = paperById(row.paper);
  if (row.rail === "poc" || row.rail === "kusdt") {
    creditToken(account, row.rail, bi(row.cents));
  }
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "paper-cancel",
    shop: "paper",
    sku: row.paper,
    rail: row.rail,
    cents: bi(row.cents),
    note: "Quill's Paper · " + (paper ? paper.ticker : row.paper) + " × " + row.shares + " · Argent Paper.cancel. Testnet paper. Not a security.",
  });
  return {
    state: next,
    result: {
      ok: true,
      filled: false,
      live: 0,
      escrow: String(row.id),
      paper: row.paper,
      ticker: paper ? paper.ticker : row.paper,
      shares: row.shares,
      cents: row.cents,
      owner: true,
      cancel: "checkSig",
      ownerId: checked.ownerId,
      receipt,
      account: publicAccount(next, address),
      book: publicPaper(next),
    },
  };
}

export async function applyPaperRedeem(state, input, now) {
  const address = assertTestnet(input.address);
  if (!input.ownerSig || !input.ownerPk) {
    throw new Error("The paper owner did not sign this redeem.");
  }
  let peek = null;
  let paperId = String(input.paper || "").toLowerCase();
  let shares = String(input.shares || "0");
  let live = "2";
  let escrow = String(input.escrow || "");
  if (input.escrow) {
    peek = escrowById(state, input.escrow);
    if (!peek) throw new Error("That paper is not on this floor.");
    paperId = peek.paper;
    shares = String(peek.shares);
    live = String(peek.live);
    escrow = String(peek.id);
  } else {
    const paper = paperById(input.paper);
    if (!paper) throw new Error("That paper is not on this floor.");
    if (BigInt(input.shares) <= 0n) throw new Error("Type a share count above zero.");
    paperId = paper.id;
    shares = String(input.shares);
  }
  const ownerId = (peek && peek.ownerId) || (await paperOwnerIdHex(address));
  const checked = await verifyPaperRedeem({
    escrow,
    paper: paperId,
    shares,
    live,
    address,
    ownerSig: input.ownerSig,
    ownerPk: input.ownerPk,
    expectedId: ownerId,
  });
  const next = clone(state);
  const account = ensure(next, address);
  let row;
  if (input.escrow) {
    row = redeemFilled(next, input.escrow, address);
    pruneOrphanShares(next);
  } else {
    const paper = paperById(input.paper);
    redeemShares(next, address, paper.id, BigInt(input.shares));
    row = {
      id: "",
      paper: paper.id,
      shares: String(input.shares),
      cents: String(quoteCents(state, paper.id) * BigInt(input.shares)),
      rail: "paper",
    };
  }
  const paper = paperById(row.paper);
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "paper-redeem",
    shop: "paper",
    sku: row.paper,
    rail: row.rail || "paper",
    cents: bi(row.cents),
    note: "Quill's Paper · " + (paper ? paper.ticker : row.paper) + " × " + row.shares + " · Argent Paper.redeem burned the share. Testnet paper. Not a security.",
  });
  return {
    state: next,
    result: {
      ok: true,
      redeemed: true,
      filled: false,
      live: 0,
      escrow: row.id ? String(row.id) : undefined,
      paper: row.paper,
      ticker: paper ? paper.ticker : row.paper,
      shares: row.shares,
      cents: row.cents,
      owner: true,
      redeem: "checkSig",
      ownerId: checked.ownerId,
      receipt,
      account: publicAccount(next, address),
      book: publicPaper(next),
    },
  };
}

export async function applyPaperQuote(state, input) {
  const row = paperById(input.paper);
  if (!row) throw new Error("That paper is not on this floor.");
  if (!input.oracleSig || !input.oraclePk) {
    throw new Error("The floor oracle did not sign this quote.");
  }
  const nowCents = quoteCents(state, row.id);
  const seq = (state.paper && state.paper.quotes && state.paper.quotes[row.id] && state.paper.quotes[row.id].seq) || "0";
  const checked = await verifyFloorQuote({
    paper: row.id,
    cents: input.cents,
    nowCents,
    seq,
    oracleSig: input.oracleSig,
    oraclePk: input.oraclePk,
  });
  const out = stepQuote(state, input);
  return {
    state: out.state,
    result: {
      ok: true,
      paper: row.id,
      ticker: row.ticker,
      cents: out.result.cents,
      seq: out.result.seq,
      oracle: true,
      quote: "checkSig",
      oracleId: checked.oracleId,
      book: publicPaper(out.state),
    },
  };
}

export { publicPaper, stepQuote };

const STREAM_SHOP = "sistream";

export function streamOwns(state, address, id) {
  const clean = assertTestnet(address);
  const account = state.accounts && state.accounts[clean.toLowerCase()];
  const list = account && Array.isArray(account.stream) ? account.stream : [];
  return list.includes(String(id || ""));
}

export function applyStreamBuy(state, input, now) {
  const address = assertTestnet(input.address);
  const id = String(input.id || "").trim();
  const title = String(input.title || "SI stream").replace(/\s+/g, " ").trim().slice(0, 80) || "SI stream";
  if (!/^[\w-]{1,40}$/.test(id)) throw new Error("That title is not on SI stream.");
  const cents = BigInt(input.cents);
  if (cents <= 0n || cents > 100000n) throw new Error("That price is not on SI stream.");
  input = { ...input, rail: classroomRail(input.rail) };
  if (input.rail !== "olaf" && !RAILS.includes(input.rail)) throw new Error("Pick tKAS or K Dollar.");
  const shop = { id: STREAM_SHOP };
  const item = { sku: id, name: title, cents: Number(cents) };
  const today = dayKey(now);
  if (streamOwns(state, address, id)) {
    return {
      state,
      result: { ok: true, already: true, account: publicAccount(state, address), item: title, shop: "SI stream" },
    };
  }
  if (input.rail === "kas" && input.payment && state.txids && state.txids[input.payment.txid]) {
    const need = sompiForCents(cents, input.usdPerKas);
    if (bi(input.payment.paid) < need) throw new Error("The payment is smaller than the quote.");
    const txid = input.payment.txid;
    const seen = state.txids[txid];
    if (!sameKasSpend(state, seen, address, shop, item, txid)) {
      throw new Error("That transaction was already used.");
    }
    const found = spendReceipt(state, txid, shop.id, item.sku);
    const receipt = found || {
      id: seen.receiptId,
      at: now,
      address,
      kind: "spend",
      shop: shop.id,
      sku: item.sku,
      rail: "kas",
      cents: String(cents),
      sompi: "0",
      txid,
      seq: seen.receiptId || "",
      kusdtSeq: "",
      note: "SI stream · " + title,
    };
    return {
      state,
      result: { ok: true, receipt, account: publicAccount(state, address), item: title, shop: "SI stream" },
    };
  }
  const peek = ensure(clone(state), address);
  const gate = checkRules(peek, { shop: shop.id, rail: input.rail, cents, confirmed: !!input.confirmed }, today);
  if (gate.needsConfirm) {
    return {
      state,
      result: {
        ok: false,
        needsConfirm: true,
        cents: Number(cents),
        error: "This is over your confirm line. Confirm it to pay.",
      },
    };
  }
  const next = clone(state);
  const account = ensure(next, address);
  if (input.rail === "kusdt" && account.kusdtFrozen) {
    throw new Error("KUSDT is frozen on this address. POCencept and tKAS are not.");
  }
  let sompi = 0n;
  let txid = "";
  if (input.rail === "olaf") {
    ensureOlaf(next, now);
    burnNotes(next.olaf, input.inputs, input.change, cents);
  } else if (input.rail === "kas") {
    const need = sompiForCents(cents, input.usdPerKas);
    if (!input.payment || bi(input.payment.paid) < need) {
      throw new Error("The payment is smaller than the quote.");
    }
    sompi = bi(input.payment.paid);
    txid = input.payment.txid;
    if (next.txids[txid]) throw new Error("That transaction was already used.");
  } else {
    const prepaid = bi(input.prepaidCents || 0);
    if (prepaid < 0n || prepaid > cents) throw new Error("The covenant part does not match this price.");
    const due = cents - prepaid;
    if (due > 0n) takeToken(account, input.rail, due);
    sompi = bi(input.chainSompi || 0);
    txid = input.chainTxid || "";
  }
  bumpSpent(account, today, cents);
  const owned = Array.isArray(account.stream) ? account.stream.slice() : [];
  owned.push(id);
  account.stream = owned;
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "spend",
    shop: shop.id,
    sku: item.sku,
    rail: input.rail,
    cents,
    sompi,
    txid,
    note: "SI stream · " + title + (input.rail === "olaf"
      ? " · OLAF note burned. The change stays shielded. Not a zero-knowledge proof. Not a covenant."
      : ""),
  });
  if (input.rail === "kas") {
    next.txids[txid] = { address, kind: "spend", shop: shop.id, sku: item.sku, rail: "kas", receiptId: receipt.id };
  }
  return {
    state: next,
    result: { ok: true, receipt, account: publicAccount(next, address), item: title, shop: "SI stream" },
  };
}

export function applyConvert(state, input, now) {
  const address = assertTestnet(input.address);
  input = { ...input, rail: classroomRail(input.rail) };
  if (input.rail !== "poc" && input.rail !== "kusdt") {
    throw new Error("Convert locks tKAS into K Dollar.");
  }
  if (!input.payment) throw new Error("Locking tKAS needs an accepted Testnet-10 transaction.");
  const cents = centsForSompi(input.payment.paid, input.usdPerKas);
  if (cents <= 0n) throw new Error("That payment is too small at the live price to mint 0.01.");
  const txid = input.payment.txid;
  const seen = state.txids && state.txids[txid];
  if (seen) {
    if (!sameConvert(state, seen, address, input.rail, txid)) {
      throw new Error("That transaction was already used.");
    }
    const found = convertReceipt(state, txid, input.rail);
    const receipt = found || {
      id: seen.receiptId,
      at: now,
      address,
      kind: "convert",
      shop: "",
      sku: "",
      rail: input.rail,
      cents: String(cents),
      sompi: String(bi(input.payment.paid)),
      txid,
      seq: seen.receiptId || "",
      kusdtSeq: "",
      note: "Locked tKAS. The tag is the keypad amount at that quote. Redeem returns this lock. Not a dollar.",
    };
    return {
      state,
      result: { ok: true, receipt, account: publicAccount(state, address), cents: String(found ? found.cents : cents) },
    };
  }
  const today = dayKey(now);
  const peek = ensure(clone(state), address);
  checkRules(peek, { shop: "", rail: input.rail, cents: 0n, confirmed: true }, today);
  const next = clone(state);
  const account = ensure(next, address);
  if (input.rail === "kusdt" && account.kusdtFrozen) {
    throw new Error("KUSDT is frozen. Unfreeze it before minting more.");
  }
  const field = input.rail === "poc" ? "poc" : "kusdt";
  const backedField = input.rail === "poc" ? "pocBacked" : "kusdtBacked";
  const before = bi(account[field]);
  requireIncrease(before, before + cents, extensionFor(input.rail, false));
  account[field] = String(before + cents);
  account[backedField] = String(bi(account[backedField]) + cents);
  const box = liabilityField(input.rail);
  account[box] = String(bi(account[box]) + bi(input.payment.paid));
  syncLiability(account);
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "convert",
    rail: input.rail,
    cents,
    sompi: input.payment.paid,
    txid,
    note: "Locked tKAS. The tag is the keypad amount at that quote. Redeem returns this lock. Not a dollar.",
  });
  next.txids[txid] = { address, kind: "convert", rail: input.rail, receiptId: receipt.id };
  return { state: next, result: { ok: true, receipt, account: publicAccount(next, address), cents: String(cents) } };
}

export function applyRedeem(state, input, now) {
  const address = assertTestnet(input.address);
  if (address.toLowerCase() === RESERVE.toLowerCase()) {
    throw new Error("The reserve cannot redeem to itself.");
  }
  if (input.rail !== "poc" && input.rail !== "kusdt") throw new Error("Redeem POCencept or KUSDT.");
  const cents = BigInt(input.cents);
  if (cents <= 0n) throw new Error("Type an amount above zero.");
  const next = clone(state);
  const account = ensure(next, address);
  const [haveField, backedField] = fields(input.rail);
  const backed = bi(account[backedField]);
  if (backed < cents) throw new Error("Practice coins spend in the shops. Only locked tKAS can be redeemed.");
  if (bi(account[haveField]) < cents) throw new Error("Not enough " + railName(input.rail) + ".");
  const box = liabilityField(input.rail);
  const sompi = lockShare(account[box], backed, cents);
  if (sompi <= 0n) throw new Error("Practice coins spend in the shops. Only locked tKAS can be redeemed.");
  if (sompi < MIN_REDEEM_SOMPI) throw new Error("That redeem is too small to broadcast on Testnet-10.");
  if (sompi > MAX_REDEEM_SOMPI) throw new Error("One redeem is capped at 10000 tKAS so the broadcast stays a normal transaction. Split it.");
  const redeemed = bi(next.redeemedSompi);
  if (redeemed + sompi > GLOBAL_REDEEM_CAP) {
    throw new Error("The village redeem pool for this process is full. The rest of the lock stays put.");
  }
  takeBacked(account, input.rail, cents);
  account[box] = String(bi(account[box]) - sompi);
  syncLiability(account);
  next.redeemedSompi = String(redeemed + sompi);
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "redeem",
    rail: input.rail,
    cents,
    sompi,
    note: "Redeemed the locked tKAS. The miner fee is extra KAS and is not taken from the lock.",
  });
  return {
    state: next,
    result: { ok: true, receipt, account: publicAccount(next, address) },
    sompi,
    to: address,
    receiptId: receipt.id,
  };
}

/** POCencept and KUSDT trade 1:1. Locked stays locked. The purse stays a purse. No tKAS moves. */
export function applyExchange(state, input, now) {
  const address = assertTestnet(input.address);
  const from = input.from;
  const to = input.to;
  if ((from !== "poc" && from !== "kusdt") || (to !== "poc" && to !== "kusdt") || from === to) {
    throw new Error("Swap POCencept and KUSDT with each other.");
  }
  const cents = BigInt(input.cents);
  if (cents <= 0n) throw new Error("Type an amount above zero.");
  const next = clone(state);
  const account = ensure(next, address);
  if ((from === "kusdt" || to === "kusdt") && account.kusdtFrozen) {
    throw new Error("KUSDT is frozen. A frozen tether-style balance does not move.");
  }
  const [fromField, fromBacked] = fields(from);
  const [toField, toBacked] = fields(to);
  if (extensionFor(from, false) === extensionFor(to, false)) {
    throw new Error("POCencept and KUSDT stay different tokens.");
  }
  const have = bi(account[fromField]);
  if (have < cents) throw new Error("Not enough " + railName(from) + ".");
  const backed = bi(account[fromBacked]);
  const practice = have - backed;
  const fromPractice = practice >= cents ? cents : practice;
  const fromLocked = cents - fromPractice;
  const toHave = bi(account[toField]);
  requireIncrease(toHave, toHave + cents, extensionFor(to, false));
  if (fromLocked > 0n) {
    const fromBox = liabilityField(from);
    const toBox = liabilityField(to);
    const moved = lockShare(account[fromBox], backed, fromLocked);
    account[fromBox] = String(bi(account[fromBox]) - moved);
    account[toBox] = String(bi(account[toBox]) + moved);
    syncLiability(account);
  }
  account[fromField] = String(have - cents);
  account[fromBacked] = String(backed - fromLocked);
  account[toField] = String(toHave + cents);
  account[toBacked] = String(bi(account[toBacked]) + fromLocked);
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "exchange",
    rail: to,
    cents,
    note: "Swapped ledger tags. Locked stayed locked. The purse stayed a purse. No tKAS moved.",
  });
  return { state: next, result: { ok: true, receipt, account: publicAccount(next, address) } };
}

function ensureDex(state) {
  const dex = readDex(state);
  state.dex = {
    sompi: dex.sompi,
    cents: dex.cents,
    shares: dex.shares,
    holders: { ...dex.holders },
    core: dex.core || emptyCore(),
  };
  return state.dex;
}

function bumpPair(dex, id, field) {
  const pair = dex.core && dex.core.pairs && dex.core.pairs[id];
  if (!pair) return;
  pair[field] = String(BigInt(pair[field] || 0) + 1n);
}

function pairReserve(pair, side) {
  const s = sideOf(side);
  if (s === pair.quote) return BigInt(pair.quoteAmt || 0);
  if (s === pair.base) return BigInt(pair.baseAmt || 0);
  throw new Error("That asset is not in this pair.");
}

function setPairReserve(pair, side, amount) {
  const s = sideOf(side);
  if (s === pair.quote) pair.quoteAmt = String(amount);
  else if (s === pair.base) pair.baseAmt = String(amount);
  else throw new Error("That asset is not in this pair.");
}

function takeSide(account, side, amount, prepaid) {
  if (amount <= 0n) return;
  if (side === "kas") takePoolKas(account, amount);
  else if (side === "fiat") {
    const have = bi(account.fiat);
    if (have < amount) throw new Error("Not enough classroom euro.");
    account.fiat = String(have - amount);
  } else {
    const due = amount - bi(prepaid);
    if (due > 0n) takeToken(account, "poc", due);
  }
}

function creditSide(account, side, amount) {
  if (amount <= 0n) return;
  if (side === "kas") addPoolKas(account, amount);
  else if (side === "fiat") account.fiat = String(bi(account.fiat) + amount);
  else creditToken(account, "poc", amount);
}

function setHolder(dex, address, shares) {
  const key = address.toLowerCase();
  if (shares <= 0n) delete dex.holders[key];
  else dex.holders[key] = String(shares);
}

function takePoolKas(account, sompi) {
  const have = bi(account.poolKas);
  if (have < sompi) throw new Error("Not enough stored tKAS in this pool.");
  account.poolKas = String(have - sompi);
}

function addPoolKas(account, sompi) {
  account.poolKas = String(bi(account.poolKas) + sompi);
}

export function applyDexPut(state, input, now) {
  const address = assertTestnet(input.address);
  const paid = input.payment ? bi(input.payment.paid) : 0n;
  const stored = bi(input.storedSompi);
  const dSompi = paid + stored;
  const dCents = bi(input.cents);
  if (dSompi <= 0n && dCents <= 0n) throw new Error("Put tKAS, K Dollar, or both.");
  const next = clone(state);
  const account = ensure(next, address);
  if (stored > 0n) takePoolKas(account, stored);
  if (dCents > 0n) {
    const prepaid = bi(input.prepaidCents);
    if (prepaid > dCents) throw new Error("The prepaid K Dollar is larger than this put.");
    const due = dCents - prepaid;
    if (due > 0n) takeToken(account, "poc", due);
  }
  const dex = ensureDex(next);
  const minted = mintedShares(dex, dSompi, dCents);
  if (paid > 0n) {
    const txid = input.payment && input.payment.txid;
    if (!txid) throw new Error("Putting tKAS needs an accepted Testnet-10 transaction.");
    const seen = next.txids && next.txids[txid];
    if (seen) throw new Error("That transaction was already used.");
    next.txids[txid] = { address, kind: "dex-put", receiptId: "" };
  }
  dex.sompi = String(bi(dex.sompi) + dSompi);
  dex.cents = String(bi(dex.cents) + dCents);
  dex.shares = String(bi(dex.shares) + minted);
  const mine = bi(dex.holders[address.toLowerCase()]) + minted;
  setHolder(dex, address, mine);
  account.poolShares = String(mine);
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "dex-put",
    rail: dCents > 0n ? "poc" : "kas",
    cents: dCents,
    sompi: dSompi,
    txid: (input.payment && input.payment.txid) || "",
    note: "Put into the classroom pool. Shares " + minted.toString() + ". Not Kaspa Dollar.",
  });
  if (paid > 0n) next.txids[input.payment.txid].receiptId = receipt.id;
  return {
    state: next,
    result: {
      ok: true,
      receipt,
      account: publicAccount(next, address),
      dex: publicDex(next, address),
      minted: String(minted),
    },
  };
}

export function applyDexBuy(state, input, now) {
  const address = assertTestnet(input.address);
  const from = classroomRail(input.from);
  const to = classroomRail(input.to);
  const next = clone(state);
  const account = ensure(next, address);
  const dex = ensureDex(next);
  const x = bi(dex.sompi);
  const y = bi(dex.cents);
  let paid = 0n;
  let stored = 0n;
  let centsIn = 0n;
  let out = 0n;
  let rail = "poc";
  if (from === "kas" && to === "poc") {
    paid = input.payment ? bi(input.payment.paid) : 0n;
    stored = bi(input.storedSompi);
    const dx = paid + stored;
    out = quoteBuy(x, y, dx);
    if (stored > 0n) takePoolKas(account, stored);
    if (paid > 0n) {
      const txid = input.payment && input.payment.txid;
      if (!txid) throw new Error("Buying K Dollar needs an accepted Testnet-10 transaction.");
      const seen = next.txids && next.txids[txid];
      if (seen) throw new Error("That transaction was already used.");
      next.txids[txid] = { address, kind: "dex-buy", receiptId: "" };
    }
    creditToken(account, "poc", out);
    dex.sompi = String(x + dx);
    dex.cents = String(y - out);
    bumpPair(dex, AMM_PAIR, "swaps");
    rail = "poc";
    const receipt = pushReceipt(next, account, {
      at: now,
      kind: "dex-buy",
      rail,
      cents: out,
      sompi: dx,
      txid: (input.payment && input.payment.txid) || "",
      note: "Bought classroom K Dollar from the pool. Not a SquarePeg lock. Not Kaspa Dollar.",
    });
    if (paid > 0n) next.txids[input.payment.txid].receiptId = receipt.id;
    return {
      state: next,
      result: { ok: true, receipt, account: publicAccount(next, address), dex: publicDex(next, address), out: String(out) },
    };
  }
  if (from === "poc" && to === "kas") {
    centsIn = bi(input.cents);
    out = quoteBuy(y, x, centsIn);
    const prepaid = bi(input.prepaidCents);
    if (prepaid > centsIn) throw new Error("The prepaid K Dollar is larger than this buy.");
    const due = centsIn - prepaid;
    if (due > 0n) takeToken(account, "poc", due);
    addPoolKas(account, out);
    dex.cents = String(y + centsIn);
    dex.sompi = String(x - out);
    bumpPair(dex, AMM_PAIR, "swaps");
    const receipt = pushReceipt(next, account, {
      at: now,
      kind: "dex-buy",
      rail: "kas",
      cents: centsIn,
      sompi: out,
      note: "Bought classroom tKAS from the pool. Stored on this address. Not a UTXO. Not Kaspa Dollar.",
    });
    return {
      state: next,
      result: { ok: true, receipt, account: publicAccount(next, address), dex: publicDex(next, address), out: String(out) },
    };
  }
  throw new Error("The pool buys tKAS or K Dollar. Pick one side against the other.");
}

export function applyDexRegister(state, input, now) {
  const address = assertTestnet(input.address);
  const next = clone(state);
  const account = ensure(next, address);
  const dex = ensureDex(next);
  const out = registerPair(dex, input);
  dex.core = out.core;
  const pair = out.pair;
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "dex-register",
    rail: pair.quote,
    cents: 0n,
    sompi: 0n,
    note: "Registered DexPair " + pair.id + " at ratio " + pair.num + "/" + pair.den + ". Classroom analog of Sutton DexCore.register_pair. Label C. Not on-chain.",
  });
  return {
    state: next,
    result: { ok: true, receipt, account: publicAccount(next, address), dex: publicDex(next, address), pair },
  };
}

export function applyDexPairPut(state, input, now) {
  const address = assertTestnet(input.address);
  const next = clone(state);
  const account = ensure(next, address);
  const dex = ensureDex(next);
  const pair = getPair(dex, input.pair);
  if (pair.kind === "amm") throw new Error("Put tKAS and K Dollar into the AMM pair with the ordinary put.");
  const live = dex.core.pairs[pair.id];
  let dQuote = bi(input.quoteAmt);
  let dBase = bi(input.baseAmt);
  const paid = input.payment ? bi(input.payment.paid) : 0n;
  const stored = bi(input.storedSompi);
  if (live.quote === "kas") dQuote = paid + stored + dQuote;
  else if (live.base === "kas") dBase = paid + stored + dBase;
  if (dQuote <= 0n && dBase <= 0n) throw new Error("Put quote, base, or both into this pair.");
  if (paid > 0n) {
    const txid = input.payment && input.payment.txid;
    if (!txid) throw new Error("Putting tKAS needs an accepted Testnet-10 transaction.");
    const seen = next.txids && next.txids[txid];
    if (seen) throw new Error("That transaction was already used.");
    next.txids[txid] = { address, kind: "dex-pair-put", receiptId: "" };
  }
  if (live.quote === "kas") {
    if (stored > 0n) takePoolKas(account, stored);
    takeSide(account, live.base, dBase, input.prepaidBase);
  } else if (live.base === "kas") {
    if (stored > 0n) takePoolKas(account, stored);
    takeSide(account, live.quote, dQuote, input.prepaidQuote);
  } else {
    takeSide(account, live.quote, dQuote, input.prepaidQuote);
    takeSide(account, live.base, dBase, input.prepaidBase);
  }
  live.quoteAmt = String(bi(live.quoteAmt) + dQuote);
  live.baseAmt = String(bi(live.baseAmt) + dBase);
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "dex-pair-put",
    rail: live.quote,
    cents: live.quote === "kas" ? dBase : dQuote,
    sompi: live.quote === "kas" ? dQuote : live.base === "kas" ? dBase : 0n,
    note: "Funded DexPair " + live.id + ". Classroom analog of transferring assets to the pair. Not Kaspa Dollar.",
  });
  if (paid > 0n) next.txids[input.payment.txid].receiptId = receipt.id;
  return {
    state: next,
    result: { ok: true, receipt, account: publicAccount(next, address), dex: publicDex(next, address), pair: live },
  };
}

export function applyDexPairSwap(state, input, now) {
  const address = assertTestnet(input.address);
  const next = clone(state);
  const account = ensure(next, address);
  const dex = ensureDex(next);
  const pair = getPair(dex, input.pair);
  if (pair.kind === "amm") throw new Error("Swap the AMM pair with the ordinary buy.");
  const live = dex.core.pairs[pair.id];
  const from = sideOf(input.from || live.quote);
  const to = sideOf(input.to || live.base);
  if ((from !== live.quote || to !== live.base) && (from !== live.base || to !== live.quote)) {
    throw new Error("This pair swaps " + live.quote + " and " + live.base + ".");
  }
  const payingQuote = from === live.quote;
  const num = bi(live.num);
  const den = bi(live.den);
  let payN = payingQuote ? bi(input.quoteAmt) : bi(input.baseAmt);
  let wantN = payingQuote ? bi(input.wantBase) : bi(input.wantQuote);
  const paid = input.payment ? bi(input.payment.paid) : 0n;
  const stored = bi(input.storedSompi);
  if (from === "kas") {
    const dx = paid + stored;
    if (wantN > 0n) {
      payN = payingQuote ? quoteRatioPay(wantN, num, den) : quoteRatioPay(wantN, den, num);
      if (dx !== payN) throw new Error("That tKAS payment does not match the quote.");
    } else {
      payN = dx;
      if (payN <= 0n) throw new Error("Type an amount above zero.");
      wantN = payingQuote ? quoteRatioOut(payN, num, den) : quoteRatioOut(payN, den, num);
    }
  } else if (wantN > 0n) {
    payN = payingQuote ? quoteRatioPay(wantN, num, den) : quoteRatioPay(wantN, den, num);
  } else if (payN > 0n) {
    wantN = payingQuote ? quoteRatioOut(payN, num, den) : quoteRatioOut(payN, den, num);
  } else {
    throw new Error("Type an amount above zero.");
  }
  const reserveOut = pairReserve(live, to);
  if (wantN > reserveOut) throw new Error("The pair cannot fill that amount.");
  if (from === "kas") {
    if (paid > 0n) {
      const txid = input.payment && input.payment.txid;
      if (!txid) throw new Error("Paying tKAS needs an accepted Testnet-10 transaction.");
      const seen = next.txids && next.txids[txid];
      if (seen) throw new Error("That transaction was already used.");
      next.txids[txid] = { address, kind: "dex-pair-swap", receiptId: "" };
    }
    if (stored > 0n) takePoolKas(account, stored);
  } else {
    takeSide(account, from, payN, input.prepaid);
  }
  creditSide(account, to, wantN);
  setPairReserve(live, from, pairReserve(live, from) + payN);
  setPairReserve(live, to, reserveOut - wantN);
  live.swaps = String(bi(live.swaps) + 1n);
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "dex-pair-swap",
    rail: to,
    cents: to === "kas" ? payN : wantN,
    sompi: from === "kas" ? payN : to === "kas" ? wantN : 0n,
    note: "Swapped DexPair " + live.id + ". Classroom analog of Sutton DexPair.swap with a partial fill. Label C. Not on-chain. Not Kaspa Dollar.",
  });
  if (paid > 0n) next.txids[input.payment.txid].receiptId = receipt.id;
  return {
    state: next,
    result: {
      ok: true,
      receipt,
      account: publicAccount(next, address),
      dex: publicDex(next, address),
      pair: live,
      out: String(wantN),
      pay: String(payN),
    },
  };
}

export function applyDexMoveReserve(state, input, now) {
  const address = assertTestnet(input.address);
  const next = clone(state);
  const account = ensure(next, address);
  const dex = ensureDex(next);
  const fromId = String(input.from || "");
  const toId = String(input.to || "");
  if (!fromId || !toId || fromId === toId) throw new Error("Move a reserve from one registered pair to another.");
  const asset = sideOf(input.asset);
  const amount = bi(input.amount);
  if (amount <= 0n) throw new Error("Type an amount above zero.");
  if (!registryAuthorizesAsset(dex, fromId, asset) || !registryAuthorizesAsset(dex, toId, asset)) {
    throw new Error("DexCore does not list that asset on both pairs.");
  }
  const source = getPair(dex, fromId);
  const target = getPair(dex, toId);
  const liveFrom = dex.core.pairs[source.id];
  const liveTo = dex.core.pairs[target.id];
  function takeFromPair(pair, side, n) {
    if (pair.kind === "amm") {
      if (side === "kas") {
        const have = bi(dex.sompi);
        if (have < n) throw new Error("The AMM pair does not hold that much tKAS.");
        dex.sompi = String(have - n);
      } else if (side === "poc") {
        const have = bi(dex.cents);
        if (have < n) throw new Error("The AMM pair does not hold that much K Dollar.");
        dex.cents = String(have - n);
      } else {
        throw new Error("The AMM pair holds tKAS and K Dollar.");
      }
      return;
    }
    const have = pairReserve(pair, side);
    if (have < n) throw new Error("That pair does not hold that much.");
    setPairReserve(pair, side, have - n);
  }
  function addToPair(pair, side, n) {
    if (pair.kind === "amm") {
      if (side === "kas") dex.sompi = String(bi(dex.sompi) + n);
      else if (side === "poc") dex.cents = String(bi(dex.cents) + n);
      else throw new Error("The AMM pair holds tKAS and K Dollar.");
      return;
    }
    setPairReserve(pair, side, pairReserve(pair, side) + n);
  }
  takeFromPair(liveFrom, asset, amount);
  addToPair(liveTo, asset, amount);
  liveFrom.reserveMoves = String(bi(liveFrom.reserveMoves) + 1n);
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "dex-move-reserve",
    rail: asset,
    cents: asset === "kas" ? 0n : amount,
    sompi: asset === "kas" ? amount : 0n,
    note: "Moved " + asset + " reserve from " + fromId + " to " + toId + ". Classroom analog of Sutton DexPair.move_reserve. Core only witnessed the registry. Label C.",
  });
  return {
    state: next,
    result: { ok: true, receipt, account: publicAccount(next, address), dex: publicDex(next, address), from: liveFrom, to: liveTo },
  };
}

export function applyDexTransfer(state, input, now) {
  const address = assertTestnet(input.address);
  const to = assertTestnet(input.to);
  if (address.toLowerCase() === to.toLowerCase()) throw new Error("Transfer to another kaspatest address.");
  const kind = String(input.kind || "shares").toLowerCase();
  const next = clone(state);
  const fromAcc = ensure(next, address);
  const toAcc = ensure(next, to);
  const dex = ensureDex(next);
  if (kind === "shares") {
    const move = bi(input.shares);
    if (move <= 0n) throw new Error("Type a share count above zero.");
    const have = bi(dex.holders[address.toLowerCase()]);
    if (have < move) throw new Error("Not enough pool shares.");
    setHolder(dex, address, have - move);
    setHolder(dex, to, bi(dex.holders[to.toLowerCase()]) + move);
    fromAcc.poolShares = String(have - move);
    toAcc.poolShares = String(bi(dex.holders[to.toLowerCase()]));
    const receipt = pushReceipt(next, fromAcc, {
      at: now,
      kind: "dex-transfer",
      rail: "kas",
      cents: 0n,
      sompi: 0n,
      note: "Transferred " + move.toString() + " pool shares to another address.",
    });
    return {
      state: next,
      result: { ok: true, receipt, account: publicAccount(next, address), dex: publicDex(next, address), to: publicAccount(next, to) },
    };
  }
  if (kind === "kas" || kind === "tkas") {
    const sompi = bi(input.sompi);
    if (sompi <= 0n) throw new Error("Type a tKAS amount above zero.");
    takePoolKas(fromAcc, sompi);
    addPoolKas(toAcc, sompi);
    const receipt = pushReceipt(next, fromAcc, {
      at: now,
      kind: "dex-transfer",
      rail: "kas",
      sompi,
      note: "Transferred stored pool tKAS. Classroom sleeve. Not a UTXO.",
    });
    return {
      state: next,
      result: { ok: true, receipt, account: publicAccount(next, address), dex: publicDex(next, address), to: publicAccount(next, to) },
    };
  }
  if (kind === "poc" || kind === "kdollar") {
    const cents = bi(input.cents);
    if (cents <= 0n) throw new Error("Type a K Dollar amount above zero.");
    takeToken(fromAcc, "poc", cents);
    creditToken(toAcc, "poc", cents);
    const receipt = pushReceipt(next, fromAcc, {
      at: now,
      kind: "dex-transfer",
      rail: "poc",
      cents,
      note: "Transferred classroom K Dollar. Not Kaspa Dollar.",
    });
    return {
      state: next,
      result: { ok: true, receipt, account: publicAccount(next, address), dex: publicDex(next, address), to: publicAccount(next, to) },
    };
  }
  throw new Error("Transfer shares, stored tKAS, or K Dollar.");
}

export function applyDexTake(state, input, now) {
  const address = assertTestnet(input.address);
  const burn = bi(input.shares);
  const next = clone(state);
  const account = ensure(next, address);
  const dex = ensureDex(next);
  const have = bi(dex.holders[address.toLowerCase()]);
  if (burn > have) throw new Error("Not enough pool shares.");
  const got = quoteTake(dex, burn);
  dex.sompi = String(bi(dex.sompi) - got.sompi);
  dex.cents = String(bi(dex.cents) - got.cents);
  dex.shares = String(bi(dex.shares) - burn);
  setHolder(dex, address, have - burn);
  account.poolShares = String(have - burn);
  if (got.cents > 0n) creditToken(account, "poc", got.cents);
  if (got.sompi > 0n) addPoolKas(account, got.sompi);
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "dex-take",
    rail: "poc",
    cents: got.cents,
    sompi: got.sompi,
    note: "Took " + burn.toString() + " shares out of the classroom pool.",
  });
  return {
    state: next,
    result: {
      ok: true,
      receipt,
      account: publicAccount(next, address),
      dex: publicDex(next, address),
      sompi: String(got.sompi),
      cents: String(got.cents),
    },
  };
}

export function applyFiatSwap(state, input, now) {
  const address = assertTestnet(input.address);
  const from = sideOf(input.from);
  const to = sideOf(input.to);
  const cents = bi(input.cents);
  if (cents <= 0n) throw new Error("Type an amount above zero.");
  if (!((from === "poc" && to === "fiat") || (from === "fiat" && to === "poc"))) {
    throw new Error("Classroom euro is 1:1 with K Dollar.");
  }
  const next = clone(state);
  const account = ensure(next, address);
  if (from === "poc") {
    const prepaid = bi(input.prepaidCents);
    if (prepaid > cents) throw new Error("The prepaid K Dollar is larger than this swap.");
    const due = cents - prepaid;
    if (due > 0n) takeToken(account, "poc", due);
    account.fiat = String(bi(account.fiat) + cents);
  } else {
    if (bi(account.fiat) < cents) throw new Error("Not enough classroom euro.");
    account.fiat = String(bi(account.fiat) - cents);
    creditToken(account, "poc", cents);
  }
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "dex-fiat",
    rail: "poc",
    cents,
    sompi: 0n,
    note: "Classroom euro is 1:1 with K Dollar. Near instant. Not FX. There is no real euro. Not Kaspa Dollar.",
  });
  return {
    state: next,
    result: {
      ok: true,
      receipt,
      account: publicAccount(next, address),
      dex: publicDex(next, address),
      out: String(cents),
      instant: true,
    },
  };
}

export function applyChainLock(state, input, now) {
  const address = assertTestnet(input.address);
  const lock = input.lock;
  if (!lock || !lock.txid) throw new Error("That covenant output is not on Testnet 10 yet.");
  const txid = String(lock.txid);
  const seen = state.txids && state.txids[txid];
  if (seen) {
    if (seen.kind === "peg" && String(seen.address).toLowerCase() === address.toLowerCase()) {
      const found = convertReceipt(state, txid, lock.rail);
      return {
        state,
        result: { ok: true, already: true, peg: true, cents: String(lock.cents), account: publicAccount(state, address), receipt: found },
      };
    }
    throw new Error("That transaction was already used.");
  }
  const next = clone(state);
  const account = ensure(next, address);
  if (!Array.isArray(account.chainLocks)) account.chainLocks = [];
  account.chainLocks.push(lock);
  if (next.pegPending && input.pendingId) delete next.pegPending[input.pendingId];
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "convert",
    rail: lock.rail,
    cents: BigInt(lock.cents),
    sompi: BigInt(lock.sompi),
    txid,
    note: "Locked tKAS in the SquarePeg covenant. The tag is the keypad amount at that quote. Redeem returns this lock. Not a dollar.",
  });
  next.txids[txid] = { address, kind: "peg", rail: lock.rail, receiptId: receipt.id };
  return { state: next, result: { ok: true, peg: true, receipt, account: publicAccount(next, address), cents: String(lock.cents) } };
}

export function applyChainMove(state, input, now) {
  const address = assertTestnet(input.address);
  const next = clone(state);
  const account = ensure(next, address);
  const rows = Array.isArray(account.chainLocks) ? account.chainLocks : [];
  if (input.lockId) account.chainLocks = rows.filter((row) => row.id !== input.lockId).concat(input.next || []);
  const kind = input.entry === "exchange" ? "exchange" : input.entry === "spend" ? "spend" : input.entry === "freeze" ? "freeze" : "redeem";
  const note = input.note || (
    kind === "exchange"
      ? "Swapped on the SquarePeg covenant. Locked tKAS moved with the cents. The purse stayed a purse."
      : kind === "spend"
        ? "Spent a SquarePeg lock. That share of tKAS went to the reserve. The tag does not continue."
        : kind === "freeze"
          ? "KUSDT freeze changed on the SquarePeg covenant. The coins stayed put."
          : "Redeemed the locked tKAS from the SquarePeg covenant. The miner fee is extra KAS and is not taken from the lock."
  );
  const receipt = pushReceipt(next, account, {
    at: now,
    kind,
    rail: input.rail,
    cents: BigInt(input.cents || 0),
    sompi: BigInt(input.sompi || 0),
    txid: input.txid || "",
    note,
  });
  return { state: next, result: { ok: true, receipt, account: publicAccount(next, address) } };
}

export function attachTxid(state, receiptId, txid) {
  const next = clone(state);
  const row = next.receipts.find((item) => item.id === String(receiptId));
  if (row) row.txid = String(txid || "");
  return next;
}

const PACK_BANNER = "Pack paid on this square.";
const PILE_NOTE = "First snap took the pile.";
const NO_SUBSET = "No subset clears.";

function cloneHunts(state) {
  const next = clone(state);
  if (!next.hunts || typeof next.hunts !== "object" || Array.isArray(next.hunts)) next.hunts = {};
  return next;
}

function huntHold(state, id) {
  if (!state.hunts[id] || typeof state.hunts[id] !== "object") state.hunts[id] = { intendos: [], snaps: [] };
  if (!Array.isArray(state.hunts[id].intendos)) state.hunts[id].intendos = [];
  if (!Array.isArray(state.hunts[id].snaps)) state.hunts[id].snaps = [];
  return state.hunts[id];
}

function readHold(state, id) {
  const hunts = state && state.hunts && typeof state.hunts === "object" ? state.hunts : {};
  const bag = hunts[id];
  return {
    intendos: bag && Array.isArray(bag.intendos) ? bag.intendos : [],
    snaps: bag && Array.isArray(bag.snaps) ? bag.snaps : [],
  };
}

function sameAddress(left, right) {
  return String(left || "").toLowerCase() === String(right || "").toLowerCase();
}

function findReceipt(state, match) {
  const rows = state.receipts || [];
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    if (match(rows[i])) return rows[i];
  }
  return null;
}

function spendReceipt(state, txid, shopId, sku) {
  return findReceipt(
    state,
    (row) => row.txid === txid && row.kind === "spend" && row.shop === shopId && row.sku === sku && (!row.rail || row.rail === "kas")
  );
}

function convertReceipt(state, txid, rail) {
  return findReceipt(
    state,
    (row) => row.txid === txid && row.kind === "convert" && row.rail === rail
  );
}

/** A stored txid matches this shop purchase, including a record written before shop and sku were saved. */
function sameKasSpend(state, seen, address, shop, item, txid) {
  if (!seen || seen.kind !== "spend" || !sameAddress(seen.address, address)) return false;
  if (seen.rail && seen.rail !== "kas") return false;
  if (seen.shop || seen.sku) return seen.shop === shop.id && seen.sku === item.sku;
  const found = spendReceipt(state, txid, shop.id, item.sku);
  return !!(found && sameAddress(found.address, address));
}

function sameConvert(state, seen, address, rail, txid) {
  if (!seen || seen.kind !== "convert" || !sameAddress(seen.address, address)) return false;
  if (seen.rail) return seen.rail === rail;
  const found = convertReceipt(state, txid, rail);
  return !!(found && sameAddress(found.address, address));
}

function wholeNeed(value) {
  const need = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : Number(value);
  if (!Number.isInteger(need) || need < 2 || need > 20) return null;
  return need;
}

/** Largest k whose k-th smallest threshold still fits inside those k promises. */
function largestSubset(list) {
  const sorted = [...list].sort((a, b) => a.need - b.need || a.at - b.at || String(a.address).localeCompare(String(b.address)));
  for (let k = sorted.length; k >= 1; k -= 1) {
    if (Number(sorted[k - 1].need) <= k) return sorted.slice(0, k);
  }
  return [];
}

function canCover(state, item, now, assumeAddress) {
  const hunt = huntById(item.hunt);
  if (hunt && hunt.id === "liquidity") return true;
  if (item.rail === "kas") {
    if (item.kas && item.kas.txid) return true;
    return !!(assumeAddress && sameAddress(item.address, assumeAddress));
  }
  const account = state.accounts[String(item.address || "").toLowerCase()];
  if (!account) return false;
  if (item.rail === "kusdt" && account.kusdtFrozen) return false;
  const rules = normalizeRules(account.rules);
  if (rules.rails.length && !rules.rails.includes(item.rail)) return false;
  const have = bi(item.rail === "kusdt" ? account.kusdt : account.poc);
  if (have < BigInt(item.cents)) return false;
  if (rules.dailyCapCents > 0) {
    const today = dayKey(now);
    const spent = account.spentDay === today ? bi(account.spentCents) : 0n;
    if (spent + BigInt(item.cents) > BigInt(rules.dailyCapCents)) return false;
  }
  return true;
}

/** Promises on one row share a pack. An unpaid tKAS promise still counts. A token promise that cannot pay is left out. */
function memberSet(state, hunt, now) {
  let pool = readHold(state, hunt.id).intendos.slice();
  for (let n = 0; n < 24 && pool.length; n += 1) {
    const picked = largestSubset(pool);
    if (!picked.length) return [];
    const broke = picked.filter((item) => {
      if (item.rail === "kas" && !(item.kas && item.kas.txid)) return false;
      return !canCover(state, item, now, "");
    });
    if (!broke.length) return picked;
    const drop = new Set(broke.map((item) => String(item.address).toLowerCase()));
    pool = pool.filter((item) => !drop.has(String(item.address).toLowerCase()));
  }
  return [];
}

function latestSnap(snaps, address) {
  for (let i = snaps.length - 1; i >= 0; i -= 1) {
    const row = snaps[i];
    if (row && Array.isArray(row.members) && row.members.some((item) => sameAddress(item.address, address))) return row;
  }
  return null;
}

/** Catalog plus this address only. Open promises are not counted. */
export function publicHunts(state, address) {
  const clean = address ? assertTestnet(address) : "";
  const ids = ["model", "cars", "dish", "stream", "music", "basket", "liquidity"];
  return {
    ok: true,
    hunts: ids.map((id) => {
      const row = huntById(id);
      const bag = readHold(state, id);
      const out = { id: row.id, name: row.name, cents: row.cents, need: row.need, rails: row.rails.slice() };
      if (!clean) return out;
      const mine = bag.intendos.find((item) => sameAddress(item.address, clean));
      if (mine) {
        out.promise = { rail: mine.rail, cents: mine.cents, need: mine.need, at: mine.at };
        if (mine.rail === "kas" && !(mine.kas && mine.kas.txid) && planSnap(state, { address: clean, hunt: id }, Date.now()).ready) {
          out.promise.pay = true;
        }
      }
      const snap = latestSnap(bag.snaps, clean);
      if (snap) {
        out.paid = {
          count: snap.members.length,
          who: snap.members.map((item) => item.address),
          banner: PACK_BANNER,
        };
      }
      return out;
    }),
  };
}

function promiseGate(account, rail, cents, confirmed) {
  const rules = normalizeRules(account.rules);
  if (rules.rails.length && !rules.rails.includes(rail)) {
    throw new Error("Your spending rule blocks the " + railName(rail) + " rail.");
  }
  if (rules.confirmOverCents > 0 && BigInt(cents) > BigInt(rules.confirmOverCents) && !confirmed) {
    return { needsConfirm: true };
  }
  return { needsConfirm: false };
}

export function applyPromise(state, input, now) {
  const address = assertTestnet(input.address);
  const hunt = huntById(input.hunt);
  if (!hunt) throw new Error("That hunt is not on the board.");
  if (!hunt.rails.includes(input.rail)) throw new Error("That rail is not on this row.");
  const need = wholeNeed(input.need);
  if (need == null) throw new Error("Threshold is from 2 to 20.");
  const peek = ensure(clone(state), address);
  if (input.rail === "kusdt" && peek.kusdtFrozen) {
    throw new Error("KUSDT is frozen on this address. POCencept and tKAS are not.");
  }
  const gate = promiseGate(peek, input.rail, hunt.cents, !!input.confirmed);
  if (gate.needsConfirm) {
    return {
      state,
      result: {
        ok: false,
        needsConfirm: true,
        cents: hunt.cents,
        error: "This is over your confirm line. Confirm it to pay.",
      },
    };
  }
  const next = cloneHunts(state);
  const account = ensure(next, address);
  const bag = huntHold(next, hunt.id);
  bag.intendos = bag.intendos.filter((item) => !sameAddress(item.address, address));
  bag.intendos.push({
    hunt: hunt.id,
    address: account.address,
    rail: input.rail,
    cents: hunt.cents,
    need,
    at: now,
  });
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "promise",
    shop: "hunt",
    sku: hunt.id,
    rail: input.rail,
    cents: BigInt(hunt.cents),
    note: hunt.name,
  });
  return {
    state: next,
    result: { ok: true, receipt, hunts: publicHunts(next, address), account: publicAccount(next, address) },
  };
}

export function applyWithdrawPromise(state, input, now) {
  const address = assertTestnet(input.address);
  const hunt = huntById(input.hunt);
  if (!hunt) throw new Error("That hunt is not on the board.");
  const next = cloneHunts(state);
  const bag = huntHold(next, hunt.id);
  const mine = bag.intendos.find((item) => sameAddress(item.address, address));
  if (!mine) throw new Error("There is no promise on that row.");
  bag.intendos = bag.intendos.filter((item) => !sameAddress(item.address, address));
  const account = ensure(next, address);
  const receipt = pushReceipt(next, account, {
    at: now,
    kind: "withdraw",
    shop: "hunt",
    sku: hunt.id,
    rail: mine.rail,
    cents: BigInt(mine.cents),
    note: hunt.name,
  });
  return {
    state: next,
    result: { ok: true, receipt, hunts: publicHunts(next, address), account: publicAccount(next, address) },
  };
}

/** A kas promise can join a pack only if this caller is the one who still has to pay. */
export function planSnap(state, input, now) {
  const address = assertTestnet(input.address);
  const hunt = huntById(input.hunt);
  if (!hunt) throw new Error("That hunt is not on the board.");
  const mine = readHold(state, hunt.id).intendos.find((item) => sameAddress(item.address, address));
  if (!mine) return { ready: false, rail: "", cents: 0 };
  if (mine.rail !== "kas" || (mine.kas && mine.kas.txid) || hunt.id === "liquidity") {
    return { ready: false, rail: mine.rail, cents: mine.cents };
  }
  const ready = memberSet(state, hunt, now).some((item) => sameAddress(item.address, address));
  return { ready, rail: "kas", cents: mine.cents };
}

function unwindPile(next, payer, rail, huntId, now) {
  if (rail === "kas") return;
  const account = next.accounts[String(payer).toLowerCase()];
  if (!account) return;
  const have = bi(rail === "kusdt" ? account.kusdt : account.poc);
  for (const [otherId, bag] of Object.entries(next.hunts)) {
    if (otherId === huntId || !bag || !Array.isArray(bag.intendos)) continue;
    const kept = [];
    for (const row of bag.intendos) {
      if (!sameAddress(row.address, payer) || row.rail !== rail || have >= BigInt(row.cents)) {
        kept.push(row);
        continue;
      }
      pushReceipt(next, account, {
        at: now,
        kind: "unwound",
        shop: "hunt",
        sku: otherId,
        rail: row.rail,
        cents: BigInt(row.cents),
        note: PILE_NOTE,
      });
    }
    bag.intendos = kept;
  }
}

export function applySnap(state, input, now) {
  const address = assertTestnet(input.address);
  const hunt = huntById(input.hunt);
  if (!hunt) throw new Error("That hunt is not on the board.");
  const prior = readHold(state, hunt.id);
  const mine = prior.intendos.find((item) => sameAddress(item.address, address));
  if (!mine) {
    const snap = latestSnap(prior.snaps, address);
    if (snap) {
      return {
        state,
        result: {
          ok: true,
          paid: true,
          banner: PACK_BANNER,
          count: snap.members.length,
          who: snap.members.map((item) => item.address),
          hunts: publicHunts(state, address),
          account: publicAccount(state, address),
        },
      };
    }
    return { state, result: { ok: true, paid: false, error: NO_SUBSET } };
  }
  const next = cloneHunts(state);
  const bag = huntHold(next, hunt.id);
  const live = bag.intendos.find((item) => sameAddress(item.address, address));
  if (input.payment && live.rail === "kas") {
    const need = sompiForCents(BigInt(live.cents), input.usdPerKas);
    if (!input.payment.txid || bi(input.payment.paid) < need) throw new Error("The payment is smaller than the quote.");
    const seen = next.txids[input.payment.txid];
    if (seen && !(seen.kind === "snap-hold" && sameAddress(seen.address, address))) {
      throw new Error("That transaction was already used.");
    }
    next.txids[input.payment.txid] = { address, kind: "snap-hold" };
    live.kas = { txid: input.payment.txid, sompi: String(input.payment.paid) };
  }
  const chosen = memberSet(next, hunt, now);
  const chargeable = chosen.length > 0 && chosen.every((item) => canCover(next, item, now, ""));
  if (!chargeable) {
    if (live.rail === "kas" && !(live.kas && live.kas.txid)) {
      if (memberSet(state, hunt, now).some((item) => sameAddress(item.address, address))) {
        return { state, result: { ok: false, ready: true, paid: false, cents: live.cents } };
      }
    }
    const held = !!(live.kas && live.kas.txid && input.payment);
    return {
      state: held ? next : state,
      result: {
        ok: true,
        paid: false,
        held: held || undefined,
        error: NO_SUBSET,
        hunts: publicHunts(held ? next : state, address),
      },
    };
  }
  const today = dayKey(now);
  const members = [];
  for (const item of chosen) {
    const account = ensure(next, item.address);
    let sompi = 0n;
    let txid = "";
    if (hunt.id !== "liquidity") {
      if (item.rail === "kas") {
        sompi = bi(item.kas.sompi);
        txid = item.kas.txid;
        const seen = next.txids[txid];
        if (seen && !(seen.kind === "snap-hold" && sameAddress(seen.address, item.address))) {
          throw new Error("That transaction was already used.");
        }
        next.txids[txid] = { address: item.address, kind: "snap" };
      } else {
        takeToken(account, item.rail, BigInt(item.cents));
      }
      bumpSpent(account, today, BigInt(item.cents));
    }
    if (hunt.id === "cars") account.roadster = true;
    pushReceipt(next, account, {
      at: now,
      kind: "snap",
      shop: "hunt",
      sku: hunt.id,
      rail: item.rail,
      cents: hunt.id === "liquidity" ? 0n : BigInt(item.cents),
      sompi,
      txid,
      note: PACK_BANNER,
    });
    members.push({ address: account.address, rail: item.rail, cents: item.cents });
  }
  const charged = new Set(chosen.map((item) => String(item.address).toLowerCase()));
  bag.intendos = bag.intendos.filter((item) => !charged.has(String(item.address).toLowerCase()));
  if (hunt.id !== "liquidity") {
    for (const item of chosen) unwindPile(next, item.address, item.rail, hunt.id, now);
  }
  bag.snaps.push({ at: now, members, banner: PACK_BANNER });
  const callerIn = chosen.some((item) => sameAddress(item.address, address));
  const result = {
    ok: true,
    paid: callerIn,
    hunts: publicHunts(next, address),
    account: publicAccount(next, address),
  };
  if (callerIn) {
    result.banner = PACK_BANNER;
    result.count = members.length;
    result.who = members.map((item) => item.address);
  }
  return { state: next, result };
}
