import assert from "node:assert/strict";
import test from "node:test";
import { isqrt, mintedShares, publicDex, quoteBuy, quoteTake } from "./dex-pool.mjs";
import {
  applyDexBuy,
  applyDexPut,
  applyDexTake,
  applyDexTransfer,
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
  const txid = "ab".repeat(32);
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
        return {
          ok: true,
          status: 200,
          json: async () => ({
            subnetwork_id: "0000000000000000000000000000000000000000",
            transaction_id: txid,
            is_accepted: true,
            inputs: [{ previous_outpoint_address: A, previous_outpoint_amount: 20n * SOMPI }],
            outputs: [{ script_public_key_address: "kaspatest:qzffl5xy9np46gkttyuftqnv2w04pr8g3wsp7c3vv8se3txtelx6q7c0v0ldx", amount: 20n * SOMPI }],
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
      async pay() {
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
});
