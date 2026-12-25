import assert from "node:assert/strict";
import test from "node:test";
import { createTn14Service } from "./service.mjs";

function hex(n) {
  return n.toString(16).padStart(64, "0");
}

function sample(n = 8) {
  return {
    header: {
      hash: hex(n),
      timestamp: BigInt(Date.now()),
      daaScore: BigInt(n),
      blueScore: BigInt(n),
      bits: 3,
    },
    transactions: [
      {
        subnetworkId: "0100000000000000000000000000000000000000",
        inputs: [],
        outputs: [{ value: 10n, verboseData: { scriptPublicKeyAddress: "kaspatest:coin" } }],
        verboseData: { transactionId: hex(100 + n) },
      },
      {
        subnetworkId: "0000000000000000000000000000000000000000",
        inputs: [],
        outputs: [{ value: 4n, verboseData: { scriptPublicKeyAddress: "kaspatest:user" } }],
        verboseData: { transactionId: hex(200 + n) },
      },
    ],
    verboseData: {
      hash: hex(n),
      difficulty: 2_500_000,
      selectedParentHash: "",
      isChainBlock: true,
      blueScore: BigInt(n),
      transactionIds: [],
    },
  };
}

function fakeKaspa(options = {}) {
  const created = [];
  class Address {
    constructor(text) {
      this.prefix = String(text).startsWith("kaspatest:") ? "kaspatest" : "kaspa";
      this.text = text;
    }
    static validate(text) {
      return /^kaspatest:[a-z0-9]+$/.test(text);
    }
    toString() {
      return this.text;
    }
  }
  class RpcClient {
    constructor() {
      this.events = new Map();
      this.disconnected = false;
      created.push(this);
    }
    addEventListener(name, fn) {
      const list = this.events.get(name) || [];
      list.push(fn);
      this.events.set(name, list);
    }
    removeAllEventListeners() {
      this.events.clear();
    }
    emit(name, payload) {
      for (const fn of this.events.get(name) || []) fn(payload);
    }
    async connect() {
      if (options.connectError) throw new Error(options.connectError);
      this.emit("connect");
    }
    async disconnect() {
      this.disconnected = true;
    }
    async subscribeBlockAdded() {
      if (options.subscribeError) throw new Error(options.subscribeError);
      this.subscribed = true;
    }
    async getServerInfo() {
      return {
        networkId: options.networkId || "testnet-14",
        isSynced: true,
        serverVersion: "2.3.0-tn14.1",
        virtualDaaScore: 80n,
        hasUtxoIndex: true,
      };
    }
    async getBlockDagInfo() {
      return {
        network: options.networkId || "testnet-14",
        blockCount: 80n,
        headerCount: 81n,
        virtualDaaScore: 80n,
        difficulty: 1_420_609.05,
        sink: hex(8),
        virtualParentHashes: [],
        tipHashes: [],
      };
    }
    async getSinkBlueScore() {
      return { blueScore: 70n };
    }
    async getInfo() {
      return { mempoolSize: 3n, isSynced: true, serverVersion: "2.3.0-tn14.1" };
    }
    async getConnectedPeerInfo() {
      return { peerInfo: [{}, {}] };
    }
    async getCoinSupply() {
      if (options.noSupply) throw new Error("unsupported");
      return { circulatingSompi: 100_000_000n, maxSompi: 200_000_000n };
    }
    async estimateNetworkHashesPerSecond() {
      return { networkHashesPerSecond: 29_184_876n };
    }
    async getSink() {
      return { sink: hex(8) };
    }
    async getBlock() {
      return { block: sample(8) };
    }
    async getUtxosByAddresses() {
      return {
        entries: Array.from({ length: 150 }, (_, index) => ({
          amount: 2n,
          isCoinbase: false,
          blockDaaScore: BigInt(index),
          address: "kaspatest:qp4example",
          outpoint: { transactionId: hex(index + 1), index: 0 },
        })),
      };
    }
  }
  return { Encoding: { Borsh: 0 }, Address, RpcClient, created };
}

async function waitFor(fn, ms = 1500) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (await fn()) return;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error("timed out");
}

test("a live fake node fills stats, the ring, and an address total", async () => {
  const kaspa = fakeKaspa();
  const svc = createTn14Service({ loadSdk: async () => kaspa, quiet: true, pollMs: 60_000, statsMs: 60_000 });
  svc.start();
  try {
    await waitFor(() => svc.stats().rpc.connected && svc.stats().daaScore === "80" && svc.blocks(1).length === 1);
    const stats = svc.stats();
    assert.equal(stats.networkId, "testnet-14");
    assert.equal(stats.blueScore, "70");
    assert.equal(stats.blockCount, "80");
    assert.equal(stats.headerCount, "81");
    assert.equal(stats.mempoolSize, 3);
    assert.equal(stats.peerCount, 2);
    assert.equal(stats.hashrate, "29184876");
    assert.equal(stats.hashrateText, "29.18 MH/s");
    assert.equal(stats.difficultyText, "1.42M");
    assert.equal(stats.circulatingSupply.tkas, "1");
    assert.equal(stats.nodeVersion, "2.3.0-tn14.1");
    assert.equal(stats.synced, true);
    assert.equal(stats.rpc.mode, "live");
    assert.equal(JSON.stringify(stats).includes("bigint"), false);
    assert.equal(svc.blocks(10)[0].hash, hex(8));
    assert.equal(svc.txs(10)[0].txid, hex(208));
    kaspa.created[0].emit("block-added", { type: "block-added", data: { block: sample(9) } });
    assert.equal(svc.blocks(1)[0].daaScore, "9");
    const address = await svc.address("kaspatest:qp4example");
    assert.equal(address.ok, true);
    assert.equal(address.utxoCount, 150);
    assert.equal(address.sompi, "300");
    assert.equal(address.preview.length, 100);
    assert.equal(address.truncated, true);
    const refused = await svc.address("kaspa:qqqqqqqqqqqqqqqqqqqqqq");
    assert.equal(refused.status, 400);
    const missing = svc.tx(hex(1));
    assert.equal(missing.status, 404);
    assert.match(missing.error, /dedicated indexer/);
  } finally {
    await svc.stop();
  }
});

test("mainnet is refused and a dead socket does not throw", async () => {
  const main = fakeKaspa({ networkId: "mainnet" });
  const refused = createTn14Service({ loadSdk: async () => main, quiet: true, pollMs: 60_000, statsMs: 60_000 });
  refused.start();
  try {
    await waitFor(() => refused.stats().rpc.lastError.includes("Testnet-14"));
    assert.equal(refused.stats().rpc.connected, false);
    assert.equal(main.created[0].disconnected, true);
    assert.equal(refused.stats().networkId, "testnet-14");
  } finally {
    await refused.stop();
  }

  const dead = createTn14Service({
    loadSdk: async () => fakeKaspa({ connectError: "down" }),
    quiet: true,
    pollMs: 60_000,
    statsMs: 60_000,
  });
  assert.doesNotThrow(() => dead.start());
  await waitFor(() => dead.stats().rpc.lastError.includes("down"));
  assert.equal(dead.stats().rpc.connected, false);
  assert.equal(dead.stats().networkId, "testnet-14");
  await dead.stop();
});

test("a subscribe failure falls back to polling without crashing", async () => {
  const kaspa = fakeKaspa({ subscribeError: "notifications down" });
  const svc = createTn14Service({ loadSdk: async () => kaspa, quiet: true, pollMs: 60_000, statsMs: 60_000 });
  svc.start();
  try {
    await waitFor(() => svc.stats().rpc.connected && svc.blocks(5).length > 0);
    assert.equal(svc.stats().rpc.mode, "polling");
  } finally {
    await svc.stop();
  }
});
