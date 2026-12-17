import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { feeReserveFor, isMatureEntry, rpcConnectPlan, selectCovering, spareFeeCoin, splitSendMessage } from "./pay.mjs";

describe("faucet coinbase maturity", () => {
  it("spends ordinary coins and waits out fresh mining rewards", () => {
    const tip = 580312944n;
    assert.equal(isMatureEntry({ isCoinbase: false, blockDaaScore: tip }, tip), true);
    assert.equal(isMatureEntry({ isCoinbase: true, blockDaaScore: tip - 925n }, tip), false);
    assert.equal(isMatureEntry({ isCoinbase: true, blockDaaScore: tip - 1000n }, tip), true);
  });
});

describe("a tab lock does not park the covering coin as the fee spare", () => {
  it("keeps a 1M tKAS coin when the 87x reserve is larger than the dust", () => {
    const sompi = (tkas) => BigInt(Math.round(tkas * 1e8));
    const coins = [
      { amount: sompi(1_000_000) },
      { amount: sompi(1.771677) },
      { amount: sompi(1.186731) },
      { amount: sompi(0.43635898) },
      { amount: sompi(0.43584055) },
      { amount: sompi(0.43486514) },
      { amount: sompi(0.43036347) },
      { amount: sompi(0.41898742) },
      { amount: sompi(0.2) },
      { amount: sompi(0.19444833) },
    ];
    const want = sompi(1);
    const feeReserve = 8700n * 250_000n;
    const kept = spareFeeCoin(coins, want, feeReserve, 80, 40);
    assert.equal(kept[0].amount, coins[0].amount);
    const plan = selectCovering(kept.map((row) => row.amount), want, feeReserve, 80, 40);
    assert.equal(plan.ok, true);
    const parked = coins.filter((_, index) => index !== 0);
    const lost = selectCovering(parked.map((row) => row.amount), want, feeReserve, 80, 40);
    assert.equal(lost.ok, false);
    assert.match(splitSendMessage(1n, 0n), /This wallet holds/);
  });

  it("caps the 87x reserve so a 5.51 tKAS tab can still lock 1 tKAS", () => {
    const sompi = (tkas) => BigInt(Math.round(tkas * 1e8));
    const have = sompi(5.50927189);
    const want = sompi(1);
    const fee = feeReserveFor(8700, have, want);
    assert.equal(fee, sompi(2));
    assert.equal(feeReserveFor(8700), sompi(2));
    assert.equal(feeReserveFor(100), sompi(0.5));
    const coins = [{ amount: have }];
    const plan = selectCovering(coins.map((row) => row.amount), want, fee, 80, 40);
    assert.equal(plan.ok, true);
    const old = selectCovering(coins.map((row) => row.amount), want, 8700n * 250_000n, 80, 40);
    assert.equal(old.ok, false);
  });
});

describe("a tKAS send skips a dead local node", () => {
  it("uses a public node after the desk node has missed", () => {
    assert.equal(rpcConnectPlan(1_000, 5_000), "public");
    assert.equal(rpcConnectPlan(6_000, 5_000), "local");
    const source = readFileSync(new URL("./pay.mjs", import.meta.url), "utf8");
    assert.match(source, /LOCAL_WAIT_MS = 1500/);
    assert.match(source, /FEE_WAIT_MS = 400/);
    assert.match(source, /keptPayRpc/);
    assert.match(source, /borrowPayRpc/);
    assert.match(source, /spare && !drain/);
    assert.match(source, /spareFeeCoin/);
    assert.doesNotMatch(source, /RPC_URL, 2500/);
    assert.doesNotMatch(source, /getFeeEstimate\(\{\}\), 8000/);
  });
});
