import assert from "node:assert/strict";
import test from "node:test";
import { closeChain, extractPayment, fetchBalance, fetchKoni, fetchPrice } from "./chain.mjs";
import { RESERVE } from "./money.mjs";

const COINBASE_SUB = "0100000000000000000000000000000000000000";

test("Testnet-14 balance and the live price both answer", async () => {
  const [price, balance] = await Promise.all([fetchPrice(fetch), fetchBalance(RESERVE, fetch)]);
  assert.ok(price > 0 && price < 100, String(price));
  assert.ok(balance > 0n, balance.toString());
});

test("a miner coinbase cannot be claimed as a shop payment", async () => {
  const tip = await fetchKoni(fetch);
  assert.equal(tip.network, "testnet-14");
  assert.match(String(tip.blue || ""), /^\d+$/);
  const id = tip.reward && tip.reward.id;
  if (!id) return;
  const tx = {
    transaction_id: id,
    subnetwork_id: COINBASE_SUB,
    is_accepted: true,
    inputs: [{ previous_outpoint_address: RESERVE }],
    outputs: [{ script_public_key_address: RESERVE, amount: "1" }],
  };
  assert.throws(() => extractPayment(tx, { from: RESERVE, to: RESERVE, need: 1n }), /coinbase/);
});

test.after(async () => {
  await closeChain();
});
