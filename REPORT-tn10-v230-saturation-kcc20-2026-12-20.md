# Live TN10 v2.3.0 Saturation, `congestion-fee.mjs`, and Multi-Input KCC-20 Report (20 Dec 2026)

This is not a neuron clock and it does not arm a storm. Hosts are not named. Not Kaspa Dollar.
**Setup:** Local Testnet-10 `rusty-kaspa` **v2.3.0** wRPC node on Windows 11 Pro (synced, UTXO-indexed; no public TN10 v2.3.0 wRPC nodes were available). Scripts were prepared on Linux and run locally against the Windows node.
**Counter:** Our local TN10 v2.3.0 wRPC node. Not Pulse's count.
**Evidence:** **A** for all live v2.3.0 measurements below. **C** for mainnet or multi-node public v2.3.0 propagation.

## 1. `1984/congestion-fee.mjs` Under 5-Minute Sustained & Combined Saturation

Across `13,739` saturation transactions (`899.77 MB` total payload across a `20.1 s` `64 KB` burst, a `300.1 s` sustained `64 KB` wave spanning `vDAA +3,068`, and combined `80 KB` bursts):

- `getFeeEstimate()` climbed from `100 / 100` baseline to peak **`173.72` normal (`+73.7%`)** and **`312.36` priority (`+212.4%`)**.
- `agreeNodes` + `squarePlan` scaled cleanly across all 10 rounds of the 5-minute sustained window:
  - Round 1 (`t = 5 s`, normal `158.07`, priority `226.51`): bump 0 = `13,753`, bump 1 = `20,630`, bump 2 = `30,945`, bump 3 = `46,418`, bump 4 = `69,625`.
  - Round 10 (`t = 275 s`, normal `169.72`, priority `284.29`): bump 0 = `14,766`, bump 1 = `22,149`, bump 2 = `33,224`, bump 3 = `49,836`, bump 4 = `74,753`.
- **Client telemetry note:** `getServerInfo()` on `v2.3.0` wRPC does not return a `mempoolSize` field (`["rpcApiVersion","rpcApiRevision","serverVersion","networkId","hasUtxoIndex","isSynced","virtualDaaScore"]`), so callers passing `Number(serverInfo.mempoolSize || 0)` into `quoteFromEstimate` will see `0` even while `getFeeEstimate()` rises to `3.1×` baseline and `1×` txs queue for `1.6–37.4 s`.

## 2. Competing Fee-Tier & KOC2 Latency Separation (10 Rounds)

| Probe | Tier | Min | p50 | p95 | Max | Avg | Speedup vs `1×` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `8 KB` competing tiers | `1×` | `311 ms` | `1,588 ms` | `5,006 ms` | `5,006 ms` | `1,928 ms` | `1.0×` |
| `8 KB` competing tiers | `2×` | `155 ms` | `625 ms` | `1,251 ms` | `1,251 ms` | `572 ms` | **`3.4×`** |
| `8 KB` competing tiers | `5×` | `154 ms` | `311 ms` | `1,250 ms` | `1,250 ms` | `510 ms` | **`3.8×`** |
| `8 KB` competing tiers | `20×` | `153 ms` | `311 ms` | `1,250 ms` | `1,250 ms` | `510 ms` | **`3.8×`** |
| `KOC2` (`~9.5 KB`) | `1×` | `314 ms` | `794 ms` | `3,207 ms` | `3,207 ms` | `1,262 ms` | `1.0×` |
| `KOC2` (`~9.5 KB`) | `5×` | `155 ms` | `318 ms` | `802 ms` | `802 ms` | `411 ms` | **`3.1×`** |

## 3. Argent `KCC-20`: Multi-Input Batching & `borrowedReceive` Under Combined Load

- **Multi-input `transfer` + `transfer_delegator` on `v2.3.0`:**
  - **`N = 3` covenant inputs (`4` total inputs):** **ACCEPTED live in `322 ms`** at `v2.3.0` `nodeMass 26,664` (v2.1.0 WASM estimate `454,778` would have been mass-rejected on v2.1.0).
  - **`N = 4, 5, 6` covenant inputs:** All passed `v2.3.0` mass validation and reached script execution, where the contract rejected them (`script ran, but verification failed`).
- **`borrowedReceive` (`0x01`) under combined `80 KB` burst + `64 KB` sustained saturation:**
  - `1×` baseline (`5,000,000 sompi`): **`34,891 ms`**
  - `squarePlan` bump 2 (`60,000,000 sompi`): **`1,095 ms`** (**`31.9×` faster**)

All ephemeral wallets were swept back to our TN10 wallet and verified at `0` UTXOs / `0.0000 tKAS` remaining. Companion log: `STP-KAS/tn-master` Findings 219–221.
