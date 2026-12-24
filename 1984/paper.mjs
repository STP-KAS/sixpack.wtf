/** Paper Hall. Testnet-10 classroom paper. Not a security. */

export const ARGENT_PIN = "a7675a3203608b3c0220f287f82ce49503399fa9";
export const ARGENT_APP = "PaperHall";
export const OTS_CHAIN = "d04d0fd9e954c4d781154c7406402d7db5a502c3";
export const CAP_NUM = 5n;
export const CAP_DEN = 4n;

export const PAPERS = Object.freeze([
  { id: "tesla", ticker: "TESLA", name: "Tesla paper", cents: 25 },
  { id: "spacex", ticker: "SPACEX", name: "SpaceX paper", cents: 40 },
  { id: "nvidia", ticker: "NVIDIA", name: "Nvidia paper", cents: 15 },
  { id: "keyence", ticker: "KEYENCE", name: "Keyence paper", cents: 30 },
]);

/** Old classroom ids stay spendable. HASH/TOC → TESLA, DAG → SPACEX, POW/BPS → NVIDIA. */
export const PAPER_ALIASES = Object.freeze({
  hash: "tesla",
  toc: "tesla",
  dag: "spacex",
  pow: "nvidia",
  bps: "nvidia",
});

export const PAPER_NOTE =
  "Testnet paper. Not a security. Not a company share. Not Kaspa core. Classroom tickers TESLA, SPACEX, NVIDIA, KEYENCE. Buy, hold, and sell only. No perpetuals. Argent Floor quotes and opens an escrow Paper; fill turns that escrow into a live share.";

const ESCROW = 1;
const SHARE = 2;

function clone(state) {
  return structuredClone(state);
}

function bi(value) {
  return BigInt(value || 0);
}

export function paperById(id) {
  const key = String(id || "").toLowerCase();
  const canon = PAPER_ALIASES[key] || key;
  return PAPERS.find((row) => row.id === canon) || null;
}

export function paperCanon(id) {
  const row = paperById(id);
  return row ? row.id : String(id || "").toLowerCase();
}

function addField(obj, from, to) {
  if (!obj || obj[from] == null || from === to) return;
  obj[to] = String(bi(obj[to] || 0) + bi(obj[from] || 0));
  delete obj[from];
}

function migratePaperBook(book) {
  for (const [from, to] of Object.entries(PAPER_ALIASES)) {
    if (book.quotes && book.quotes[from]) {
      if (!book.quotes[to]) book.quotes[to] = book.quotes[from];
      delete book.quotes[from];
    }
    if (book.supply) addField(book.supply, from, to);
  }
  for (const bag of Object.values(book.holdings || {})) {
    for (const [from, to] of Object.entries(PAPER_ALIASES)) addField(bag, from, to);
  }
  for (const row of Object.values(book.escrows || {})) {
    const mapped = PAPER_ALIASES[String(row.paper || "").toLowerCase()];
    if (mapped) row.paper = mapped;
  }
}

function bookOf(state) {
  if (!state.paper || typeof state.paper !== "object") {
    state.paper = { quotes: {}, holdings: {}, escrows: {}, seq: "0", supply: {} };
  }
  migratePaperBook(state.paper);
  for (const row of PAPERS) {
    if (!state.paper.quotes[row.id]) state.paper.quotes[row.id] = { cents: String(row.cents), seq: "0" };
    if (state.paper.supply[row.id] == null) state.paper.supply[row.id] = "0";
  }
  return state.paper;
}

export function ensurePaper(state) {
  bookOf(state);
  return state;
}

function held(state, address) {
  const key = String(address || "").toLowerCase();
  const book = bookOf(state);
  if (!book.holdings[key]) {
    const bag = { address };
    for (const row of PAPERS) bag[row.id] = "0";
    book.holdings[key] = bag;
  }
  return book.holdings[key];
}

export function quoteCents(state, id) {
  const row = paperById(id);
  if (!row) throw new Error("That paper is not on this floor.");
  const book = bookOf(state);
  const quote = book.quotes[row.id];
  return bi(quote && quote.cents != null ? quote.cents : row.cents);
}

export function paperHolding(state, address) {
  const key = String(address || "").toLowerCase();
  const bag = state && state.paper && state.paper.holdings && state.paper.holdings[key];
  const paper = {};
  for (const row of PAPERS) paper[row.id] = String((bag && bag[row.id]) || "0");
  return { paper };
}

export function publicPaper(state) {
  const book = bookOf(state || {});
  return {
    ok: true,
    network: "testnet-10",
    argent: {
      pin: ARGENT_PIN,
      app: ARGENT_APP,
      ots: OTS_CHAIN,
      source: "1984/covenant/paper/paper.ag",
      oracle: true,
      quote: "checkSig",
      open: "checkSig",
      fill: "checkSig",
      cancel: "checkSig",
      transfer: "checkSig",
      redeem: "checkSig",
    },
    note: PAPER_NOTE,
    papers: PAPERS.map((row) => ({
      id: row.id,
      ticker: row.ticker,
      name: row.name,
      cents: String(quoteCents(state || {}, row.id)),
      seq: String((book.quotes[row.id] && book.quotes[row.id].seq) || "0"),
      supply: String(book.supply[row.id] || "0"),
    })),
    escrows: Object.values(book.escrows || {})
      .filter((row) => Number(row.live) === ESCROW)
      .map((row) => ({
        id: String(row.id),
        paper: row.paper,
        ticker: (paperById(row.paper) && paperById(row.paper).ticker) || row.paper,
        shares: String(row.shares),
        cents: String(row.cents),
        rail: row.rail,
        live: ESCROW,
        address: row.address,
      })),
    filled: Object.values(book.escrows || {}).filter((row) => Number(row.live) === SHARE).length,
  };
}

export function stepQuote(state, input) {
  const row = paperById(input.paper);
  if (!row) throw new Error("That paper is not on this floor.");
  const nextCents = bi(input.cents);
  if (nextCents <= 0n) throw new Error("The quote has to be above zero.");
  const next = clone(state);
  const book = bookOf(next);
  const now = quoteCents(next, row.id);
  if (now <= 0n) throw new Error("The floor has no quote.");
  if (nextCents * CAP_DEN > now * CAP_NUM) throw new Error("That quote steps more than 25 percent.");
  if (now * CAP_DEN > nextCents * CAP_NUM) throw new Error("That quote steps more than 25 percent.");
  const seq = bi(book.quotes[row.id].seq) + 1n;
  book.quotes[row.id] = { cents: String(nextCents), seq: String(seq) };
  return { state: next, result: { ok: true, paper: row.id, cents: String(nextCents), seq: String(seq) } };
}

export function creditShares(state, address, paperId, shares) {
  const row = paperById(paperId);
  if (!row) throw new Error("That paper is not on this floor.");
  const n = bi(shares);
  if (n <= 0n) throw new Error("Type a share count above zero.");
  const bag = held(state, address);
  bag[row.id] = String(bi(bag[row.id]) + n);
  const book = bookOf(state);
  book.supply[row.id] = String(bi(book.supply[row.id]) + n);
  return n;
}

export function debitShares(state, address, paperId, shares) {
  const row = paperById(paperId);
  if (!row) throw new Error("That paper is not on this floor.");
  const n = bi(shares);
  if (n <= 0n) throw new Error("Type a share count above zero.");
  const bag = held(state, address);
  const have = bi(bag[row.id]);
  if (have < n) throw new Error("Not enough " + row.ticker + " paper.");
  bag[row.id] = String(have - n);
  const book = bookOf(state);
  book.supply[row.id] = String(bi(book.supply[row.id]) - n);
  return n;
}

export function recordFill(state, input) {
  const book = bookOf(state);
  book.seq = String(bi(book.seq) + 1n);
  const id = book.seq;
  book.escrows[id] = {
    id,
    address: input.address,
    paper: input.paper,
    shares: String(input.shares),
    cents: String(input.cents),
    rail: input.rail,
    live: SHARE,
    serial: id,
  };
  return id;
}

export function recordOpen(state, input) {
  const book = bookOf(state);
  book.seq = String(bi(book.seq) + 1n);
  const id = book.seq;
  book.escrows[id] = {
    id,
    address: input.address,
    paper: input.paper,
    shares: String(input.shares),
    cents: String(input.cents),
    rail: input.rail,
    live: ESCROW,
    serial: id,
    ownerId: input.ownerId || "",
  };
  return id;
}

export function escrowById(state, id) {
  const book = bookOf(state);
  return book.escrows[String(id)] || null;
}

export function fillOpen(state, id, address) {
  const row = escrowById(state, id);
  if (!row) throw new Error("That escrow is not on this floor.");
  if (String(row.address).toLowerCase() !== String(address).toLowerCase()) {
    throw new Error("That escrow is not yours.");
  }
  if (Number(row.live) !== ESCROW) throw new Error("That paper is already a live share.");
  row.live = SHARE;
  creditShares(state, address, row.paper, row.shares);
  return row;
}

export function cancelOpen(state, id, address) {
  const row = escrowById(state, id);
  if (!row) throw new Error("That escrow is not on this floor.");
  if (String(row.address).toLowerCase() !== String(address).toLowerCase()) {
    throw new Error("That escrow is not yours.");
  }
  if (Number(row.live) !== ESCROW) throw new Error("A live share is redeemed, not cancelled.");
  const book = bookOf(state);
  delete book.escrows[String(id)];
  return row;
}

export function redeemFilled(state, id, address) {
  const row = escrowById(state, id);
  if (!row) throw new Error("That paper is not on this floor.");
  if (String(row.address).toLowerCase() !== String(address).toLowerCase()) {
    throw new Error("That paper is not yours.");
  }
  if (Number(row.live) !== SHARE) throw new Error("An escrow is cancelled, not redeemed.");
  debitShares(state, address, row.paper, row.shares);
  const book = bookOf(state);
  delete book.escrows[String(id)];
  return row;
}

export function redeemShares(state, address, paperId, shares) {
  const n = debitShares(state, address, paperId, shares);
  const book = bookOf(state);
  let left = n;
  for (const id of Object.keys(book.escrows || {})) {
    if (left <= 0n) break;
    const row = book.escrows[id];
    if (Number(row.live) !== SHARE) continue;
    if (String(row.address).toLowerCase() !== String(address).toLowerCase()) continue;
    if (String(row.paper) !== String(paperId)) continue;
    const have = bi(row.shares);
    if (have <= left) {
      delete book.escrows[id];
      left -= have;
    } else {
      const unit = have > 0n ? bi(row.cents) / have : 0n;
      row.shares = String(have - left);
      row.cents = String(unit * (have - left));
      left = 0n;
    }
  }
  pruneOrphanShares(state);
  return n;
}

export function filledShareCount(state) {
  return Object.values(bookOf(state).escrows || {}).filter((row) => Number(row.live) === SHARE).length;
}

export function moveFilledEscrows(state, from, to, paperId, shares) {
  const n = bi(shares);
  if (n <= 0n) throw new Error("Type a share count above zero.");
  const fromKey = String(from || "").toLowerCase();
  const toKey = String(to || "");
  const book = bookOf(state);
  let left = n;
  for (const id of Object.keys(book.escrows || {})) {
    if (left <= 0n) break;
    const row = book.escrows[id];
    if (Number(row.live) !== SHARE) continue;
    if (String(row.address).toLowerCase() !== fromKey) continue;
    if (String(row.paper) !== String(paperId)) continue;
    const have = bi(row.shares);
    const unit = have > 0n ? bi(row.cents) / have : 0n;
    if (have <= left) {
      row.address = toKey;
      left -= have;
    } else {
      row.shares = String(have - left);
      row.cents = String(unit * (have - left));
      book.seq = String(bi(book.seq) + 1n);
      const nid = book.seq;
      book.escrows[nid] = {
        id: nid,
        address: toKey,
        paper: row.paper,
        shares: String(left),
        cents: String(unit * left),
        rail: row.rail,
        live: SHARE,
        serial: nid,
      };
      left = 0n;
    }
  }
  return n - left;
}

export function pruneOrphanShares(state) {
  const book = bookOf(state);
  let n = 0;
  for (const id of Object.keys(book.escrows || {})) {
    const row = book.escrows[id];
    if (Number(row.live) !== SHARE) continue;
    const bag = held(state, row.address);
    if (bi(bag[row.paper]) <= 0n) {
      delete book.escrows[id];
      n += 1;
    }
  }
  return n;
}
