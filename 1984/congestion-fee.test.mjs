import assert from "node:assert/strict";
import test from "node:test";
import {
  ABSOLUTE_FEE_SOMPI,
  COVENANT_SIGOPS,
  agreeNodes,
  feeWithinCap,
  mempoolFull,
  replacementRefused,
  scriptUnitsForSigops,
  squarePlan,
  waterBase,
  waterCap,
  waterPlan,
  waterScriptPriority,
} from "./congestion-fee.mjs";

test("three signature operations cover the measured SquarePeg script", () => {
  assert.equal(scriptUnitsForSigops(1), 109_999);
  assert.equal(scriptUnitsForSigops(2), 209_999);
  assert.ok(scriptUnitsForSigops(COVENANT_SIGOPS) >= 206_707);
  assert.equal(COVENANT_SIGOPS, 3);
});

test("two calm nodes keep the 87x ordinary rate", () => {
  const agreed = agreeNodes(
    [
      { normal: 100, priority: 100, mempool: 10 },
      { normal: 100, priority: 120, mempool: 12 },
    ],
    100
  );
  assert.equal(agreed.outlier, false);
  assert.equal(agreed.normal, 100);
  const plan = squarePlan(agreed, 0);
  assert.equal(plan.rate, 8700);
  assert.equal(plan.congested, false);
});

test("a node quoting far above the other is dropped", () => {
  const agreed = agreeNodes(
    [
      { normal: 100, priority: 100, mempool: 4 },
      { normal: 1644, priority: 1644, mempool: 21_800 },
    ],
    100
  );
  assert.equal(agreed.outlier, true);
  assert.equal(agreed.normal, 100);
  assert.equal(squarePlan(agreed, 0).rate, 8700);
});

test("one node cannot lift the rate more than three times the last agreed ordinary rate", () => {
  const held = agreeNodes([{ normal: 1644, priority: 1644, mempool: 21_800 }], 100);
  assert.equal(held.held, true);
  assert.equal(held.normal, 100);
  assert.equal(squarePlan(held, 2).rate, 8700);
  const near = agreeNodes([{ normal: 200, priority: 200, mempool: 30 }], 100);
  assert.equal(near.held, false);
  assert.equal(squarePlan(near, 0).rate, 17_400);
  assert.equal(squarePlan({ normal: 101.64504681057711, priority: 101.64504681057711, mempool: 0, held: false }, 0).rate, 8844);
});

test("a waiting spend steps up four times and then stops", () => {
  const agreed = { normal: 100, priority: 100, mempool: 0, held: false };
  assert.equal(squarePlan(agreed, 1).rate, 13_050);
  const top = squarePlan(agreed, 9);
  assert.equal(top.steps, 4);
  assert.equal(top.rate, Math.ceil(8700 * 1.5 ** 4));
});

test("a full mempool is congestion, and the fee stops at 20 tKAS", () => {
  const hot = agreeNodes(
    [
      { normal: 100, priority: 400, mempool: 50_000 },
      { normal: 100, priority: 400, mempool: 50_000 },
    ],
    100
  );
  assert.equal(squarePlan(hot, 0).congested, true);
  assert.equal(squarePlan(hot, 0).rate, 8700);
  assert.equal(feeWithinCap(ABSOLUTE_FEE_SOMPI), true);
  assert.equal(feeWithinCap(ABSOLUTE_FEE_SOMPI + 1n), false);
  assert.equal(mempoolFull(new Error("RejectMempoolIsFull")), true);
  assert.equal(
    mempoolFull(new Error("transaction could not be added to the mempool because it's full with transactions with higher priority")),
    true
  );
  assert.equal(mempoolFull(new Error("script units exceeded")), false);
  assert.equal(replacementRefused(new Error("already spent in the mempool")), true);
  assert.equal(replacementRefused(new Error("transaction was already accepted by the consensus")), true);
  assert.equal(replacementRefused(new Error("script units exceeded")), false);
});

test("saturday water pays the capped live rate, not 87 times", () => {
  const agreed = { normal: 100, priority: 400, mempool: 10, held: false, single: false };
  const calm = waterPlan({ agreed, prev: null, two: agreed, bump: 0 });
  assert.equal(waterBase(100), 200);
  assert.equal(waterCap(100, 400), 400);
  assert.equal(calm.rate, 200);
  assert.equal(calm.climbing, false);
  assert.notEqual(calm.rate, 8700);
  const climbed = waterPlan({
    agreed: { normal: 160, priority: 400, mempool: 12, held: false, single: false },
    prev: { normal: 100, priority: 400, mempool: 10 },
    two: agreed,
    bump: 0,
    base: 200,
  });
  assert.equal(climbed.climbing, true);
  assert.equal(climbed.rate, 400);
  const topped = waterPlan({ agreed, prev: null, two: agreed, bump: 9, base: 200 });
  assert.equal(topped.steps, 4);
  assert.ok(topped.rate <= topped.cap);
  const one = waterPlan({
    agreed: { normal: 100, priority: 100, mempool: 0, held: true, single: true },
    prev: { normal: 50, priority: 50, mempool: 0 },
    two: { normal: 100, priority: 300, mempool: 4 },
    bump: 2,
    base: 200,
  });
  assert.equal(one.single, true);
  assert.equal(one.climbing, false);
  assert.equal(one.steps, 0);
  assert.equal(one.rate, 200);
  assert.equal(waterScriptPriority(100), 320_000n);
  assert.ok(757_700n + waterScriptPriority(100) >= 1_059_700n);
});
