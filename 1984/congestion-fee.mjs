/** Capped fee for the 1984 square. Testnet-10 only.
 * The later congestion reading: watch the quote, raise when a spend waits, cap the raise, read two nodes.
 * The square still pays 87 times the agreed ordinary rate. One wild quote does not lift that rate.
 */

import { PAGE_FEE_MULTIPLE, STANDARD_FEE_RATE } from "../faucet/fee-rate.mjs";

/** One sigop allows 109,999 script units. A SquarePeg spend used 206,707. Three allow 309,999. */
export const COVENANT_SIGOPS = 3;
export const OUTLIER_RATIO = 3;
export const MEMPOOL_MARK = 50_000;
export const MAX_BUMPS = 4;
export const BUMP_FACTOR = 1.5;
/** 20 tKAS. Above an ordinary 87x spend, and the stop before a stale quote can drain the fee coin. */
export const ABSOLUTE_FEE_SOMPI = 2_000_000_000n;
export const FULL_BACKOFF_MS = Object.freeze([1_000, 2_000, 4_000]);

export function scriptUnitsForSigops(count) {
  return Number(count) * 100_000 + 9_999;
}

function bucketRate(bucket) {
  if (!bucket || typeof bucket !== "object") return 0;
  const n = Number(bucket.feerate ?? bucket.feeRate);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function quoteFromEstimate(estimate, mempoolSize) {
  const root = estimate && estimate.estimate ? estimate.estimate : estimate;
  const normal = root && Array.isArray(root.normalBuckets) ? bucketRate(root.normalBuckets[0]) : 0;
  const priority = root ? bucketRate(root.priorityBucket) : 0;
  const mem = Number(mempoolSize);
  return {
    normal,
    priority,
    mempool: Number.isFinite(mem) && mem > 0 ? mem : 0,
  };
}

function median(values) {
  const sorted = [...values].filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

function priceOf(node) {
  return node.priority > 0 ? node.priority : node.normal;
}

/** Median of two or more live nodes. A quote more than 3x the other is dropped. One node cannot raise past 3x the last agreed ordinary rate. */
export function agreeNodes(nodes, lastNormal) {
  const last = Math.max(Number(lastNormal) || 0, STANDARD_FEE_RATE);
  const live = (Array.isArray(nodes) ? nodes : []).filter((node) => node && (node.normal > 0 || node.priority > 0));
  if (!live.length) {
    return { normal: last, priority: last, mempool: 0, outlier: false, single: true, held: true };
  }
  if (live.length === 1) {
    const one = live[0];
    const normal = one.normal > 0 ? one.normal : last;
    if (normal > last * OUTLIER_RATIO) {
      return { normal: last, priority: last, mempool: 0, outlier: true, single: true, held: true };
    }
    const agreed = Math.max(normal, STANDARD_FEE_RATE);
    const priority = Math.max(one.priority, agreed);
    return { normal: agreed, priority, mempool: one.mempool || 0, outlier: false, single: true, held: false };
  }
  if (live.length === 2) {
    const hi = Math.max(priceOf(live[0]), priceOf(live[1]));
    const lo = Math.min(priceOf(live[0]), priceOf(live[1]));
    if (lo > 0 && hi > lo * OUTLIER_RATIO) {
      const lower = priceOf(live[0]) <= priceOf(live[1]) ? live[0] : live[1];
      const normal = Math.max(lower.normal || STANDARD_FEE_RATE, STANDARD_FEE_RATE);
      return {
        normal,
        priority: Math.max(lower.priority, normal),
        mempool: lower.mempool || 0,
        outlier: true,
        single: false,
        held: false,
      };
    }
  }
  const prioMed = median(live.map((node) => priceOf(node)));
  const kept = live.filter((node) => priceOf(node) <= prioMed * OUTLIER_RATIO);
  const use = kept.length ? kept : [live.slice().sort((a, b) => priceOf(a) - priceOf(b))[0]];
  const normal = Math.max(median(use.map((node) => (node.normal > 0 ? node.normal : STANDARD_FEE_RATE))), STANDARD_FEE_RATE);
  const priority = Math.max(median(use.map((node) => Math.max(node.priority, normal))), normal);
  const mempool = median(use.map((node) => node.mempool || 0));
  return { normal, priority, mempool, outlier: kept.length !== live.length, single: false, held: false };
}

/** 87x the agreed ordinary rate. A waiting spend may step 1.5x, four times, and then stops. A held single-node quote does not step. */
export function squarePlan(agreed, bump = 0) {
  const normal = Math.max(Number(agreed && agreed.normal) || 0, STANDARD_FEE_RATE);
  const base = Math.ceil(normal * PAGE_FEE_MULTIPLE);
  const steps = agreed && agreed.held ? 0 : Math.max(0, Math.min(MAX_BUMPS, bump | 0));
  let rate = base;
  for (let i = 0; i < steps; i += 1) rate = Math.ceil(rate * BUMP_FACTOR);
  const ceiling = Math.ceil(base * BUMP_FACTOR ** MAX_BUMPS);
  return {
    rate: Math.min(rate, ceiling),
    base,
    normal,
    steps,
    congested: Number(agreed && agreed.mempool) >= MEMPOOL_MARK,
  };
}

export function feeWithinCap(sompi) {
  return BigInt(sompi) <= ABSOLUTE_FEE_SOMPI;
}

/** 5 tKAS. Cafe water only. The everyday square stays at 20 tKAS and 87×. */
export const WATER_MONEY_SOMPI = 500_000_000n;
export const WATER_FLOOR = 100;
export const WATER_MAX_BUMPS = 4;
/**
 * Grams the covenant sigscript adds after the fee is calculated.
 * A live water spend was charged for 7,577 grams and the node required 10,597.
 * 3,200 leaves a little room under the water money cap at the floor rate.
 */
export const WATER_SIGSCRIPT_GRAMS = 3200;

export function waterScriptPriority(rate) {
  const whole = Math.ceil(Number(rate));
  const safe = Number.isFinite(whole) && whole > 0 ? whole : WATER_FLOOR;
  return BigInt(WATER_SIGSCRIPT_GRAMS) * BigInt(safe);
}

/** max(2 × ordinary, 200), and never under 100 sompi per gram. */
export function waterBase(ordinary) {
  const n = Number(ordinary);
  const ordinaryRate = Number.isFinite(n) && n > 0 ? n : 0;
  return Math.max(WATER_FLOOR, Math.ceil(Math.max(2 * ordinaryRate, 200)));
}

/** min(priority, 5 × ordinary) when priority is at least the floor. */
export function waterCap(ordinary, priority) {
  const n = Number(ordinary);
  const ordinaryRate = Number.isFinite(n) && n > 0 ? n : WATER_FLOOR;
  const five = 5 * Math.max(ordinaryRate, WATER_FLOOR);
  const prio = Number(priority);
  if (Number.isFinite(prio) && prio >= WATER_FLOOR) return Math.min(prio, five);
  return five;
}

export function waterClimbing(current, prev) {
  if (!current || !prev) return false;
  const normalUp = Number(current.normal) > Number(prev.normal);
  const priorityUp = Number(current.priority) > Number(prev.priority);
  const mempoolUp = Number(current.mempool) > Number(prev.mempool);
  const estimateUp = normalUp || priorityUp;
  const mempoolNotFalling = Number(current.mempool) >= Number(prev.mempool);
  return normalUp || priorityUp || mempoolUp || (estimateUp && mempoolNotFalling);
}

/**
 * Saturday cafe-water fee. Not the 87× page fee.
 * A single live node does not raise: the last two-node quote is kept.
 * The rate never goes above the rate cap. A slow accept may step 1.5×, four times, still under that cap.
 */
export function waterPlan({ agreed, prev, two, bump = 0, base = 0 }) {
  const held = !!(agreed && (agreed.held || agreed.single));
  const source = held && two ? two : (agreed || two || { normal: WATER_FLOOR, priority: WATER_FLOOR, mempool: 0 });
  const ordinary = Number(source.normal) > 0 ? Number(source.normal) : WATER_FLOOR;
  const priority = Number(source.priority) > 0 ? Number(source.priority) : ordinary;
  const cap = waterCap(ordinary, priority);
  const floorBase = base > 0 ? base : waterBase(ordinary);
  const climbing = !held && waterClimbing(agreed, prev);
  const busy = !held && Number(source.mempool) >= 1000;
  let rate = climbing || busy ? Math.min(priority, cap) : Math.min(floorBase, cap);
  const steps = held ? 0 : Math.max(0, Math.min(WATER_MAX_BUMPS, bump | 0));
  for (let i = 0; i < steps; i += 1) rate = Math.min(Math.ceil(rate * 1.5), cap);
  rate = Math.max(WATER_FLOOR, Math.min(rate, cap));
  return {
    rate,
    base: floorBase,
    cap,
    climbing,
    ordinary,
    priority,
    mempool: Number(source.mempool) || 0,
    single: held,
    steps,
  };
}

export function mempoolFull(err) {
  const text = String((err && err.message) || err || "");
  return /mempool is full|mempool full|rejectmempoolisfull|full with transactions with higher priority/i.test(text);
}

export function replacementRefused(err) {
  const text = String((err && err.message) || err || "");
  return /already spent|double[- ]spend|already in the mempool|already accepted/i.test(text);
}
