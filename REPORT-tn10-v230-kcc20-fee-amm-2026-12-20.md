# TN10 `kaspad v2.3.0` KCC-20 Fan-In, Fee-Helper Hardening & Adversarial AMM Verification (2026-12-20)

- **Evidence:** **A** (live on-chain execution on a local synced Windows 11 Pro `kaspad v2.3.0` Testnet-10 node, `vDAA ~654,221,792`, UTXO index enabled; SilverScript `silverc`)
- **Counter:** Not Pulse's count.
- **Scope:** Testnet-10 only. Not mainnet, not Kaspa Dollar, not a market.

---

## 1. Track 1 — KCC-20 Multi-Input Covenant Fan-In (`N = 4..10`) Diagnosis & Live Proof

### Root Cause of Previous `N >= 4` Rejections
In `1984/covenant/kcc20.ag` (and the compiled `KCC20` bytecode in `1984/covenant/poc/artifact.json`), the contract hardcodes:
```
const int MAX_DELEGATES = 2; // MAX_TOKEN_INPUTS - 1.
const int MAX_TOKEN_OUTPUTS = 3;
```
Because `delegates` is bounded to `0..=2` and `next_outputs` to `1..=3`, any transfer with `N >= 4` KCC-20 inputs fails the contract's own `require(gen__delegates_count <= 2)` check (`script ran, but verification failed`). It was **not** a `v2.3.0` consensus limit or a `computeBudget` issue.

### Live `v2.3.0` Verification With Higher-Fan-In SilverScript Variants
Leaving `1984/covenant/kcc20.ag` untouched, we compiled higher-fan-in SilverScript variants of `KCC20.sil` with calibrated `gen__const_kcc20_suffix_len` and executed live multi-input covenant transfers on TN10 `v2.3.0` (with `tx.version == 1`, `sigOpCount: 0`, P2PK fee sponsor `computeBudget: 15`, delegators `computeBudget: 30`):

| Variant | Bytecode | Inputs (`N`) | Outputs (`M`) | `leaderCb` | `wasmMass` | `nodeMass` | Fee Paid (sompi) | Confirm | Status |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `KCC20FanIn8` | `9,336 B` | `4` | `4` | `88` | `40,928` | `77,808` | `15,000,000` | `380 ms` | **ACCEPTED** |
| `KCC20FanIn8` | `9,336 B` | `5` | `5` | `100` | `50,985` | `97,122` | `15,000,000` | `259 ms` | **ACCEPTED** |
| `KCC20FanIn8` | `9,336 B` | `6` | `6` | `112` | `61,042` | `116,436` | `15,000,000` | `1,005 ms` | **ACCEPTED** |
| `KCC20FanIn8` | `9,336 B` | `8` | `8` | `136` | `81,159` | `155,070` | `19,383,750` | `384 ms` | **ACCEPTED** |
| `KCC20FanIn8` | `9,336 B` | `8` | `1` | `120` | `77,450` | `152,356` | `19,044,500` | `255 ms` | **ACCEPTED** |
| `KCC20FanIn9` | `10,397 B` | `9` | `9` | `160` | `100,765` | `193,482` | `24,185,250` | `259 ms` | **ACCEPTED** |
| `KCC20FanIn10Out2` | `8,938 B` | `10` | `2` | `140` | `93,055` | `182,638` | `22,829,750` | `258 ms` | **ACCEPTED** |

**What we observed:**
- `nodeMass` scales linearly at `+19,314` per covenant input/output pair on the `9,336 B` script (`~1.90×` `wasmMass`).
- `KCC20FanIn9` (`10,397 B` redeem script) confirmed cleanly in `259 ms`, proving `kaspad v2.3.0` accepts P2SH redeem scripts above `10,000 B`.
- At `N = 9` (`9:9`) and `N = 10` (`10:2`), `nodeMass` is `193,482` and `182,638` (`~36–39%` of the `500,000` transaction mass cap).

---

## 2. Track 2 — Fee-Helper Audit, Hardening & Live `v2.3.0` Congestion Proof

### Audit & Patch
We audited fee estimation and congestion helpers across `sixpack.wtf`, `pow-rail`, `kas-vault-lab`, and `kaspa-ots-note`:
- `pow-rail`, `kas-vault-lab`, `kaspa-ots-note`, and `sixpack.wtf/faucet/fee-rate.mjs` do not gate congestion on `mempoolSize`.
- `sixpack.wtf/1984/congestion-fee.mjs` previously set `congested: Number(agreed && agreed.mempool) >= MEMPOOL_MARK` (`50,000`). Because `kaspad v2.3.0` omits `mempoolSize` from `getServerInfo()` and returns `0` from `getMempoolEntries()`, `squarePlan().congested` stayed `false` under load.
- We hardened `1984/congestion-fee.mjs` and `1984/peg-chain.mjs` so `quoteFromEstimate()` tracks `mempoolKnown` and `squarePlan()` treats `getFeeEstimate()` (`normalBuckets[0]` / `priorityBucket` >= `1.25× STANDARD_FEE_RATE`) as authoritative for congestion (`congestedBy: "fee_estimate" | "mempool" | "both" | "none"`), remaining 100% backwards-compatible with `v2.1.0`. All `19/19` unit tests in `1984/congestion-fee.test.mjs` and `1984/dex-pool.test.mjs` pass.

### Live `v2.3.0` Burst Proof
- **Baseline:** `getServerInfo().mempoolSize` = `OMITTED`, `getMempoolEntries()` = `0`, `quote.mempoolKnown = false`, `squarePlan.rate = 8,700`, `congested = false`, `congestedBy = "none"`.
- **Burst (`180 × 64 KB`, `11.25 MB`, `0` errs, `1,856 ms`, `97 tx/s`):** `peakMempoolEntries = 0`, `peakNormal = 123.90`, `peakPriority = 137.09`. Hardened `squarePlan` flagged `congested = true` (`congestedBy = "fee_estimate"`) on `6/9` mid-burst samples and escalated `rate` to `10,780` sompi/gram.
- **Mid-burst confirmation:** Hardened-quote tx (`rate = 10,769`, `fee = 22,614,900` sompi) confirmed in `625 ms` alongside a `1×` control tx (`625 ms`).
- **Bonus RPC observation:** Single-txid `getMempoolEntry({ transactionId })` returned `found: true` (`keys: ["mempoolEntry"]`) mid-burst, confirming that `peg-chain.mjs`'s `mempoolHas()` single-tx lookup still works on `v2.3.0` even while `getMempoolEntries()` returns `0`.

---

## 3. Track 3 — Live Adversarial & Congestion Stress of `AmmPool.sil` (`1984/dex-pool.mjs` AMM)

We wrote and compiled `1984/covenant/AmmPool.sil` (`281 B` bytecode), enforcing constant-product `x * y >= k` with configurable `feeBps = 30` (`0.30%` LP fee), carrier floor `0.2 tKAS`, `validateOutputState` self-continuation, and LP-owner `close(sig)`.

- **Genesis:** `10 tKAS` / `100,000` classroom K Dollar cents (`feeBps = 30`), confirmed in `124 ms`.
- **5/5 Adversarial On-Chain Rejections (`script ran, but verification failed`):**
  1. `k`-invariant violation (`+0.5 tKAS` for `-10,000` cents, dropping `k` by `5.5%`): **REJECTED**
  2. Fee-skimming / underpayment (exact zero-fee `dex-pool.mjs` `quotePayForOut`, skipping `30 bps` LP fee): **REJECTED**
  3. Unauthorized reserve drain (`tx.outputs[0]` redirected to attacker P2PK): **REJECTED**
  4. Wrong-owner continuation (`tx.outputs[0]` redirected to `AmmPool` with attacker `lpOwner`): **REJECTED**
  5. Unauthorized `close(attackerSig)`: **REJECTED**
- **3/3 Honest Live Swaps & Clean Close:**
  1. **Swap 1 (`tKAS -> token`):** `+1.0 tKAS` -> `9,066` cents out (vs `9,090` zero-fee `dex-pool.mjs` `quoteBuy`), reserves `11.0 tKAS / 90,934` cents, confirmed in `767 ms`.
  2. **Swap 2 (`token -> tKAS`):** `+5,000` cents -> `0.57168027 tKAS` out, reserves `10.42831973 tKAS / 95,934` cents, confirmed in `879 ms`.
  3. **Swap 3 (`tKAS -> token` under `64 KB` congestion burst using hardened `squarePlan`):** Live `squarePlan` escalated to `rate = 10,586` (`congested = true`, `congestedBy = "fee_estimate"`, `normal = 121.67`, `priority = 133.11`), `+0.5 tKAS`, reserves `10.92831973 tKAS / 91,558` cents, confirmed in `374 ms`.
  4. **Clean LP Close (`close(lpSig)`):** Reclaimed `100%` of pool reserves (`10.92831973 tKAS`) in `248 ms`.

---

## 4. Sweep & Cleanup
- Swept `100%` of ephemeral P2PK UTXOs back to the desk wallet across all 6 ephemeral roles (`0` UTXOs and `0.0000 tKAS` remaining).
- Removed all temporary directories, archives, and key files on both the Windows node host and the Linux box.
