import assert from "node:assert/strict";
import test from "node:test";
import {
  BLOCK_CAP,
  TX_CAP,
  applyBlockRecord,
  blockFromEvent,
  clampLimit,
  createRing,
  formatDifficulty,
  formatHashrate,
  formatTkas,
  isTn14,
  jsonStringify,
  normalizeBlock,
  rollingRates,
  shouldPoll,
  summarizeUtxos,
} from "./model.mjs";

const COINBASE = "0100000000000000000000000000000000000000";
const NATIVE = "0000000000000000000000000000000000000000";

function hex(n) {
  return n.toString(16).padStart(64, "0");
}

function rawBlock(n, extra) {
  return {
    header: {
      hash: hex(n),
      timestamp: BigInt(1_700_000_000_000 + n * 1000),
      daaScore: BigInt(n),
      blueScore: BigInt(n),
      bits: 10,
    },
    transactions: [
      {
        subnetworkId: COINBASE,
        inputs: [],
        outputs: [{ value: 500_000_000n, verboseData: { scriptPublicKeyAddress: "kaspatest:coin" } }],
        verboseData: { transactionId: hex(1_000_000 + n) },
      },
      {
        subnetworkId: NATIVE,
        inputs: [{ previousOutpoint: { transactionId: hex(9), index: 1 } }],
        outputs: [{ value: 25n, verboseData: { scriptPublicKeyAddress: "kaspatest:user" } }],
        verboseData: { transactionId: hex(2_000_000 + n) },
      },
    ],
    verboseData: {
      hash: hex(n),
      difficulty: 12.5,
      selectedParentHash: hex(Math.max(1, n - 1)),
      isChainBlock: n % 2 === 0,
      blueScore: BigInt(n),
      transactionIds: [hex(1_000_000 + n), hex(2_000_000 + n)],
    },
    ...extra,
  };
}

test("bigint block notifications become plain records", () => {
  const block = blockFromEvent({ type: "block-added", data: { block: rawBlock(7) } });
  assert.equal(block.hash, hex(7));
  assert.equal(block.daaScore, "7");
  assert.equal(block.blueScore, "7");
  assert.equal(block.txCount, 2);
  assert.equal(block.nonCoinbaseCount, 1);
  assert.equal(block.isChainBlock, false);
  assert.equal(block.transactions[1].txid, hex(2_000_007));
  assert.equal(block.transactions[0].isCoinbase, true);
  assert.equal(block.transactions[1].outputs[0].amount, "25");
  assert.equal(jsonStringify(block).includes("bigint"), false);
  assert.equal(normalizeBlock(null), null);
  assert.equal(blockFromEvent(null), null);
  assert.equal(blockFromEvent({ data: {} }), null);
});

test("the ring keeps the newest blocks and only non-coinbase transactions", () => {
  const ring = createRing();
  assert.equal(applyBlockRecord(ring, blockFromEvent(rawBlock(2))), true);
  assert.equal(applyBlockRecord(ring, blockFromEvent(rawBlock(4))), true);
  assert.equal(applyBlockRecord(ring, blockFromEvent(rawBlock(3))), true);
  assert.equal(applyBlockRecord(ring, blockFromEvent(rawBlock(4))), false);
  assert.deepEqual(ring.blocks.map((block) => block.daaScore), ["4", "3", "2"]);
  assert.equal(ring.txs.length, 3);
  assert.equal(ring.txs[0].daaScore, "4");
  assert.equal(ring.txById.has(hex(1_000_004)), false);
  for (let n = 5; n <= BLOCK_CAP + 4; n += 1) applyBlockRecord(ring, blockFromEvent(rawBlock(n)));
  assert.equal(ring.blocks.length, BLOCK_CAP);
  assert.equal(ring.blocks[0].daaScore, String(BLOCK_CAP + 4));
  assert.equal(ring.blockByHash.has(hex(2)), false);
  assert.equal(ring.txs.length, BLOCK_CAP + 3);
});

test("the transaction ring stops at 2000 non-coinbase transactions", () => {
  const ring = createRing();
  const transactions = [
    {
      subnetworkId: COINBASE,
      inputs: [],
      outputs: [],
      verboseData: { transactionId: hex(1) },
    },
  ];
  for (let n = 0; n < TX_CAP + 5; n += 1) {
    transactions.push({
      subnetworkId: NATIVE,
      inputs: [],
      outputs: [{ value: 1n }],
      verboseData: { transactionId: hex(10_000 + n) },
    });
  }
  const block = blockFromEvent({
    header: { hash: hex(9), timestamp: 10n, daaScore: 9n, blueScore: 9n },
    transactions,
    verboseData: { hash: hex(9), isChainBlock: true, blueScore: 9n },
  });
  assert.equal(applyBlockRecord(ring, block), true);
  assert.equal(ring.txs.length, TX_CAP);
  assert.equal(ring.txById.has(hex(1)), false);
  assert.equal(ring.txs[0].txid, hex(10_000 + TX_CAP + 4));
});

test("rolling bps and tps use the live window", () => {
  const now = 50_000;
  const blocks = [
    { timestamp: 49_000, nonCoinbaseCount: 2 },
    { timestamp: 45_000, nonCoinbaseCount: 0 },
    { timestamp: 20_000, nonCoinbaseCount: 9 },
  ];
  const rates = rollingRates(blocks, now, 10_000);
  assert.equal(rates.blocksInWindow, 2);
  assert.equal(rates.nonCoinbaseTxsInWindow, 2);
  assert.equal(rates.bps, 0.4);
  assert.equal(rates.tps, 0.4);
  const fresh = rollingRates([{ timestamp: now - 100, nonCoinbaseCount: 1 }], now, 10_000);
  assert.equal(fresh.bps, 1);
  assert.equal(fresh.windowMs, 1000);
});

test("polling starts when the subscription is quiet and the DAA moved", () => {
  const now = 10_000;
  assert.equal(shouldPoll({ connected: false, mode: "live", daaScore: "5", lastEventDaa: "5", lastBlockAt: now }, now), true);
  assert.equal(shouldPoll({ connected: true, mode: "polling", daaScore: "5", lastEventDaa: "5", lastBlockAt: now }, now), true);
  assert.equal(shouldPoll({ connected: true, mode: "live", daaScore: "9", lastEventDaa: "5", lastBlockAt: now - 2000 }, now), true);
  assert.equal(shouldPoll({ connected: true, mode: "live", daaScore: "9", lastEventDaa: "9", lastBlockAt: now - 100 }, now), false);
  assert.equal(shouldPoll({ connected: true, mode: "live", daaScore: "9", lastEventDaa: "8", lastBlockAt: now - 200 }, now), false);
});

test("sompi, difficulty, and hashrate format without losing integer sompi", () => {
  assert.equal(formatTkas(100_000_000n), "1");
  assert.equal(formatTkas(1n), "0.00000001");
  assert.equal(formatTkas("109192157622180"), "1091921.5762218");
  assert.equal(formatDifficulty(1_420_609.05), "1.42M");
  assert.equal(formatHashrate("29184876"), "29.18 MH/s");
  assert.equal(formatDifficulty(null), null);
  assert.equal(formatHashrate(null), null);
});

test("address summaries total every UTXO and cap the preview", () => {
  const entries = Array.from({ length: 150 }, (_, index) => ({
    amount: 2n,
    isCoinbase: index === 0,
    blockDaaScore: BigInt(index),
    address: "kaspatest:qp",
    outpoint: { transactionId: hex(index), index: 0 },
  }));
  const summary = summarizeUtxos(entries, 100);
  assert.equal(summary.count, 150);
  assert.equal(summary.sompi, "300");
  assert.equal(summary.tkas, "0.000003");
  assert.equal(summary.preview.length, 100);
  assert.equal(summary.truncated, true);
  assert.equal(summary.preview[0].amount, "2");
  assert.equal(isTn14("testnet-14"), true);
  assert.equal(isTn14("mainnet"), false);
  assert.equal(isTn14("testnet-10"), false);
  assert.equal(clampLimit("50"), 50);
  assert.equal(clampLimit("9999"), 200);
  assert.equal(clampLimit("nope"), 50);
});
