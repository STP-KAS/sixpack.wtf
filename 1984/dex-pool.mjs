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
  "Shorless DEX. Vault and DexCore together. The AMM pair is tKAS against classroom K Dollar. Registered ratio pairs follow Sutton's Argent DexPair draft (whole-lot ratio, with partial fills). Swaps do not touch Core. Move reserve checks the registry. Classroom euro is 1:1 with K Dollar, near instant. Every swap shows exact YOU PAY and YOU RECEIVE. Label C. Not on-chain Argent. Not a market. Not Kaspa Dollar. There is no real dollar.";

export const AMM_PAIR = "kas-poc";
export const MAX_PAIRS = 8;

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
export function emptyPair(id, quote, base, kind, num, den) {
  return {
    id,
    quote: sideOf(quote),
    base: sideOf(base),
    kind: kind === "amm" ? "amm" : "ratio",
    num: String(num || 0),
    den: String(den || 0),
    quoteAmt: "0",
    baseAmt: "0",
    swaps: "0",
    reserveMoves: "0",
  };
}

export function emptyCore() {
  return { pairs: { [AMM_PAIR]: emptyPair(AMM_PAIR, "kas", "poc", "amm", 0, 0) } };
}

export function emptyDex() {
  return { sompi: "0", cents: "0", shares: "0", holders: {}, core: emptyCore() };
}

export function pairKey(quote, base) {
  return sideOf(quote) + "-" + sideOf(base);
}

export function gcd(a, b) {
  let x = BigInt(a < 0n ? -a : a);
  let y = BigInt(b < 0n ? -b : b);
  while (y) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

function ingestPair(core, id, p) {
  if (!p || typeof p !== "object") return;
  const quote = sideOf(p.quote);
  const base = sideOf(p.base);
  if (!["kas", "poc", "fiat"].includes(quote) || !["kas", "poc", "fiat"].includes(base) || quote === base) return;
  core.pairs[String(p.id || id)] = {
    id: String(p.id || id),
    quote,
    base,
    kind: p.kind === "amm" ? "amm" : "ratio",
    num: String(p.num || "0"),
    den: String(p.den || "0"),
    quoteAmt: String(p.quoteAmt || "0"),
    baseAmt: String(p.baseAmt || "0"),
    swaps: String(p.swaps || "0"),
    reserveMoves: String(p.reserveMoves || "0"),
  };
}

export function readCore(dex) {
  const core = emptyCore();
  const raw = dex && dex.core;
  if (raw && typeof raw === "object" && raw.pairs && typeof raw.pairs === "object" && !Array.isArray(raw.pairs)) {
    for (const id of Object.keys(raw.pairs)) ingestPair(core, id, raw.pairs[id]);
  }
  if (dex && Array.isArray(dex.pairs)) {
    for (const p of dex.pairs) ingestPair(core, p && p.id, p);
  }
  if (!core.pairs[AMM_PAIR]) core.pairs[AMM_PAIR] = emptyPair(AMM_PAIR, "kas", "poc", "amm", 0, 0);
  return core;
}

export function listPairs(dex) {
  return Object.values(readCore(dex).pairs);
}

export function getPair(dex, id) {
  const key = String(id || AMM_PAIR).trim() || AMM_PAIR;
  const pair = readCore(dex).pairs[key];
  if (!pair) throw new Error("That pair is not registered.");
  return pair;
}

export function registryAuthorizesAsset(dex, pairId, asset) {
  const pair = readCore(dex).pairs[String(pairId || "")];
  if (!pair) return false;
  const a = sideOf(asset);
  return pair.quote === a || pair.base === a;
}

export function registerPair(dex, input) {
  const quote = sideOf(input.quote);
  const base = sideOf(input.base);
  if (!["kas", "poc", "fiat"].includes(quote) || !["kas", "poc", "fiat"].includes(base) || quote === base) {
    throw new Error("Register a pair of tKAS, K Dollar, or classroom euro.");
  }
  const id = String(input.id || pairKey(quote, base));
  const core = readCore(dex);
  if (core.pairs[id]) throw new Error("That pair is already registered.");
  if (Object.keys(core.pairs).length >= MAX_PAIRS) throw new Error("DexCore already holds " + MAX_PAIRS + " pairs.");
  let num = BigInt(input.num || 0);
  let den = BigInt(input.den || 0);
  if (num <= 0n || den <= 0n) throw new Error("Type a ratio above zero. One base unit costs quote/base native units.");
  const g = gcd(num, den);
  num /= g;
  den /= g;
  core.pairs[id] = emptyPair(id, quote, base, "ratio", num, den);
  return { core, pair: core.pairs[id] };
}

/** Sutton DexPair: quote_payment * den == base * num on a whole lot. Partial fill: out = pay * den / num. */
export function quoteRatioOut(payIn, num, den) {
  const pay = BigInt(payIn || 0);
  const n = BigInt(num || 0);
  const d = BigInt(den || 0);
  if (pay <= 0n) throw new Error("Type an amount above zero.");
  if (n <= 0n || d <= 0n) throw new Error("This pair has no ratio yet.");
  const out = (pay * d) / n;
  if (out <= 0n) throw new Error("That amount is too small for this pair.");
  return out;
}

/** Reverse. pay = ceil(want * num / den) so quoteRatioOut >= want. */
export function quoteRatioPay(wantOut, num, den) {
  const want = BigInt(wantOut || 0);
  const n = BigInt(num || 0);
  const d = BigInt(den || 0);
  if (want <= 0n) throw new Error("Type an amount above zero.");
  if (n <= 0n || d <= 0n) throw new Error("This pair has no ratio yet.");
  const pay = (want * n + d - 1n) / d;
  if (pay <= 0n) throw new Error("That amount is too small for this pair.");
  if (quoteRatioOut(pay, n, d) < want) throw new Error("The pair cannot fill that amount.");
  return pay;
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
    core: readCore(raw),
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

function nativeIn(side, sompi, cents) {
  return side === "kas" ? BigInt(sompi || 0) : BigInt(cents || 0);
}

function splitNative(side, amount) {
  if (side === "kas") return { sompi: BigInt(amount || 0), cents: 0n };
  return { sompi: 0n, cents: BigInt(amount || 0) };
}

function describeRatioSwap(input, pair) {
  const from = sideOf(input.from || pair.quote);
  const to = sideOf(input.to || pair.base);
  if (from === to) throw new Error("Pick two different sides.");
  if ((from !== pair.quote || to !== pair.base) && (from !== pair.base || to !== pair.quote)) {
    throw new Error("This pair swaps " + sideName(pair.quote) + " and " + sideName(pair.base) + ".");
  }
  const paySompi = BigInt(input.paySompi || 0);
  const payCents = BigInt(input.payCents || 0);
  const wantSompi = BigInt(input.wantSompi || 0);
  const wantCents = BigInt(input.wantCents || 0);
  const oracle = input.oracle == null || input.oracle === "" ? null : input.oracle;
  const payingQuote = from === pair.quote;
  const num = BigInt(pair.num);
  const den = BigInt(pair.den);
  const reserveOut = BigInt(payingQuote ? pair.baseAmt : pair.quoteAmt);
  let payN = nativeIn(from, paySompi, payCents);
  let wantN = nativeIn(to, wantSompi, wantCents);
  if (wantN > 0n) {
    payN = payingQuote ? quoteRatioPay(wantN, num, den) : quoteRatioPay(wantN, den, num);
  } else if (payN > 0n) {
    wantN = payingQuote ? quoteRatioOut(payN, num, den) : quoteRatioOut(payN, den, num);
  } else {
    throw new Error("Type an amount above zero.");
  }
  if (wantN > reserveOut) throw new Error("The pair cannot fill that amount.");
  const pay = splitNative(from, payN);
  const get = splitNative(to, wantN);
  const packed = packQuote({
    from,
    to,
    paySompi: pay.sompi,
    payCents: pay.cents,
    receiveSompi: get.sompi,
    receiveCents: get.cents,
    oracle,
    instant: from !== "kas",
  });
  packed.pair = pair.id;
  packed.kind = "ratio";
  packed.lines.unshift("PAIR " + pair.id + " ratio " + pair.num + "/" + pair.den + " (Sutton DexPair analog, partial fill).");
  return packed;
}

/** Exact YOU PAY / YOU RECEIVE for tKAS, K Dollar, and classroom euro. */
export function describeSwap(input) {
  const dex = input.dex || {};
  const pairId = String(input.pair || AMM_PAIR).trim() || AMM_PAIR;
  if (pairId !== AMM_PAIR) {
    const pair = getPair(dex, pairId);
    if (pair.kind === "ratio") return describeRatioSwap(input, pair);
  }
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

function dexBook(input) {
  if (input && input.state) return readDex(input.state);
  if (input && input.dex) return readDex({ dex: input.dex });
  return readDex(input);
}

function invoiceForConvert({ from, to, paySompi, payCents, oracle }) {
  let inSompi = from === "kas" ? paySompi : 0n;
  let inCents = from === "kas" ? 0n : payCents;
  let outSompi = 0n;
  let outCents = 0n;
  if (from === "kas" && (to === "poc" || to === "fiat")) {
    outCents = oracle != null && paySompi > 0n ? centsForSompi(paySompi, oracle) : 0n;
  } else if ((from === "poc" || from === "fiat") && to === "kas") {
    outSompi = oracle != null && payCents > 0n ? sompiForCents(payCents, oracle) : 0n;
  } else if ((from === "poc" && to === "fiat") || (from === "fiat" && to === "poc")) {
    inCents = payCents;
    outCents = payCents;
  }
  const packed = packQuote({
    from,
    to,
    paySompi: inSompi,
    payCents: inCents,
    receiveSompi: outSompi,
    receiveCents: outCents,
    oracle,
    instant: from !== "kas",
  });
  packed.via = "oracle";
  packed.pair = AMM_PAIR;
  packed.kind = "invoice";
  packed.emptyPool = false;
  packed.lines.unshift("Shorless DEX: this lock uses the live-price invoice.");
  return packed;
}

/** Link a bank lock, mint, or paper credit to Shorless YOU PAY / YOU RECEIVE.
 * The lock itself is the live-price invoice. AMM is a comparison when the pool can fill.
 * Convert must still lock when the pool is empty.
 */
export function shorlessQuoteForConvert(input = {}) {
  const from = sideOf(input.from || "kas");
  const to = sideOf(input.to || "poc");
  const oracle = input.oracle == null || input.oracle === "" ? null : input.oracle;
  const paySompi = BigInt(input.sompi || input.paySompi || 0);
  const payCents = BigInt(input.cents || input.payCents || 0);
  const dex = dexBook(input);
  const invoice = invoiceForConvert({ from, to, paySompi, payCents, oracle });
  try {
    const quote = describeSwap({
      dex,
      from,
      to,
      paySompi: from === "kas" ? paySompi : 0n,
      payCents: from === "kas" ? 0n : payCents,
      oracle,
    });
    quote.via = quote.kind === "ratio" ? "ratio" : from !== "kas" && quote.instant ? "instant" : "amm";
    quote.pair = quote.pair || AMM_PAIR;
    quote.kind = quote.kind || "amm";
    invoice.amm = quote;
    if (quote.receiveLabel && quote.receiveLabel !== invoice.receiveLabel) {
      invoice.lines.push(
        "Shorless AMM would give " + quote.receiveLabel + " for this size. Put and buy on the DEX to swap at that price."
      );
    }
    return invoice;
  } catch (err) {
    const msg = String((err && err.message) || "");
    if (!/empty|too small|Type an amount|cannot fill/i.test(msg)) throw err;
    invoice.emptyPool = /empty/i.test(msg);
    if (invoice.emptyPool) {
      invoice.lines[0] =
        "Shorless DEX: the pool is empty, so this lock uses the live-price invoice. Put tKAS and K Dollar to swap on the AMM.";
    }
    return invoice;
  }
}

/** YOU PAY tKAS + K Dollar. YOU RECEIVE pool shares. A put is not a swap. */
export function shorlessQuoteForPut(input = {}) {
  const paySompi = BigInt(input.sompi || input.paySompi || 0);
  const payCents = BigInt(input.cents || input.payCents || 0);
  const minted = String(input.minted || "0");
  const oracle = input.oracle == null || input.oracle === "" ? null : input.oracle;
  const payParts = [];
  if (paySompi > 0n) payParts.push(formatTkas(paySompi) + " tKAS");
  if (payCents > 0n) payParts.push(formatCents(payCents) + " K Dollar");
  const payLabel = payParts.length ? payParts.join(" + ") : "nothing";
  const receiveLabel = minted + " pool shares";
  const fiatFace = formatCents(payCents) + " EUR classroom (1:1 with K Dollar. Not FX. There is no real euro.)";
  let slipLabel = "A put mints shares. It is not a swap.";
  if (oracle && paySompi > 0n) {
    const spot = centsForSompi(paySompi, oracle);
    slipLabel = "Bank lock would invoice " + formatCents(spot) + " K Dollar for that tKAS at $" + Number(oracle).toFixed(4) + ".";
  }
  return {
    via: "put",
    kind: "put",
    pair: AMM_PAIR,
    paySompi: String(paySompi),
    payCents: String(payCents),
    receiveSompi: "0",
    receiveCents: "0",
    minted,
    payLabel,
    receiveLabel,
    fiatFace,
    slipLabel,
    lines: [
      "YOU PAY " + payLabel + ".",
      "YOU RECEIVE " + receiveLabel + ".",
      "FIAT FACE " + fiatFace,
      slipLabel,
      "Shorless DEX: this put mints pool shares.",
    ],
  };
}

/** YOU PAY pool shares. YOU RECEIVE stored tKAS + K Dollar. A take is not a swap. */
export function shorlessQuoteForTake(input = {}) {
  const shares = String(input.shares || "0");
  const receiveSompi = BigInt(input.sompi || input.receiveSompi || 0);
  const receiveCents = BigInt(input.cents || input.receiveCents || 0);
  const oracle = input.oracle == null || input.oracle === "" ? null : input.oracle;
  const payLabel = shares + " pool shares";
  const getParts = [];
  if (receiveSompi > 0n) getParts.push(formatTkas(receiveSompi) + " stored tKAS");
  if (receiveCents > 0n) getParts.push(formatCents(receiveCents) + " K Dollar");
  const receiveLabel = getParts.length ? getParts.join(" + ") : "nothing";
  const fiatFace = formatCents(receiveCents) + " EUR classroom (1:1 with K Dollar. Not FX. There is no real euro.)";
  let slipLabel = "A take burns shares. It is not a swap.";
  if (oracle && receiveSompi > 0n) {
    const spot = centsForSompi(receiveSompi, oracle);
    slipLabel = "Bank lock would invoice " + formatCents(spot) + " K Dollar for that tKAS at $" + Number(oracle).toFixed(4) + ".";
  }
  return {
    via: "take",
    kind: "take",
    pair: AMM_PAIR,
    paySompi: "0",
    payCents: "0",
    receiveSompi: String(receiveSompi),
    receiveCents: String(receiveCents),
    shares,
    payLabel,
    receiveLabel,
    fiatFace,
    slipLabel,
    lines: [
      "YOU PAY " + payLabel + ".",
      "YOU RECEIVE " + receiveLabel + ".",
      "FIAT FACE " + fiatFace,
      slipLabel,
      "Shorless DEX: this take burns pool shares.",
    ],
  };
}

/** YOU PAY tKAS or K Dollar. YOU RECEIVE the shop item. A spend is not a swap. */
export function shorlessQuoteForSpend(input = {}) {
  const paySompi = BigInt(input.sompi || input.paySompi || 0);
  const payCents = BigInt(input.cents || input.payCents || 0);
  const shop = String(input.shop || "shop");
  const sku = String(input.sku || "item");
  const oracle = input.oracle == null || input.oracle === "" ? null : input.oracle;
  const payParts = [];
  if (paySompi > 0n) payParts.push(formatTkas(paySompi) + " tKAS");
  if (payCents > 0n) payParts.push(formatCents(payCents) + " K Dollar");
  const payLabel = payParts.length ? payParts.join(" + ") : "nothing";
  const receiveLabel = sku + " at " + shop;
  const faceCents = payCents > 0n ? payCents : oracle && paySompi > 0n ? centsForSompi(paySompi, oracle) : 0n;
  const fiatFace = formatCents(faceCents) + " EUR classroom (1:1 with K Dollar. Not FX. There is no real euro.)";
  let slipLabel = "A shop spend is a ticket. It is not a swap.";
  if (oracle && payCents > 0n) {
    const spot = sompiForCents(payCents, oracle);
    slipLabel = "Bank lock would invoice " + formatTkas(spot) + " tKAS for that K Dollar at $" + Number(oracle).toFixed(4) + ".";
  } else if (oracle && paySompi > 0n) {
    const spot = centsForSompi(paySompi, oracle);
    slipLabel = "Bank lock would invoice " + formatCents(spot) + " K Dollar for that tKAS at $" + Number(oracle).toFixed(4) + ".";
  }
  return {
    via: "spend",
    kind: "spend",
    pair: AMM_PAIR,
    paySompi: String(paySompi),
    payCents: String(payCents),
    receiveSompi: "0",
    receiveCents: "0",
    shop,
    sku,
    payLabel,
    receiveLabel,
    fiatFace,
    slipLabel,
    lines: [
      "YOU PAY " + payLabel + ".",
      "YOU RECEIVE " + receiveLabel + ".",
      "FIAT FACE " + fiatFace,
      slipLabel,
      "Shorless DEX: this spend is a shop ticket, not a pool swap.",
    ],
  };
}

/** YOU PAY tKAS or K Dollar. YOU RECEIVE Paper Hall escrow. An open is not a swap. */
export function shorlessQuoteForOpen(input = {}) {
  const paySompi = BigInt(input.sompi || input.paySompi || 0);
  const payCents = BigInt(input.cents || input.payCents || 0);
  const paper = String(input.paper || input.ticker || "paper");
  const shares = String(input.shares || "1");
  const oracle = input.oracle == null || input.oracle === "" ? null : input.oracle;
  const payParts = [];
  if (paySompi > 0n) payParts.push(formatTkas(paySompi) + " tKAS");
  if (payCents > 0n) payParts.push(formatCents(payCents) + " K Dollar");
  const payLabel = payParts.length ? payParts.join(" + ") : "nothing";
  const receiveLabel = shares + " " + paper + " escrow";
  const faceCents = payCents > 0n ? payCents : oracle && paySompi > 0n ? centsForSompi(paySompi, oracle) : 0n;
  const fiatFace = formatCents(faceCents) + " EUR classroom (1:1 with K Dollar. Not FX. There is no real euro.)";
  let slipLabel = "Paper Hall open spends the purse for escrow. It is not a swap.";
  if (oracle && payCents > 0n) {
    const spot = sompiForCents(payCents, oracle);
    slipLabel = "Bank lock would invoice " + formatTkas(spot) + " tKAS for that K Dollar at $" + Number(oracle).toFixed(4) + ".";
  } else if (oracle && paySompi > 0n) {
    const spot = centsForSompi(paySompi, oracle);
    slipLabel = "Bank lock would invoice " + formatCents(spot) + " K Dollar for that tKAS at $" + Number(oracle).toFixed(4) + ".";
  }
  return {
    via: "open",
    kind: "open",
    pair: AMM_PAIR,
    paySompi: String(paySompi),
    payCents: String(payCents),
    receiveSompi: "0",
    receiveCents: "0",
    paper,
    shares,
    payLabel,
    receiveLabel,
    fiatFace,
    slipLabel,
    lines: [
      "YOU PAY " + payLabel + ".",
      "YOU RECEIVE " + receiveLabel + ".",
      "FIAT FACE " + fiatFace,
      slipLabel,
      "Shorless DEX: this open spends the purse for Paper Hall escrow.",
    ],
  };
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
  const pairs = listPairs(dex).map((pair) => ({
    id: pair.id,
    quote: pair.quote,
    base: pair.base,
    kind: pair.kind,
    num: pair.num,
    den: pair.den,
    quoteAmt: pair.kind === "amm" ? dex.sompi : pair.quoteAmt,
    baseAmt: pair.kind === "amm" ? dex.cents : pair.baseAmt,
    swaps: pair.swaps,
    reserveMoves: pair.reserveMoves,
    quoteName: sideName(pair.quote),
    baseName: sideName(pair.base),
  }));
  return {
    note: DEX_NOTE,
    sompi: dex.sompi,
    cents: dex.cents,
    shares: dex.shares,
    mine,
    holders: Object.keys(dex.holders).length,
    pair: AMM_PAIR,
    pairs,
  };
}
