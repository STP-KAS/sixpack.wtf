import assert from "node:assert/strict";
import test from "node:test";
import {
  AMM_PAIR,
  describeSwap,
  isqrt,
  mintedShares,
  publicDex,
  quoteBuy,
  quotePayForOut,
  quoteRatioOut,
  quoteRatioPay,
  quoteTake,
  shorlessQuoteForConvert,
  shorlessQuoteForOpen,
  shorlessQuoteForPut,
  shorlessQuoteForSpend,
  shorlessQuoteForTake,
} from "./dex-pool.mjs";
import {
  applyDexBuy,
  applyDexMoveReserve,
  applyDexPairPut,
  applyDexPairSwap,
  applyDexPut,
  applyDexRegister,
  applyDexTake,
  applyDexTransfer,
  applyFiatSwap,
  applyPractice,
  freshState,
} from "./ledger.mjs";
import { create1984Service } from "./service.mjs";

const A = "kaspatest:qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq";
const B = "kaspatest:qpppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppp";
const NOW = Date.UTC(2026, 11, 16);
const SOMPI = 100_000_000n;

function pay(sompi, n = 1) {
  return {
    txid: n.toString(16).padStart(64, "a"),
    paid: BigInt(sompi),
  };
}

test("integer square root matches the first Uniswap mint", () => {
  assert.equal(isqrt(0n), 0n);
  assert.equal(isqrt(1n), 1n);
  assert.equal(isqrt(4n), 2n);
  assert.equal(isqrt(20n * SOMPI * 2000n), 2000000n);
});

test("the first put needs both sides, then you can add one side", () => {
  const empty = { sompi: "0", cents: "0", shares: "0", holders: {} };
  assert.throws(() => mintedShares(empty, 20n * SOMPI, 0n), /first put needs tKAS and K Dollar/);
  const minted = mintedShares(empty, 20n * SOMPI, 2000n);
  assert.equal(minted, 2000000n);
  const live = { sompi: String(20n * SOMPI), cents: "2000", shares: String(minted), holders: {} };
  const more = mintedShares(live, 5n * SOMPI, 0n);
  assert.equal(more, 500000n);
});

test("a buy of K Dollar takes tKAS and returns cents from the constant product", () => {
  const out = quoteBuy(20n * SOMPI, 2000n, 1n * SOMPI);
  assert.equal(out, 95n);
  const back = quoteBuy(2000n + 95n, 20n * SOMPI + 1n * SOMPI, 95n);
  assert.ok(back < 1n * SOMPI);
});

test("want 5.00 K Dollar names the exact tKAS cost so receive meets the want", () => {
  const x = 20n * SOMPI;
  const y = 2000n;
  const want = 500n;
  const dx = quotePayForOut(x, y, want);
  assert.equal(dx, (want * x + (y - want) - 1n) / (y - want));
  const got = quoteBuy(x, y, dx);
  assert.ok(got >= want);
  assert.throws(() => quotePayForOut(x, y, 2000n), /cannot fill that amount/);
  const quote = describeSwap({
    dex: { sompi: String(x), cents: String(y) },
    from: "kas",
    to: "poc",
    wantCents: want,
    oracle: 0.0216,
  });
  assert.match(quote.payLabel, /tKAS/);
  assert.match(quote.receiveLabel, /K Dollar/);
  assert.match(quote.fiatFace, /EUR classroom/);
  assert.ok(quote.lines.some((line) => line.startsWith("YOU PAY ")));
  assert.ok(quote.lines.some((line) => line.startsWith("YOU RECEIVE ")));
  assert.equal(BigInt(quote.paySompi), dx);
  assert.ok(BigInt(quote.receiveCents) >= want);
});

test("classroom euro is 1:1 with K Dollar and near instant", () => {
  const quote = describeSwap({
    dex: { sompi: "0", cents: "0" },
    from: "poc",
    to: "fiat",
    payCents: 500n,
  });
  assert.equal(quote.payCents, "500");
  assert.equal(quote.receiveCents, "500");
  assert.equal(quote.instant, true);
  assert.match(quote.chainFee, /No chain fee/);
  let state = applyPractice(freshState(), { address: A }, NOW).state;
  const before = BigInt(state.accounts[A.toLowerCase()].poc);
  const swapped = applyFiatSwap(state, { address: A, from: "poc", to: "fiat", cents: 100n }, NOW);
  assert.equal(swapped.result.account.fiat, "100");
  assert.equal(swapped.result.account.poc, String(before - 100n));
  const back = applyFiatSwap(swapped.state, { address: A, from: "fiat", to: "poc", cents: 100n }, NOW);
  assert.equal(back.result.account.fiat, "0");
  assert.equal(back.result.account.poc, String(before));
  assert.equal(back.result.instant, true);
});

test("guests put, buy K Dollar, transfer shares, and take", () => {
  let state = applyPractice(freshState(), { address: A }, NOW).state;
  state = applyDexPut(state, { address: A, payment: pay(20n * SOMPI, 1), cents: 2000n }, NOW).state;
  const dex = publicDex(state, A);
  assert.equal(dex.sompi, String(20n * SOMPI));
  assert.equal(dex.cents, "2000");
  assert.equal(dex.mine, "2000000");
  const bought = applyDexBuy(state, { address: A, from: "kas", to: "poc", payment: pay(1n * SOMPI, 2) }, NOW);
  assert.equal(bought.result.out, "95");
  assert.equal(bought.result.account.poc, "95");
  state = bought.state;
  const moved = applyDexTransfer(state, { address: A, to: B, kind: "shares", shares: "500000" }, NOW);
  assert.equal(moved.result.dex.mine, "1500000");
  assert.equal(moved.result.to.poolShares, "500000");
  state = moved.state;
  const taken = applyDexTake(state, { address: A, shares: "1500000" }, NOW);
  assert.equal(taken.result.account.poolShares, "0");
  assert.ok(BigInt(taken.result.sompi) > 0n);
  assert.ok(BigInt(taken.result.cents) > 0n);
  assert.ok(BigInt(taken.result.account.poolKas) > 0n);
});

test("buying Kaspa stores tKAS on the address and transferring it moves the sleeve", () => {
  let state = applyPractice(freshState(), { address: A }, NOW).state;
  state = applyDexPut(state, { address: A, payment: pay(20n * SOMPI, 1), cents: 1000n }, NOW).state;
  const bought = applyDexBuy(state, { address: A, from: "poc", to: "kas", cents: 100n }, NOW);
  assert.ok(BigInt(bought.result.out) > 0n);
  assert.equal(bought.result.account.poolKas, bought.result.out);
  state = bought.state;
  const sent = applyDexTransfer(state, { address: A, to: B, kind: "kas", sompi: bought.result.out }, NOW);
  assert.equal(sent.result.account.poolKas, "0");
  assert.equal(sent.result.to.poolKas, bought.result.out);
});

test("the guest pool routes put both sides then buy K Dollar", async () => {
  let state = null;
  const pays = [];
  const svc = create1984Service({
    squareOpen: true,
    load: () => state || freshState(),
    save: (next) => {
      state = next;
    },
    fetch: async (url) => {
      const u = String(url);
      if (u.includes("info/price")) return { ok: true, json: async () => ({ price: 0.05 }) };
      if (u.includes("/transactions/")) {
        const id = (u.split("/transactions/")[1] || "").split("?")[0] || (pays[pays.length - 1] && pays[pays.length - 1].txid);
        const row = pays.find((p) => p.txid === id) || pays[pays.length - 1] || { txid: id, sompi: 20n * SOMPI };
        return {
          ok: true,
          status: 200,
          json: async () => ({
            subnetwork_id: "0000000000000000000000000000000000000000",
            transaction_id: row.txid,
            is_accepted: true,
            inputs: [{ previous_outpoint_address: A, previous_outpoint_amount: row.sompi }],
            outputs: [{ script_public_key_address: "kaspatest:qzffl5xy9np46gkttyuftqnv2w04pr8g3wsp7c3vv8se3txtelx6q7c0v0ldx", amount: row.sompi }],
          }),
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    },
    now: () => NOW,
    txTries: 1,
    guests: {
      async sessionKey({ token, address }) {
        if (token !== "good" || address !== A) throw new Error("This test tab does not match that address.");
        return { key: "22".repeat(32), address };
      },
      async pay({ sompi }) {
        const txid = (pays.length + 10).toString(16).padStart(64, "ab");
        pays.push({ txid, sompi: BigInt(sompi) });
        return { txid };
      },
    },
  });
  const post = (pathname, body) =>
    svc.handle({
      method: "POST",
      pathname,
      query: new URLSearchParams(),
      body: { address: A, network: "testnet-10", token: "good", ...body },
      ip: "127.0.0.1",
    });
  const purse = await post("/api/1984/practice", {});
  assert.equal(purse.status, 200);
  const put = await post("/api/1984/guest/pool/put", { kas: "20", dollar: "20.00" });
  assert.equal(put.status, 200, put.body && put.body.error);
  assert.equal(put.body.ok, true);
  assert.ok(BigInt(put.body.minted) > 0n);
  assert.ok(put.body.shorless);
  assert.equal(put.body.shorless.via, "put");
  assert.match(put.body.shorless.payLabel, /tKAS/);
  assert.match(put.body.shorless.receiveLabel, /pool shares/);
  const got = await svc.handle({
    method: "GET",
    pathname: "/api/1984/pool",
    query: new URLSearchParams("address=" + A),
    body: {},
    ip: "127.0.0.1",
  });
  assert.equal(got.status, 200);
  assert.equal(got.body.sompi, String(20n * SOMPI));
  assert.equal(got.body.cents, "2000");
  const quoted = await svc.handle({
    method: "GET",
    pathname: "/api/1984/pool/quote",
    query: new URLSearchParams("from=kas&to=poc&want=5.00"),
    body: {},
    ip: "127.0.0.1",
  });
  assert.equal(quoted.status, 200, quoted.body && quoted.body.error);
  assert.match(quoted.body.payLabel, /tKAS/);
  assert.match(quoted.body.receiveLabel, /K Dollar/);
  assert.ok(BigInt(quoted.body.receiveCents) >= 500n);
  const wanted = await post("/api/1984/guest/pool/buy", { from: "kas", to: "poc", want: "5.00" });
  assert.equal(wanted.status, 200, wanted.body && wanted.body.error);
  assert.ok(BigInt(wanted.body.out) >= 500n);
  assert.ok(wanted.body.quote && wanted.body.quote.payLabel);
  const pair = await Promise.all([
    post("/api/1984/guest/pool/buy", { from: "kas", to: "poc", want: "1.00" }),
    post("/api/1984/guest/pool/buy", { from: "kas", to: "poc", want: "1.00" }),
  ]);
  for (const row of pair) {
    assert.equal(row.status, 200, row.body && row.body.error);
    assert.ok(BigInt(row.body.out) >= 100n);
  }
  const fiat = await post("/api/1984/guest/pool/buy", { from: "poc", to: "fiat", dollar: "1.00" });
  assert.equal(fiat.status, 200, fiat.body && fiat.body.error);
  assert.equal(fiat.body.account.fiat, "100");
  assert.equal(fiat.body.instant, true);
  const registered = await post("/api/1984/guest/pool/register", {
    quote: "kas",
    base: "fiat",
    quoteAmt: "10",
    baseAmt: "1.00",
  });
  assert.equal(registered.status, 200, registered.body && registered.body.error);
  assert.equal(registered.body.pair.id, "kas-fiat");
  assert.equal(registered.body.pair.kind, "ratio");
  const funded = await post("/api/1984/guest/pool/pair-put", {
    pair: "kas-fiat",
    quoteAmt: "20",
    baseAmt: "1.00",
  });
  assert.equal(funded.status, 200, funded.body && funded.body.error);
  const ratioQuote = await svc.handle({
    method: "GET",
    pathname: "/api/1984/pool/quote",
    query: new URLSearchParams("pair=kas-fiat&from=kas&to=fiat&want=0.50"),
    body: {},
    ip: "127.0.0.1",
  });
  assert.equal(ratioQuote.status, 200, ratioQuote.body && ratioQuote.body.error);
  assert.equal(ratioQuote.body.paySompi, String(5n * SOMPI));
  assert.equal(ratioQuote.body.receiveCents, "50");
  const ratioBuy = await post("/api/1984/guest/pool/buy", {
    pair: "kas-fiat",
    from: "kas",
    to: "fiat",
    want: "0.50",
  });
  assert.equal(ratioBuy.status, 200, ratioBuy.body && ratioBuy.body.error);
  assert.equal(ratioBuy.body.out, "50");
  const moved = await post("/api/1984/guest/pool/move", {
    from: "kas-fiat",
    to: AMM_PAIR,
    asset: "kas",
    amount: "5",
  });
  assert.equal(moved.status, 200, moved.body && moved.body.error);
  assert.ok(moved.body.from);
  assert.ok(moved.body.to);
});

test("Sutton DexPair ratio is whole-lot exact and partial fills still meet the want", () => {
  const num = 10n * SOMPI;
  const den = 100n;
  assert.equal(quoteRatioOut(50n * SOMPI, num, den), 500n);
  assert.equal(quoteRatioPay(500n, num, den), 50n * SOMPI);
  assert.equal(quoteRatioOut(10n * SOMPI, num, den), 100n);
  let state = applyPractice(freshState(), { address: A }, NOW).state;
  state = applyFiatSwap(state, { address: A, from: "poc", to: "fiat", cents: 1000n }, NOW).state;
  const registered = applyDexRegister(state, { address: A, quote: "kas", base: "fiat", num, den }, NOW);
  assert.equal(registered.result.pair.id, "kas-fiat");
  state = registered.state;
  state = applyDexPairPut(
    state,
    { address: A, pair: "kas-fiat", payment: pay(100n * SOMPI, 3), storedSompi: 0n, baseAmt: 1000n, prepaidBase: 1000n },
    NOW
  ).state;
  const quote = describeSwap({
    dex: publicDex(state, A),
    pair: "kas-fiat",
    from: "kas",
    to: "fiat",
    wantCents: 500n,
  });
  assert.equal(quote.paySompi, String(50n * SOMPI));
  assert.equal(quote.receiveCents, "500");
  const swapped = applyDexPairSwap(
    state,
    { address: A, pair: "kas-fiat", from: "kas", to: "fiat", wantBase: 500n, payment: pay(50n * SOMPI, 4) },
    NOW
  );
  assert.equal(swapped.result.out, "500");
  state = swapped.state;
  const moved = applyDexMoveReserve(
    state,
    { address: A, from: "kas-fiat", to: AMM_PAIR, asset: "kas", amount: 10n * SOMPI },
    NOW
  );
  assert.equal(moved.result.from.id, "kas-fiat");
  assert.equal(BigInt(moved.result.dex.sompi), 10n * SOMPI);
});

test("a convert quote uses the live-price invoice and compares the AMM when the pool is filled", () => {
  const empty = shorlessQuoteForConvert({
    state: { dex: { sompi: "0", cents: "0" } },
    sompi: 20n * SOMPI,
    oracle: 0.0215,
  });
  assert.equal(empty.via, "oracle");
  assert.equal(empty.kind, "invoice");
  assert.equal(empty.emptyPool, true);
  assert.match(empty.payLabel, /tKAS/);
  assert.match(empty.receiveLabel, /K Dollar/);
  assert.ok(empty.lines.some((line) => line.startsWith("YOU PAY ")));
  assert.ok(empty.lines.some((line) => line.startsWith("YOU RECEIVE ")));
  assert.ok(BigInt(empty.receiveCents) > 0n);
  const filled = shorlessQuoteForConvert({
    dex: { sompi: String(20n * SOMPI), cents: "2000" },
    sompi: 1n * SOMPI,
    oracle: 0.0216,
  });
  assert.equal(filled.via, "oracle");
  assert.equal(filled.kind, "invoice");
  assert.ok(BigInt(filled.receiveCents) > 0n);
  assert.notEqual(filled.receiveCents, "95");
  assert.equal(filled.amm.via, "amm");
  assert.equal(filled.amm.receiveCents, "95");
  assert.match(filled.payLabel, /tKAS/);
  assert.match(filled.receiveLabel, /K Dollar/);
  assert.ok(filled.lines.some((line) => /Shorless AMM would give/.test(line)));
});

test("a pool put and take quote YOU PAY and YOU RECEIVE shares", () => {
  const put = shorlessQuoteForPut({
    sompi: 20n * SOMPI,
    cents: 2000n,
    minted: "2000000",
    oracle: 0.0215,
  });
  assert.equal(put.via, "put");
  assert.equal(put.kind, "put");
  assert.match(put.payLabel, /tKAS/);
  assert.match(put.payLabel, /K Dollar/);
  assert.match(put.receiveLabel, /pool shares/);
  assert.ok(put.lines.some((line) => line.startsWith("YOU PAY ")));
  assert.ok(put.lines.some((line) => line.startsWith("YOU RECEIVE ")));
  const take = shorlessQuoteForTake({
    shares: "2000000",
    sompi: 20n * SOMPI,
    cents: 2000n,
    oracle: 0.0215,
  });
  assert.equal(take.via, "take");
  assert.equal(take.kind, "take");
  assert.match(take.payLabel, /pool shares/);
  assert.match(take.receiveLabel, /tKAS/);
  assert.match(take.receiveLabel, /K Dollar/);
});

test("a shop spend and Paper Hall open quote YOU PAY and YOU RECEIVE the ticket", () => {
  const spend = shorlessQuoteForSpend({
    cents: 10n,
    shop: "cafe",
    sku: "water",
    oracle: 0.0215,
  });
  assert.equal(spend.via, "spend");
  assert.equal(spend.kind, "spend");
  assert.match(spend.payLabel, /K Dollar/);
  assert.match(spend.receiveLabel, /water at cafe/);
  assert.ok(spend.lines.some((line) => line.startsWith("YOU PAY ")));
  assert.ok(spend.lines.some((line) => /shop ticket/.test(line)));
  const opened = shorlessQuoteForOpen({
    cents: 25n,
    paper: "TESLA",
    shares: "1",
    oracle: 0.0215,
  });
  assert.equal(opened.via, "open");
  assert.equal(opened.kind, "open");
  assert.match(opened.payLabel, /K Dollar/);
  assert.match(opened.receiveLabel, /1 TESLA escrow/);
  assert.ok(opened.lines.some((line) => /Paper Hall escrow/.test(line)));
});
