/** Classroom Shorless DEX. Vault and pool together.
 * tKAS and K Dollar sit in one constant-product book.
 * Classroom euro is 1:1 with K Dollar on this till.
 * Highly theoretical. Not a market. Not Kaspa Dollar.
 * There is no real dollar.
 */

import {
  centsForSompi,
  formatCents,
  formatTkas,
  sompiForCents,
} from "./money.mjs";

export const DEX_NOTE =
  "Shorless DEX. Vault and pool together. tKAS and classroom K Dollar sit in one constant-product book. Classroom euro is 1:1 with K Dollar on this till, near instant. Every swap shows exact YOU PAY and YOU RECEIVE. Not a market. Not Kaspa Dollar. There is no real dollar.";

export const CHAIN_FEE_NOTE =
  "Miner fee is extra tKAS at 87 times the Testnet-10 rate when this tab sends tKAS. Stored tKAS, classroom K Dollar, and classroom euro have no chain fee.";

export function sideOf(id) {
  const s = String(id || "").toLowerCase().trim();
  if (s === "kas" || s === "tkas" || s === "t-kas") return "kas";
  if (s === "poc" || s === "kdollar" || s === "k-dollar" || s === "kd" || s === "kaspa-dollar") return "poc";
  if (s === "fiat" || s === "eur" || s === "euro") return "fiat";
  return s;
}

export function sideName(id) {
  const s = sideOf(id);
  if (s === "kas") return "tKAS";
  if (s === "poc") return "K Dollar";
  if (s === "fiat") return "EUR classroom";
  return s;
}
export function emptyDex() {
  return { sompi: "0", cents: "0", shares: "0", holders: {} };
}

export function readDex(state) {
  const raw = state && state.dex;
  if (!raw || typeof raw !== "object") return emptyDex();
  const holders = raw.holders && typeof raw.holders === "object" && !Array.isArray(raw.holders) ? raw.holders : {};
  const clean = {};
  for (const key of Object.keys(holders)) {
    const n = String(holders[key] || "0");
    if (n !== "0") clean[key.toLowerCase()] = n;
  }
  return {
    sompi: String(raw.sompi || "0"),
    cents: String(raw.cents || "0"),
    shares: String(raw.shares || "0"),
    holders: clean,
  };
}

export function isqrt(n) {
  const v = BigInt(n);
  if (v <= 0n) return 0n;
  let x = v;
  let y = (x + 1n) / 2n;
  while (y < x) {
    x = y;
    y = (x + v / x) / 2n;
  }
  return x;
}

export function mintedShares(dex, dSompi, dCents) {
  const x = BigInt(dex.sompi || 0);
  const y = BigInt(dex.cents || 0);
  const s = BigInt(dex.shares || 0);
  const ds = BigInt(dSompi || 0);
  const dc = BigInt(dCents || 0);
  if (ds <= 0n && dc <= 0n) throw new Error("Put tKAS, K Dollar, or both.");
  if (s === 0n) {
    if (ds <= 0n || dc <= 0n) throw new Error("The first put needs tKAS and K Dollar together.");
    const minted = isqrt(ds * dc);
    if (minted <= 0n) throw new Error("That first put is too small.");
    return minted;
  }
  if (x <= 0n || y <= 0n) throw new Error("The pool is empty. Put tKAS and K Dollar first.");
  let minted = 0n;
  if (ds > 0n && dc > 0n) {
    const a = (s * ds) / x;
    const b = (s * dc) / y;
    minted = a < b ? a : b;
  } else if (ds > 0n) minted = (s * ds) / x;
  else minted = (s * dc) / y;
  if (minted <= 0n) throw new Error("That put is too small for this pool.");
  return minted;
}

/** Constant product. out = y * dx / (x + dx). */
export function quoteBuy(reserveIn, reserveOut, amountIn) {
  const x = BigInt(reserveIn || 0);
  const y = BigInt(reserveOut || 0);
  const dx = BigInt(amountIn || 0);
  if (dx <= 0n) throw new Error("Type an amount above zero.");
  if (x <= 0n || y <= 0n) throw new Error("The pool is empty. Put tKAS and K Dollar first.");
  const out = (y * dx) / (x + dx);
  if (out <= 0n) throw new Error("That buy is too small for this pool.");
  if (out >= y) throw new Error("The pool cannot fill that buy.");
  return out;
}

/** Reverse quote. dx = ceil(out * x / (y - out)) so quoteBuy >= want. */
export function quotePayForOut(reserveIn, reserveOut, wantOut) {
  const x = BigInt(reserveIn || 0);
  const y = BigInt(reserveOut || 0);
  const want = BigInt(wantOut || 0);
  if (want <= 0n) throw new Error("Type an amount above zero.");
  if (x <= 0n || y <= 0n) throw new Error("The pool is empty. Put tKAS and K Dollar first.");
  if (want >= y) throw new Error("The pool cannot fill that amount.");
  const den = y - want;
  const dx = (want * x + den - 1n) / den;
  if (dx <= 0n) throw new Error("That amount is too small for this pool.");
  const got = (y * dx) / (x + dx);
  if (got < want) throw new Error("The pool cannot fill that amount.");
  return dx;
}

function unitLabel(side, sompi, cents) {
  if (side === "kas") return formatTkas(sompi) + " tKAS";
  if (side === "fiat") return formatCents(cents) + " EUR classroom";
  return formatCents(cents) + " K Dollar";
}

function packQuote({ from, to, paySompi, payCents, receiveSompi, receiveCents, oracle, instant }) {
  const payLabel = unitLabel(from, paySompi, payCents);
  const getLabel = to === "kas" ? formatTkas(receiveSompi) + " stored tKAS" : unitLabel(to, receiveSompi, receiveCents);
  const faceCents = receiveCents > 0n ? receiveCents : payCents;
  const fiatFace = formatCents(faceCents) + " EUR classroom (1:1 with K Dollar. Not FX. There is no real euro.)";
  let spotSompi = 0n;
  let spotCents = 0n;
  let slipSompi = 0n;
  let slipLabel = "Live price is not in yet, so the bank-lock comparison is not known.";
  const dollarOut = to === "kas" ? 0n : receiveCents;
  if (oracle && paySompi > 0n && dollarOut > 0n) {
    spotSompi = sompiForCents(dollarOut, oracle);
    spotCents = centsForSompi(paySompi, oracle);
    slipSompi = paySompi - spotSompi;
    const abs = slipSompi < 0n ? -slipSompi : slipSompi;
    if (slipSompi > 0n) slipLabel = "This pool asks " + formatTkas(abs) + " extra tKAS vs the bank lock for that K Dollar.";
    else if (slipSompi < 0n) slipLabel = "This pool asks " + formatTkas(abs) + " tKAS less than the bank lock for that K Dollar.";
    else slipLabel = "This pool matches the bank lock for that K Dollar.";
  } else if (oracle && paySompi > 0n) {
    spotCents = centsForSompi(paySompi, oracle);
    slipLabel = "Bank lock would invoice " + formatCents(spotCents) + " K Dollar for that tKAS at $" + Number(oracle).toFixed(4) + ".";
  } else if (oracle && dollarOut > 0n) {
    spotSompi = sompiForCents(dollarOut, oracle);
    slipLabel = "Bank lock would take " + formatTkas(spotSompi) + " tKAS for that K Dollar at $" + Number(oracle).toFixed(4) + ".";
  }
  const feeNote = from === "kas" ? CHAIN_FEE_NOTE : "No chain fee. This book move is near instant.";
  const lines = [
    "YOU PAY " + payLabel + ".",
    "YOU RECEIVE " + getLabel + ".",
    "FIAT FACE " + fiatFace,
    slipLabel,
    feeNote,
  ];
  return {
    from,
    to,
    paySompi: String(paySompi),
    payCents: String(payCents),
    receiveSompi: String(receiveSompi),
    receiveCents: String(receiveCents),
    payLabel,
    receiveLabel: getLabel,
    fiatFace,
    fiatCents: String(faceCents),
    spotSompi: String(spotSompi),
    spotCents: String(spotCents),
    slipSompi: String(slipSompi),
    slipLabel,
    chainFee: feeNote,
    instant: !!instant,
    lines,
  };
}

/** Exact YOU PAY / YOU RECEIVE for tKAS, K Dollar, and classroom euro. */
export function describeSwap(input) {
  const from = sideOf(input.from || "kas");
  const to = sideOf(input.to || "poc");
  if (from === to) throw new Error("Pick two different sides.");
  if (!["kas", "poc", "fiat"].includes(from) || !["kas", "poc", "fiat"].includes(to)) {
    throw new Error("The Shorless DEX swaps tKAS, K Dollar, and classroom euro.");
  }
  const paySompi = BigInt(input.paySompi || 0);
  const payCents = BigInt(input.payCents || 0);
  const wantSompi = BigInt(input.wantSompi || 0);
  const wantCents = BigInt(input.wantCents || 0);
  const oracle = input.oracle == null || input.oracle === "" ? null : input.oracle;
  const dex = input.dex || {};

  if ((from === "poc" && to === "fiat") || (from === "fiat" && to === "poc")) {
    const cents = wantCents > 0n ? wantCents : payCents;
    if (cents <= 0n) throw new Error("Type an amount above zero.");
    return packQuote({
      from,
      to,
      paySompi: 0n,
      payCents: cents,
      receiveSompi: 0n,
      receiveCents: cents,
      oracle,
      instant: true,
    });
  }

  const x = BigInt(dex.sompi || 0);
  const y = BigInt(dex.cents || 0);
  if (x <= 0n || y <= 0n) throw new Error("The pool is empty. Put tKAS and K Dollar first.");

  let inSompi = 0n;
  let inCents = 0n;
  let outSompi = 0n;
  let outCents = 0n;
  if (from === "kas" && (to === "poc" || to === "fiat")) {
    if (wantCents > 0n) {
      inSompi = quotePayForOut(x, y, wantCents);
      outCents = quoteBuy(x, y, inSompi);
    } else {
      if (paySompi <= 0n) throw new Error("Type a tKAS amount above zero.");
      inSompi = paySompi;
      outCents = quoteBuy(x, y, inSompi);
    }
  } else if ((from === "poc" || from === "fiat") && to === "kas") {
    if (wantSompi > 0n) {
      inCents = quotePayForOut(y, x, wantSompi);
      outSompi = quoteBuy(y, x, inCents);
    } else {
      if (payCents <= 0n) throw new Error("Type an amount above zero.");
      inCents = payCents;
      outSompi = quoteBuy(y, x, inCents);
    }
  } else {
    throw new Error("The Shorless DEX swaps tKAS, K Dollar, and classroom euro.");
  }
  return packQuote({
    from,
    to,
    paySompi: inSompi,
    payCents: inCents,
    receiveSompi: outSompi,
    receiveCents: outCents,
    oracle,
    instant: from !== "kas",
  });
}

export function quoteTake(dex, shares) {
  const x = BigInt(dex.sompi || 0);
  const y = BigInt(dex.cents || 0);
  const s = BigInt(dex.shares || 0);
  const burn = BigInt(shares || 0);
  if (burn <= 0n) throw new Error("Type a share count above zero.");
  if (s <= 0n) throw new Error("The pool is empty.");
  if (burn > s) throw new Error("That is more shares than the pool has.");
  const sompi = (x * burn) / s;
  const cents = (y * burn) / s;
  if (sompi <= 0n && cents <= 0n) throw new Error("Those shares are too small to take.");
  return { sompi, cents };
}

export function publicDex(state, address) {
  const dex = readDex(state);
  const key = address ? String(address).toLowerCase() : "";
  const mine = key && dex.holders[key] ? String(dex.holders[key]) : "0";
  return {
    note: DEX_NOTE,
    sompi: dex.sompi,
    cents: dex.cents,
    shares: dex.shares,
    mine,
    holders: Object.keys(dex.holders).length,
  };
}
