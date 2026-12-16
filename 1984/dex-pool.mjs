/** Classroom incremental DEX. tKAS and K Dollar sit in one pool.
 * Constant product. Highly theoretical. Not a market. Not Kaspa Dollar.
 * There is no real dollar.
 */

export const DEX_NOTE =
  "Classroom pool. tKAS and K Dollar sit in this book. You can put, buy either side, transfer shares, and take them back. Constant product. Not a market. Not Kaspa Dollar. There is no real dollar.";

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
