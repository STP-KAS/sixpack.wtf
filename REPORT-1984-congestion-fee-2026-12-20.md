# Live multi-endpoint fee-oracle & `1984/congestion-fee.mjs` audit — 20 December 2026

> **Experimental. We are just trying this.** [Disclaimer](DISCLAIMER.md)

This note records an independent code audit of `1984/congestion-fee.mjs` and `faucet/pay.mjs` (`feeReserveFor`), paired with live multi-endpoint polling and controlled congestion waves across two independent public Testnet-10 wRPC nodes (both `rusty-kaspa` **v2.1.0**, synced, UTXO-indexed) and the public Testnet-10 REST indexer. Hosts, IPs, ports, addresses, keys, and transaction IDs are omitted. Counter is the two public Testnet-10 wRPC nodes and the public REST indexer; this is not Pulse's count.

## 1. Code audit & deterministic edge-case suite (Run 1)

- Existing unit tests (`1984/congestion-fee.test.mjs`, `faucet/fee-rate.test.mjs`): **9 passed, 0 failed** (`66.5 ms`).
- Four concrete edge cases verified deterministically in `agreeNodes()` and `squarePlan()`:
  1. **2-node minimum bias (even when `outlier: false`):** `median([a, b])` uses `Math.floor((n - 1) / 2) === 0`, so with 2 live nodes within `3×` (`[100, 290]`), `agreeNodes` always picks the lower node (`normal: 100, mempool: 5`), dropping a busy second node's `mempool: 60000` (`congested: false`).
  2. **2-node priority spike drops healthy node's mempool:** when both nodes agree on `normal: 100` but one reports `priority: 400` (`> 3×`) with `mempool: 60000`, `agreeNodes` flags `outlier: true` and drops the higher node completely (`congested: false`).
  3. **2-node vs 3-node resistance to a stale/lagging node:** with 2 nodes (`[100, 350/500]`), 1 stale node pins `agreed.normal` to `100` (`outlier: true`). With 3 independent nodes (`[100, 350/500, 380/520]`), `agreeNodes` cleanly resists the stale node (`normal: 350, priority: 500, mempool: 55000, congested: true`).
  4. **Single-node `priority` uncapped:** with 1 live node (`{ normal: 100, priority: 999999 }`), `agreeNodes` only checks `normal > last * OUTLIER_RATIO`, returning `priority: 999999` with `outlier: false, held: false`.
- **Cap arithmetic at `bump = 4` (`44,044` sompi/g):** a `25,000`-gram transaction (`11.01 tKAS`) stays within `ABSOLUTE_FEE_SOMPI` (`20 tKAS`), whereas a `50,000`-gram transaction (`22.02 tKAS`) exceeds the `20 tKAS` cap.

## 2. Quiet 30-second multi-endpoint baseline (Run 2)

15 simultaneous polls every 2 s across public wRPC node A, public wRPC node B, and the public REST indexer:
- **Average RPC/HTTP latency:** node A `215 ms`, node B `194 ms`, REST indexer `94 ms` (max `314 ms`).
- **Mempool & fee quotes:** peak mempool `15` on both wRPC nodes; all three endpoints agreed at `100` sompi/g (`outliers2: 0, outliers3: 0`).
- **Virtual DAA skew:** node A vs node B stayed within **`-1` to `0` blocks**, whereas the public REST indexer lagged **`3` to `82` blocks (~0.3 s to ~8.2 s)** behind live wRPC even on a quiet network.

## 3. Controlled congestion waves across 4 fee tiers (Run 3)

- **Wave A (24 × `15 KB` payload txs = `360 KB` at `100` sompi/g):** `24/24` accepted (`0` rejected) in `976 ms`; all 24 confirmed in `1,461 ms` across 9 DAA scores (`654124405–654124414`). Peak mempool: `13` on node A vs `7` on node B (brief cross-node mempool asymmetry); fee estimates stayed flat at `100` on all 3 endpoints (`0` outlier triggers); REST indexer lagged up to `73` blocks.
- **Wave B (48 × `15 KB` payload txs = `720 KB`, interleaved across `100`, `250`, `500`, `1,000` sompi/g — 12 per tier):** `48/48` accepted (`0` rejected) in `1,726 ms`; all 48 confirmed in `2,211 ms` across **11 DAA scores (`654124466–654124477`)**. Peak mempool: `28` on both wRPC nodes; fee estimates remained `100` across all 3 endpoints (`0` outlier triggers); REST indexer lagged up to `82` blocks.
- **Fee-tier confirmation parity under light/medium bursts:** all four tiers (`100`, `250`, `500`, `1,000` sompi/g) confirmed in the **identical DAA window** (`minDaa = 654124466`, `avgDaa = 654124471–472`, `maxDaa = 654124477`, `avgConfMs = 2,211 ms`). At `< 30` mempool depth, 10 BPS blockDAG capacity absorbed `720 KB` in ~1.1 s with zero inclusion-speed advantage for paying `10×`.

## 4. `feeReserveFor` small-tab matrix (Run 4)

Tested `faucet/pay.mjs` `feeReserveFor(rate, have, want=1 tKAS)` on `5`, `5.51`, `10`, `25`, and `100 tKAS` tabs at `100`, `8,700` (87× bump 0), `19,575` (bump 2), and `44,044` (bump 4) sompi/g:
- At `100` sompi/g: reserves `0.5 tKAS` (leaving `3.5 tKAS` on a `5 tKAS` tab).
- At `8,700`, `19,575`, and `44,044` sompi/g: the `2 tKAS` reserve cap holds flat across all tabs (leaving `2.0 tKAS` on a `5 tKAS` tab and `2.51 tKAS` on a `5.51 tKAS` tab).
- Note: the `2 tKAS` reserve cap protects small-tab coin selection, while actual transaction fees at `bump = 4` on a `50,000`-gram transaction (`22.02 tKAS`) would still breach both the `2 tKAS` reserve and `ABSOLUTE_FEE_SOMPI` (`20 tKAS`).

## Companion

- `tn-master`: Findings 210–211 and `docs/sixpack-congestion-fee-2026-12-20.md`.
