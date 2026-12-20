# Live TN10 (v2.3.0) `congestion-fee.mjs`, `dex-pool.mjs` & Argent `KCC-20` Stress Report (20 Dec 2026)

This is not a neuron clock and it does not arm a storm. Hosts are not named. Not Kaspa Dollar.
All private keys, wallet addresses, hostnames, IPs, ports, covenant IDs, and txids are omitted.

## Setup
- Local Testnet-10 `rusty-kaspa` **v2.3.0** wRPC node on Windows 11 Pro (synced, UTXO-indexed; public paths referenced as `C:\Users\Fermi\...`).
- Unit check: `node --test 1984/dex-pool.test.mjs` passed **12/12** (`107.1 ms`).
- Live congestion load: `450 × 16 KB` storm wave (`7.37 MB`, `172.6 tx/s`, `0` errors) followed by `1,545 × 16 KB` continuous background drizzle (`25.3 MB`) while live DEX settlement and `KCC-20` covenants executed.
- Ephemeral working bankroll swept **100%** back at completion (`0` UTXOs, `0.0000 tKAS` remaining).
- Counter is our local TN10 v2.3.0 node. Not Pulse's count.

## Results (Evidence A)

### 1. `1984/congestion-fee.mjs` Live Under v2.3.0 Congestion Wave
- Baseline v2.3.0 fee estimate: `normal = 100`, `priority = 100`.
- During the `450 × 16 KB` wave, v2.3.0 lifted to **`peakNormal = 141.65`** (`+41.6%`) and **`peakPriority = 174.95`** (`+74.9%`).
- `quoteFromEstimate`, `agreeNodes`, and `squarePlan` tracked the lift across 29 samples: `squarePlan(agreed, 0)` peaked at `12,324 sompi/g` and `squarePlan(agreed, 2)` at `27,729 sompi/g`.

### 2. `1984/dex-pool.mjs` Shorless DEX Lifecycle + Live v2.3.0 Settlement
- Exercised `emptyDex`, `registerPair` (ratio pair), `shorlessQuoteForPut`, `quoteBuy` (`909` cents out for `10 tKAS` in on a `100 tKAS / 10,000 cents` AMM), `describeSwap`, and `shorlessQuoteForTake`.
- Paired with a live v2.3.0 on-chain settlement tx priced by `congestion-fee.mjs` `squarePlan` (`rate 9,214`, fee `23,035,000 sompi`, confirmed in `309 ms` under active drizzle).

### 3. Argent `KCC-20` `AuthorityMint` & `borrowedReceive` (`0x01`/`0x02`/`0x03`) Under v2.3.0 Congestion
- **18/18** live steps passed on v2.3.0 under active `1,545 × 16 KB` drizzle, with 100% parity against `1984/kcc20.mjs` `borrowedReceive()`:
  - **`AuthorityMint`:** genesis (`312 ms`), wrong-signer mint REJECTED, 4 valid mints (`1,101–2,027 ms`, `wasmMass 316,764–342,759`), `rotate` (`1,253 ms`), old-key mint REJECTED, new-key mint ACCEPTED (`1,404 ms`), `renounce` (`625 ms`), post-renounce mint REJECTED.
  - **Scheme `0x01` (threshold `> 50`):** `delta = 50` REJECTED (on-chain + checker), `delta = 51` ACCEPTED (`2,062 ms`, `wasmMass 329,899`, checker `PASS`).
  - **Scheme `0x02` (Schnorr guard):** wrong signer REJECTED (on-chain + checker), valid Schnorr ACCEPTED (`1,092 ms`, `wasmMass 329,899`, checker `PASS`).
  - **Scheme `0x03` (two-link BLAKE3 chain):** link 1 ACCEPTED (`1,096 ms`, `wasmMass 328,221`), replay of link 1 REJECTED (on-chain + checker), link 2 ACCEPTED (`952 ms`, `wasmMass 329,899`, checker `PASS`).

## Companion
- `STP-KAS/tn-master`: [`docs/tn10-v230-congestion-covenant-stress-2026-12-20.md`](https://github.com/STP-KAS/tn-master/blob/main/docs/tn10-v230-congestion-covenant-stress-2026-12-20.md)
