/** 1984 HTTP. Testnet-10 only. Village ledger on disk. tKAS reads and payouts go through the node. */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchBalance, fetchKoni, fetchPrice, fetchTx, paymentFromTx, resolveName } from "./chain.mjs";
import { lookupSquareName, publicKnsIndex, recordSquareName } from "./kns-index.mjs";
import { applyAccept, applyHandshake, applyMessage, publicChat } from "./kachat.mjs";
import { applyVaultSave, applyVaultSeal, publicVaults } from "./vault.mjs";
import { accountNames, applyClaim, applyDefault, applyDisplay, applyInscribed, applyOfferBuy, applySite, normalizeLabel, publicSites } from "./layer.mjs";
import { applySeal, decryptNote, encryptNote } from "./seal.mjs";
import { lookupAccepted, warmNodeWindow } from "./node-tx.mjs";
import { guestDesk, GUEST_FUND_SOMPI } from "./guest.mjs";
import { pageFeeRate } from "../faucet/fee-rate.mjs";
import {
  applyConvert,
  applyExchange,
  applyFreeze,
  applyPractice,
  applyPromise,
  applyRedeem,
  applyRules,
  applySnap,
  applyOlafBuy,
  applyOlafSend,
  claimOlaf,
  holdOlafPayment,
  applySpend,
  applyPaperBuy,
  applyPaperSell,
  applyPaperTransfer,
  applyPaperQuote,
  applyPaperOpen,
  applyPaperFill,
  applyPaperCancel,
  applyPaperRedeem,
  applyStreamBuy,
  applyToken,
  ensureOlaf,
  applyWithdrawPromise,
  attachTxid,
  checkRules,
  freshState,
  planSnap,
  publicAccount,
  publicDex,
  publicHunts,
  streamOwns,
  publicMints,
  publicOffers,
  publicPaper,
  applyDexPut,
  applyDexBuy,
  applyDexTransfer,
  applyDexTake,
  applyDexRegister,
  applyDexPairPut,
  applyDexPairSwap,
  applyDexMoveReserve,
  applyFiatSwap,
} from "./ledger.mjs";
import { AMM_PAIR, describeSwap, getPair, quotePayForOut, readDex, shorlessQuoteForConvert, shorlessQuoteForOpen, shorlessQuoteForPut, shorlessQuoteForSpend, shorlessQuoteForTake, sideOf } from "./dex-pool.mjs";
import { ACTION_CAP, ACTION_WINDOW_MS } from "./action-cap.mjs";
import { BENCH, POST, REPOS } from "./links.mjs";
import {
  canonical,
  domainHex,
  fileStore,
  memoryStore,
  readBondFile,
  readKeyFile,
  signStatementText,
  statementBody,
  utcDay,
} from "./statement.mjs";
import {
  GUEST_DISCLAIMER,
  RESERVE,
  assertNotMainnetNetwork,
  assertTestnet,
  centsForSompi,
  classroomRail,
  dayKey,
  parseDollars,
  parseTkas,
  sompiForCents,
} from "./money.mjs";
import { mintKusd, redeemKusd, sendKusd } from "./kusd.mjs";
import { createPegLock } from "./peg-chain.mjs";
import { openGuestLock, settleExchange, settleFreeze, settleRedeem, settleSpend } from "./peg-flow.mjs";
import { addTitle, mediaName, normalizeShare, publicStream, removeTitle, titleById } from "./stream-book.mjs";
import { OLAF_DECIMALS } from "./kcc20.mjs";
import { OLAF_NOTE } from "./olaf-note.mjs";
import { assertDepositNote, publicPool } from "./olaf-pool.mjs";
import {
  signFloorOpen,
  signFloorQuote,
  signPaperCancel,
  signPaperFill,
  signPaperRedeem,
  signPaperTransfer,
  verifyFloorOpen,
  verifyPaperCancel,
  verifyPaperFill,
  verifyPaperRedeem,
  verifyPaperTransfer,
} from "./floor-oracle.mjs";
import { escrowById, paperById, pruneOrphanShares, quoteCents } from "./paper.mjs";
import { HUNTS, SHOPS, itemBySku, shopById } from "./world.mjs";

const DISCLAIMER =
  "Testnet-14 tags. Not dollars. Not Tether. Not a SEPA rail. Mainnet wallets are refused. Miner fee is always KAS.";

function clone(state) {
  return structuredClone(state);
}

export function create1984Service(deps) {
  let state = deps.load() || freshState();
  const born = ensureOlaf(state, typeof deps.now === "function" ? deps.now() : 0);
  state = born.state;
  const pruned = pruneOrphanShares(state);
  if ((born.retired || pruned) && typeof deps.save === "function") deps.save(state);
  let lock = Promise.resolve();
  let swapChain = Promise.resolve();
  function enqueueSwap(run) {
    const next = swapChain.then(run, run);
    swapChain = next.then(() => undefined, () => undefined);
    return next;
  }
  let oracle = { price: 0, at: 0 };
  const hits = new Map();
  const streamTickets = new Map();
  const mediaDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "stream-media");
  const inscribing = new Set();
  const sealing = new Set();
  const pegging = new Map();

  function sharePeg(key, rail, sompiText, run) {
    const previous = pegging.get(key);
    if (previous && previous.rail === rail && previous.sompi === sompiText) return previous.promise;
    let release;
    const opened = new Promise((resolve) => {
      release = resolve;
    });
    const entry = { rail, sompi: sompiText, promise: null };
    entry.promise = opened.then(async () => {
      if (previous) await previous.promise.catch(() => {});
      return run();
    }).finally(() => {
      if (pegging.get(key) === entry) pegging.delete(key);
    });
    pegging.set(key, entry);
    release();
    return entry.promise;
  }

  const railChain = new Map();

  /** One covenant rail at a time. The inclusion wait stays off the square queue. */
  function chainRail(key, run) {
    const previous = railChain.get(key) || Promise.resolve();
    const next = previous.catch(() => {}).then(run);
    const settled = next.then(
      () => {},
      () => {}
    );
    railChain.set(key, settled);
    settled.finally(() => {
      if (railChain.get(key) === settled) railChain.delete(key);
    });
    return next;
  }

  function attachShorless(body, input) {
    if (!body) return body;
    try {
      const shorless = shorlessQuoteForConvert({
        state,
        sompi: input.sompi || 0n,
        cents: input.cents || 0n,
        from: input.from || "kas",
        to: input.to || "poc",
        oracle: input.usd,
      });
      return { ...body, shorless, quote: body.quote || shorless };
    } catch {
      return body;
    }
  }

  function swapBody(result, quote) {
    const tagged = quote && quote.payLabel ? { ...quote, via: quote.via || quote.kind || "amm" } : quote;
    return { ...result, quote: tagged, shorless: tagged };
  }
  function attachQuote(body, quote) {
    if (!body || !quote || !quote.payLabel) return body;
    return { ...body, shorless: quote, quote: body.quote || quote };
  }

  const pause = deps.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));

  function queue(fn) {
    const run = lock.then(fn, fn);
    lock = run.then(
      () => {},
      () => {}
    );
    return run;
  }

  async function price() {
    const now = deps.now();
    if (oracle.price > 0 && now - oracle.at < 60_000) return oracle.price;
    const next = await fetchPrice(deps.fetch);
    oracle = { price: next, at: now };
    return next;
  }

  function limit(ip) {
    const now = deps.now();
    if (hits.size > 512) {
      for (const [key, old] of hits) {
        if (now - old.t > ACTION_WINDOW_MS) hits.delete(key);
      }
    }
    let row = hits.get(ip);
    if (!row) {
      if (hits.size >= 4096) throw new Error(`Slow down. The square allows ${ACTION_CAP} actions a minute.`);
      row = { n: 0, t: now };
    }
    if (now - row.t > ACTION_WINDOW_MS) {
      row.n = 0;
      row.t = now;
    }
    row.n += 1;
    hits.set(ip, row);
    if (row.n > ACTION_CAP) throw new Error(`Slow down. The square allows ${ACTION_CAP} actions a minute.`);
  }

  function guard(body) {
    assertNotMainnetNetwork(body && body.network);
    return assertTestnet(body && body.address);
  }

  function fail(status, message) {
    const err = new Error(message);
    err.status = status;
    throw err;
  }

  function squareIsOpen() {
    if (typeof deps.squareOpen === "boolean") return deps.squareOpen;
    const raw = process.env.SQUARE_OPEN;
    if (raw == null || String(raw).trim() === "") return true;
    return raw === "1" || String(raw).toLowerCase() === "true";
  }

  function assertOpen() {
    if (!squareIsOpen()) fail(503, "Closed until further notice.");
  }

  async function assertWriter(address, token) {
    assertOpen();
    const guests = deps.guests;
    if (!guests || typeof guests.sessionKey !== "function") {
      fail(401, "A pasted address can read this square. It cannot change the books.");
    }
    try {
      await guests.sessionKey({ token, address });
    } catch (err) {
      fail(401, (err && err.message) || "This test tab does not match that address.");
    }
  }

  async function squareResolve(name) {
    let official = null;
    let quiet = false;
    try {
      official = await resolveName(String(name || ""), deps.fetch);
    } catch (err) {
      const msg = String((err && err.message) || "");
      if (/mainnet|Type a \.kas name/i.test(msg)) throw err;
      quiet = true;
    }
    if (official && official.address) {
      return {
        found: { domain: official.domain, address: official.address, index: "kns" },
        quiet: false,
      };
    }
    const row = lookupSquareName(state, name);
    if (row) {
      return {
        found: { domain: row.name + ".kas", address: row.owner, index: "square", inscriptionId: row.inscriptionId },
        quiet,
      };
    }
    return { found: null, quiet };
  }

  async function layerGate(name, address) {
    const hit = await squareResolve(name);
    const who = String(address || "").toLowerCase();
    if (hit.found && hit.found.index === "kns") {
      if (hit.found.address.toLowerCase() !== who) {
        throw new Error("That name is already on the KNS testnet index for another address.");
      }
      return hit;
    }
    if (hit.found && hit.found.index === "square") {
      if (hit.found.address.toLowerCase() === who) return hit;
      throw new Error("That name is already on this square's index for another address.");
    }
    if (hit.quiet) {
      throw new Error("The KNS testnet index did not confirm this address owns that name.");
    }
    throw new Error("Own this name on the KNS testnet index before you customize it. The KNS app registers it. This desk does not.");
  }

  function withVerified(base, hit, name, address, now) {
    if (!hit || !hit.found || hit.found.index !== "kns") return base;
    if (String(hit.found.address || "").toLowerCase() !== String(address || "").toLowerCase()) return base;
    const noted = recordSquareName(base, { name, owner: address, source: "kns" }, now);
    return noted.conflict ? base : noted.state;
  }

  async function payment(address, txid, need, opts) {
    const lastTry = !!(opts && opts.publicList);
    if (deps.lookupTx) {
      try {
        return paymentFromTx(await deps.lookupTx(txid), address, need);
      } catch (err) {
        const msg = String((err && err.message) || "");
        if (/not accepted yet/i.test(msg) || (!lastTry && /not on Testnet 1[04] yet/i.test(msg))) throw err;
        if (!/not on Testnet 1[04] yet/i.test(msg)) throw err;
      }
    }
    const tx = await fetchTx(txid, deps.fetch);
    return paymentFromTx(tx, address, need);
  }

  async function waitPayment(address, txid, need) {
    let last = new Error("That transaction is not on Testnet 14 yet.");
    const tries = deps.txTries || 80;
    for (let i = 0; i < tries; i += 1) {
      try {
        return await payment(address, txid, need, { publicList: i === tries - 1 });
      } catch (err) {
        last = err;
        const msg = String((err && err.message) || "");
        if (!/not on Testnet 1[04] yet|not accepted yet/i.test(msg)) throw err;
        if (i === tries - 1) break;
        await pause(20);
      }
    }
    if (/not on Testnet 1[04] yet/i.test(String((last && last.message) || ""))) {
      throw new Error(
        "That payment is not in the recent Testnet 14 blocks. The public transaction list is behind. Wait and lock again."
      );
    }
    throw last;
  }

  function statementStore() {
    if (deps.statementStore) return deps.statementStore;
    if (process.env.STATEMENT_DIR) return fileStore(process.env.STATEMENT_DIR);
    if (!deps._statementMemory) deps._statementMemory = memoryStore();
    return deps._statementMemory;
  }

  function bondCard() {
    if (deps.bond) return deps.bond;
    if (process.env.STATEMENT_BOND_FILE) return readBondFile(process.env.STATEMENT_BOND_FILE);
    return { id: "", outpoint: "", status: "gone" };
  }

  function attesterHex() {
    if (typeof deps.attesterKey === "string") return deps.attesterKey;
    if (process.env.STATEMENT_KEY) return readKeyFile(process.env.STATEMENT_KEY);
    return "";
  }

  function publicStatement(record, extra) {
    return {
      ok: true,
      network: "testnet-14",
      day: String(record.day),
      domain: record.domain,
      text: record.text,
      body: record.body,
      statement: record.statement,
      signature: record.signature || "",
      attester: record.attester || "",
      bond: record.bond || bondCard(),
      signed: !!record.signature,
      ...(extra || {}),
    };
  }

  async function statementOf(query) {
    const raw = query.get("day");
    const day = raw == null || String(raw).trim() === "" ? utcDay(deps.now()) : Number(raw);
    if (!Number.isInteger(day) || day < 0) throw new Error("Type the UTC day number.");
    const store = statementStore();
    const saved = store.read(day);
    const text = canonical(await statementBody(state, day));
    if (saved && saved.signature) {
      const moved = saved.text !== text;
      return { status: 200, body: publicStatement(saved, moved ? { booksMoved: true } : {}) };
    }
    const key = attesterHex();
    if (!key) {
      return {
        status: 200,
        body: publicStatement({
          day: String(day),
          domain: domainHex(),
          text,
          body: "",
          statement: "",
          signature: "",
          attester: "",
          bond: bondCard(),
        }),
      };
    }
    const signed = await signStatementText({ keyHex: key, text, day });
    const record = { ...signed, bond: bondCard() };
    store.write(day, record);
    return { status: 200, body: publicStatement(record) };
  }

  function guestApi() {
    if (!deps.guests) throw new Error("Test login is not available on this server.");
    return deps.guests;
  }

  async function guestCall(pathname, body, ip) {
    assertNotMainnetNetwork(body && body.network);
    const housekeeping = pathname === "/api/1984/guest/keep" || pathname === "/api/1984/guest/close";
    if (!housekeeping) assertOpen();
    const guests = guestApi();
    if (pathname === "/api/1984/guest") {
      if (body && body.progress === true && typeof guests.start === "function") {
        const started = guests.start({ ip, life: body.life, browser: body.browser });
        if (!started || started.key || started.privateKey) throw new Error("Test login refused to start.");
        return { status: 202, body: started };
      }
      const opened = await guests.open({ ip, life: body.life, browser: body.browser });
      if (!opened || opened.key || opened.privateKey) throw new Error("Test login refused to start.");
      return { status: 200, body: opened };
    }
    const address = assertTestnet(body && body.address);
    if (pathname === "/api/1984/guest/keep") {
      return { status: 200, body: await guests.keep({ token: body.token, address, life: body.life }) };
    }
    if (pathname === "/api/1984/guest/close") {
      return { status: 200, body: await guests.close({ token: body.token, address, life: body.life }) };
    }
    if (pathname === "/api/1984/guest/spend") {
      if (body.shop === "paper") throw new Error("Paper is bought on the paper desk.");
      const shop = shopById(body.shop);
      const item = shop && itemBySku(shop.id, body.sku);
      if (!item) throw new Error("That item is not on this counter.");
      const rail = classroomRail(body.rail || "kas");
      const now = deps.now();
      if (rail === "poc" || rail === "kusdt") {
        const account = state.accounts[address] || { rules: {}, spentDay: "", spentCents: "0" };
        const gate = checkRules(
          account,
          { shop: shop.id, rail, cents: item.cents, confirmed: !!body.confirmed },
          dayKey(now)
        );
        if (gate.needsConfirm) {
          return {
            status: 409,
            body: {
              ok: false,
              needsConfirm: true,
              cents: item.cents,
              error: "This is over your confirm line. Confirm it to pay.",
            },
          };
        }
        const water = shop.id === "cafe" && item.sku === "water";
        const prepaid = await chainRail(address.toLowerCase() + ":" + rail, () =>
          settleSpend({
            pegLock: deps.pegLock,
            guests,
            address,
            token: body.token,
            rail,
            cents: BigInt(item.cents),
            now,
            water,
            getState: () => state,
            setState: (next) =>
              queue(async () => {
                state = typeof next === "function" ? next(state) : next;
                deps.save(state);
              }),
          })
        );
        let usd = null;
        try {
          usd = await price();
        } catch (_) {}
        return queue(async () => {
          const out = applySpend(
            state,
            {
              address,
              shop: shop.id,
              sku: item.sku,
              rail,
              confirmed: true,
              prepaidCents: prepaid && prepaid.prepaidCents,
              chainSompi: prepaid && prepaid.chainSompi,
              chainTxid: prepaid && prepaid.chainTxid,
            },
            now
          );
          if (out.result && out.result.needsConfirm) return { status: 409, body: out.result };
          state = out.state;
          deps.save(state);
          return {
            status: 200,
            body: attachQuote(
              { ...out.result, txids: prepaid && prepaid.txids, peg: !!(prepaid && prepaid.peg) },
              shorlessQuoteForSpend({ cents: BigInt(item.cents), shop: shop.id, sku: item.sku, oracle: usd || null })
            ),
          };
        });
      }
      const usd = await price();
      const account = state.accounts[address] || { rules: {}, spentDay: "", spentCents: "0" };
      const gate = checkRules(
        account,
        { shop: shop.id, rail: "kas", cents: item.cents, confirmed: !!body.confirmed },
        dayKey(now)
      );
      if (gate.needsConfirm) {
        return {
          status: 409,
          body: {
            ok: false,
            needsConfirm: true,
            cents: item.cents,
            error: "This is over your confirm line. Confirm it to pay.",
          },
        };
      }
      const need = sompiForCents(item.cents, usd);
      const water = shop.id === "cafe" && item.sku === "water";
      const paid = await guests.pay({ token: body.token, address, sompi: need, water });
      const seen = await waitPayment(address, paid.txid, need);
      return queue(async () => {
        const out = applySpend(
          state,
          {
            address,
            shop: shop.id,
            sku: item.sku,
            rail: "kas",
            confirmed: true,
            payment: seen,
            usdPerKas: usd,
          },
          now
        );
        state = out.state;
        deps.save(state);
        return {
          status: 200,
          body: attachQuote(
            out.result,
            shorlessQuoteForSpend({ sompi: need, shop: shop.id, sku: item.sku, oracle: usd || null })
          ),
        };
      });
    }
    if (pathname === "/api/1984/guest/hunt/promise") {
      await guests.keep({ token: body.token, address, life: body.life });
      return queue(async () => {
        const out = applyPromise(
          state,
          { address, hunt: body.hunt, rail: body.rail, need: body.need, confirmed: !!body.confirmed },
          deps.now()
        );
        if (out.result && out.result.needsConfirm) return { status: 409, body: out.result };
        state = out.state;
        deps.save(state);
        return { status: 200, body: out.result };
      });
    }
    if (pathname === "/api/1984/guest/hunt/snap") {
      await guests.keep({ token: body.token, address, life: body.life });
      const now = deps.now();
      const plan = await queue(async () => planSnap(state, { address, hunt: body.hunt }, now));
      let payment = null;
      let usd = 0;
      if (plan.ready) {
        usd = await price();
        const need = sompiForCents(plan.cents, usd);
        const paid = await guests.pay({ token: body.token, address, sompi: need });
        payment = await waitPayment(address, paid.txid, need);
      }
      return queue(async () => {
        const out = applySnap(state, { address, hunt: body.hunt, payment, usdPerKas: usd }, now);
        if (out.result && out.result.needsConfirm) return { status: 409, body: out.result };
        state = out.state;
        deps.save(state);
        return { status: 200, body: out.result };
      });
    }
    if (pathname === "/api/1984/guest/mint" || pathname === "/api/1984/guest/convert") {
      const usd = await price();
      let sompi = parseTkas(body.amount);
      body = { ...body, rail: classroomRail(pathname === "/api/1984/guest/mint" ? "kdollar" : body.rail) };
      if (body.rail !== "olaf") {
        const minted = centsForSompi(sompi, usd);
        if (minted <= 0n) {
          const need = sompiForCents(1n, usd);
          if (need > 0n) sompi = need;
        }
      }
      if (body.rail === "olaf") {
        const cents = centsForSompi(sompi, usd);
        if (cents <= 0n) throw new Error("That payment is too small at the live price to buy 0.01 OLAF.");
        if (!body.note) {
          return { status: 200, body: { ok: false, ready: true, cents: String(cents), sompi: String(sompi) } };
        }
        assertDepositNote(body.note, cents, sompi);
        const paid = await guests.pay({ token: body.token, address, sompi });
        const seen = await waitPayment(address, paid.txid, sompi);
        return queue(async () => {
          try {
            const out = applyOlafBuy(state, { address, payment: seen, usdPerKas: usd, note: body.note }, deps.now());
            state = out.state;
            deps.save(state);
            return { status: 200, body: out.result };
          } catch (err) {
            try {
              const out = holdOlafPayment(state, { address, payment: seen, usdPerKas: usd }, deps.now());
              state = out.state;
              deps.save(state);
              return { status: 200, body: out.result };
            } catch {
              throw err;
            }
          }
        });
      }
      if (deps.pegLock) {
        const key = address.toLowerCase();
        const locked = await sharePeg(key, String(body.rail || ""), sompi.toString(), () =>
          openGuestLock({
            pegLock: deps.pegLock,
            guests,
            address,
            token: body.token,
            rail: body.rail,
            sompi,
            usdPerKas: usd,
            now: deps.now(),
            getState: () => state,
            setState: (next) =>
              queue(async () => {
                state = typeof next === "function" ? next(state) : next;
                deps.save(state);
              }),
          })
        );
        if (locked && locked.body) {
          locked.body = attachShorless(locked.body, { sompi, from: "kas", to: "poc", usd });
        }
        return locked;
      }
      const paid = await guests.pay({ token: body.token, address, sompi });
      const seen = await waitPayment(address, paid.txid, sompi);
      return queue(async () => {
        const out = applyConvert(state, { address, rail: body.rail, payment: seen, usdPerKas: usd }, deps.now());
        state = out.state;
        deps.save(state);
        return { status: 200, body: attachShorless(out.result, { sompi, from: "kas", to: "poc", usd }) };
      });
    }
    if (pathname === "/api/1984/guest/stream/buy") {
      return await buyStream(address, body, true);
    }
    if (pathname === "/api/1984/guest/paper/buy") {
      return await buyPaper(address, body, true);
    }
    if (pathname === "/api/1984/guest/paper/sell") {
      return await sellPaper(address, body);
    }
    if (pathname === "/api/1984/guest/paper/transfer") {
      return await transferPaper(address, body);
    }
    if (pathname === "/api/1984/guest/paper/quote") {
      return await quotePaper(body);
    }
    if (pathname === "/api/1984/guest/paper/open") {
      return await openPaper(address, body, true);
    }
    if (pathname === "/api/1984/guest/paper/fill") {
      return await fillPaper(address, body);
    }
    if (pathname === "/api/1984/guest/paper/cancel") {
      return await cancelPaper(address, body);
    }
    if (pathname === "/api/1984/guest/paper/redeem") {
      return await redeemPaper(address, body);
    }
    if (pathname === "/api/1984/guest/pool/put") {
      return await putPool(address, body, true);
    }
    if (pathname === "/api/1984/guest/pool/buy") {
      return await buyPool(address, body, true);
    }
    if (pathname === "/api/1984/guest/pool/transfer") {
      return await transferPool(address, body);
    }
    if (pathname === "/api/1984/guest/pool/take") {
      return await takePool(address, body);
    }
    if (pathname === "/api/1984/guest/pool/quote") {
      return await quotePool(body);
    }
    if (pathname === "/api/1984/guest/pool/register") {
      return await registerPool(address, body);
    }
    if (pathname === "/api/1984/guest/pool/pair-put") {
      return await putPair(address, body, true);
    }
    if (pathname === "/api/1984/guest/pool/move") {
      return await movePoolReserve(address, body);
    }
    return { status: 404, body: { ok: false, error: "Not found." } };
  }

  function ownedStreamIds(address) {
    if (!address) return [];
    try {
      const clean = assertTestnet(address);
      const account = state.accounts[clean.toLowerCase()];
      return account && Array.isArray(account.stream) ? account.stream : [];
    } catch {
      return [];
    }
  }

  function issueStreamTicket(file) {
    const name = mediaName(file);
    if (!name) throw new Error("That film is not on this desk.");
    const full = path.join(mediaDir, name);
    if (!full.startsWith(mediaDir) || !fs.existsSync(full)) {
      throw new Error("That film is not on this desk yet.");
    }
    const now = deps.now();
    for (const [key, row] of streamTickets) {
      if (!row || row.exp < now) streamTickets.delete(key);
    }
    const ticket = crypto.randomBytes(18).toString("base64url");
    streamTickets.set(ticket, { file: name, exp: now + 2 * 60 * 60 * 1000 });
    return "/api/1984/stream/file/" + ticket;
  }

  function playLink(row, address) {
    const free = !!row.free || Number(row.cents) <= 0;
    const owned = !!(address && streamOwns(state, address, row.id));
    if (!free && !owned) return { locked: true, cents: Number(row.cents) || 0 };
    if (row.file) return { locked: false, src: issueStreamTicket(row.file) };
    if (row.src) return { locked: false, src: row.src };
    throw new Error("That title has no video.");
  }

  async function buyStream(address, body, guest) {
    const row = titleById(state, body && body.id);
    if (!row) throw new Error("That title is not on SI stream.");
    if (row.file) {
      const name = mediaName(row.file);
      const full = name ? path.join(mediaDir, name) : "";
      if (!name || !full.startsWith(mediaDir) || !fs.existsSync(full)) {
        throw new Error("That film is not on this desk yet.");
      }
    }
    if (row.free || Number(row.cents) <= 0) throw new Error("This title is free. Play it.");
    const rail = body && body.rail;
    const already = streamOwns(state, address, row.id);
    if (already) {
      return {
        status: 200,
        body: {
          ok: true,
          already: true,
          account: publicAccount(state, address),
          ...playLink(row, address),
        },
      };
    }
    const usd = rail === "kas" ? await price() : 0;
    let pay = null;
    if (rail === "kas") {
      const gate = checkRules(
        state.accounts[address.toLowerCase()] || { rules: {}, spentDay: "", spentCents: "0" },
        { shop: "sistream", rail: "kas", cents: row.cents, confirmed: !!(body && body.confirmed) },
        dayKey(deps.now())
      );
      if (gate.needsConfirm) {
        return {
          status: 409,
          body: { ok: false, needsConfirm: true, cents: row.cents, error: "This is over your confirm line. Confirm it to pay." },
        };
      }
      if (guest) {
        const need = sompiForCents(row.cents, usd);
        const paid = await guestApi().pay({ token: body.token, address, sompi: need });
        pay = await waitPayment(address, paid.txid, need);
      } else {
        const pasted = String((body && body.txid) || "").trim();
        if (!pasted) {
          return {
            status: 200,
            body: { ok: false, ready: true, cents: row.cents, sompi: sompiForCents(row.cents, usd).toString() },
          };
        }
        pay = await waitPayment(address, pasted, sompiForCents(row.cents, usd));
      }
    }
    return await queue(async () => {
      let prepaid = null;
      if (rail === "poc" || rail === "kusdt") {
        const account = state.accounts[address.toLowerCase()] || { rules: {}, spentDay: "", spentCents: "0" };
        const gate = checkRules(
          account,
          { shop: "sistream", rail, cents: row.cents, confirmed: !!(body && body.confirmed) },
          dayKey(deps.now())
        );
        if (gate.needsConfirm) {
          return {
            status: 409,
            body: { ok: false, needsConfirm: true, cents: row.cents, error: "This is over your confirm line. Confirm it to pay." },
          };
        }
        prepaid = await settleSpend({
          pegLock: deps.pegLock,
          guests: deps.guests,
          address,
          token: body.token,
          rail,
          cents: BigInt(row.cents),
          now: deps.now(),
          getState: () => state,
          setState: (next) => {
            state = typeof next === "function" ? next(state) : next;
            deps.save(state);
          },
        });
      }
      const out = applyStreamBuy(
        state,
        {
          address,
          id: row.id,
          title: row.title,
          cents: row.cents,
          rail,
          confirmed: !!(body && body.confirmed),
          payment: pay,
          usdPerKas: usd,
          prepaidCents: prepaid && prepaid.prepaidCents,
          chainSompi: prepaid && prepaid.chainSompi,
          chainTxid: prepaid && prepaid.chainTxid,
          inputs: body && body.inputs,
          change: body && body.change,
        },
        deps.now()
      );
      if (out.result && out.result.needsConfirm) return { status: 409, body: out.result };
      state = out.state;
      deps.save(state);
      const link = out.result.ok ? playLink(row, address) : {};
      return {
        status: 200,
        body: { ...out.result, ...link, txids: prepaid && prepaid.txids, peg: !!(prepaid && prepaid.peg) },
      };
    });
  }

  async function buyPaper(address, body, guest) {
    const row = paperById(body && body.paper);
    if (!row) throw new Error("That paper is not on this floor.");
    const shares = BigInt(body && body.shares);
    if (shares <= 0n) throw new Error("Type a share count above zero.");
    const rail = classroomRail(body && body.rail);
    const now = deps.now();
    const quote = await queue(async () => quoteCents(state, row.id));
    const cents = quote * shares;
    let usd = null;
    try {
      usd = await price();
    } catch (_) {}
    let pay = null;
    if (rail === "kas") {
      const gate = await queue(async () => {
        const account = state.accounts[address.toLowerCase()] || { rules: {}, spentDay: "", spentCents: "0" };
        return checkRules(account, { shop: "paper", rail: "kas", cents, confirmed: !!(body && body.confirmed) }, dayKey(now));
      });
      if (gate.needsConfirm) {
        return {
          status: 409,
          body: { ok: false, needsConfirm: true, cents: String(cents), error: "This is over your confirm line. Confirm it to pay." },
        };
      }
      const need = sompiForCents(cents, usd);
      if (guest) {
        const paid = await guestApi().pay({ token: body.token, address, sompi: need });
        pay = await waitPayment(address, paid.txid, need);
      } else {
        const pasted = String((body && body.txid) || "").trim();
        if (!pasted) {
          return { status: 200, body: { ok: false, ready: true, cents: String(cents), sompi: need.toString(), quote: String(quote) } };
        }
        pay = await waitPayment(address, pasted, need);
      }
    }
    let prepaid = null;
    if (rail === "poc" || rail === "kusdt") {
      const gate = await queue(async () => {
        const account = state.accounts[address.toLowerCase()] || { rules: {}, spentDay: "", spentCents: "0" };
        return checkRules(account, { shop: "paper", rail, cents, confirmed: !!(body && body.confirmed) }, dayKey(now));
      });
      if (gate.needsConfirm) {
        return {
          status: 409,
          body: { ok: false, needsConfirm: true, cents: String(cents), error: "This is over your confirm line. Confirm it to pay." },
        };
      }
      prepaid = await chainRail(address.toLowerCase() + ":" + rail, () =>
        settleSpend({
          pegLock: deps.pegLock,
          guests: deps.guests,
          address,
          token: body.token,
          rail,
          cents,
          now,
          water: false,
          getState: () => state,
          setState: (next) =>
            queue(async () => {
              state = typeof next === "function" ? next(state) : next;
              deps.save(state);
            }),
        })
      );
    }
    return await queue(async () => {
      const out = applyPaperBuy(
        state,
        {
          address,
          paper: row.id,
          shares: String(shares),
          rail,
          confirmed: !!(body && body.confirmed),
          payment: pay,
          usdPerKas: usd,
          prepaidCents: prepaid && prepaid.prepaidCents,
          chainSompi: prepaid && prepaid.chainSompi,
          chainTxid: prepaid && prepaid.chainTxid,
        },
        now
      );
      if (out.result && out.result.needsConfirm) return { status: 409, body: out.result };
      state = out.state;
      deps.save(state);
      const paidSompi = pay && pay.paid ? BigInt(pay.paid) : 0n;
      const credited = BigInt((out.result && out.result.cents) || cents || 0);
      return {
        status: 200,
        body: attachShorless(
          { ...out.result, txids: prepaid && prepaid.txids, peg: !!(prepaid && prepaid.peg) },
          rail === "kas"
            ? { sompi: paidSompi, from: "kas", to: "poc", usd: usd || null }
            : { cents: credited, from: "poc", to: "kas", usd: usd || null }
        ),
      };
    });
  }

  async function sellPaper(address, body) {
    let usd = null;
    try {
      usd = await price();
    } catch (_) {}
    return await queue(async () => {
      const out = applyPaperSell(
        state,
        { address, paper: body.paper, shares: body.shares, rail: classroomRail(body.rail) },
        deps.now()
      );
      state = out.state;
      deps.save(state);
      const credited = BigInt((out.result && out.result.cents) || 0);
      return {
        status: 200,
        body: attachShorless(out.result, { cents: credited, from: "poc", to: "kas", usd }),
      };
    });
  }

  async function transferPaper(address, body) {
    if (body && body.ownerSig && body.ownerPk) {
      await queue(async () => {
        await verifyPaperTransfer({
          escrow: String(body.escrow || ""),
          paper: String(body.paper || "").toLowerCase(),
          shares: String(body.shares),
          live: "2",
          address,
          to: body.to,
          ownerSig: body.ownerSig,
          ownerPk: body.ownerPk,
        });
      });
    }
    return await queue(async () => {
      let ownerSig = body && body.ownerSig;
      let ownerPk = body && body.ownerPk;
      if (!ownerSig || !ownerPk) {
        const signed = await signPaperTransfer({
          escrow: String(body.escrow || ""),
          paper: body.paper,
          shares: body.shares,
          live: "2",
          address,
          to: body.to,
        });
        ownerSig = signed.ownerSig;
        ownerPk = signed.ownerPk;
      }
      const out = await applyPaperTransfer(
        state,
        { address, to: body.to, paper: body.paper, shares: body.shares, escrow: body.escrow, ownerSig, ownerPk },
        deps.now()
      );
      state = out.state;
      deps.save(state);
      return { status: 200, body: out.result };
    });
  }

  async function quotePaper(body) {
    return await queue(async () => {
      const row = paperById(body && body.paper);
      if (!row) throw new Error("That paper is not on this floor.");
      const nowCents = quoteCents(state, row.id);
      const seq =
        (state.paper && state.paper.quotes && state.paper.quotes[row.id] && state.paper.quotes[row.id].seq) || "0";
      let oracleSig = body && body.oracleSig;
      let oraclePk = body && body.oraclePk;
      if (!oracleSig || !oraclePk) {
        const signed = await signFloorQuote({
          paper: row.id,
          cents: body && body.cents,
          nowCents,
          seq,
        });
        oracleSig = signed.oracleSig;
        oraclePk = signed.oraclePk;
      }
      const out = await applyPaperQuote(state, {
        paper: body.paper,
        cents: body.cents,
        oracleSig,
        oraclePk,
      });
      state = out.state;
      deps.save(state);
      return { status: 200, body: out.result };
    });
  }

  async function openPaper(address, body, guest) {
    const row = paperById(body && body.paper);
    if (!row) throw new Error("That paper is not on this floor.");
    const shares = BigInt(body && body.shares);
    if (shares <= 0n) throw new Error("Type a share count above zero.");
    const rail = classroomRail(body && body.rail);
    const now = deps.now();
    const quote = await queue(async () => quoteCents(state, row.id));
    const cents = quote * shares;
    if (body && body.oracleSig && body.oraclePk) {
      await queue(async () => {
        const seq = (state.paper && state.paper.seq) || "0";
        await verifyFloorOpen({
          paper: row.id,
          shares: String(shares),
          cents: String(quote),
          seq,
          address,
          oracleSig: body.oracleSig,
          oraclePk: body.oraclePk,
        });
      });
    }
    let usd = null;
    try {
      usd = await price();
    } catch (_) {}
    let pay = null;
    if (rail === "kas") {
      const gate = await queue(async () => {
        const account = state.accounts[address.toLowerCase()] || { rules: {}, spentDay: "", spentCents: "0" };
        return checkRules(account, { shop: "paper", rail: "kas", cents, confirmed: !!(body && body.confirmed) }, dayKey(now));
      });
      if (gate.needsConfirm) {
        return {
          status: 409,
          body: { ok: false, needsConfirm: true, cents: String(cents), error: "This is over your confirm line. Confirm it to pay." },
        };
      }
      const need = sompiForCents(cents, usd);
      if (guest) {
        const paid = await guestApi().pay({ token: body.token, address, sompi: need });
        pay = await waitPayment(address, paid.txid, need);
      } else {
        const pasted = String((body && body.txid) || "").trim();
        if (!pasted) {
          return { status: 200, body: { ok: false, ready: true, cents: String(cents), sompi: need.toString(), quote: String(quote) } };
        }
        pay = await waitPayment(address, pasted, need);
      }
    }
    let prepaid = null;
    if (rail === "poc" || rail === "kusdt") {
      const gate = await queue(async () => {
        const account = state.accounts[address.toLowerCase()] || { rules: {}, spentDay: "", spentCents: "0" };
        return checkRules(account, { shop: "paper", rail, cents, confirmed: !!(body && body.confirmed) }, dayKey(now));
      });
      if (gate.needsConfirm) {
        return {
          status: 409,
          body: { ok: false, needsConfirm: true, cents: String(cents), error: "This is over your confirm line. Confirm it to pay." },
        };
      }
      prepaid = await chainRail(address.toLowerCase() + ":" + rail, () =>
        settleSpend({
          pegLock: deps.pegLock,
          guests: deps.guests,
          address,
          token: body.token,
          rail,
          cents,
          now,
          water: false,
          getState: () => state,
          setState: (next) =>
            queue(async () => {
              state = typeof next === "function" ? next(state) : next;
              deps.save(state);
            }),
        })
      );
    }
    return await queue(async () => {
      const quoteNow = quoteCents(state, row.id);
      const seq = (state.paper && state.paper.seq) || "0";
      let oracleSig = body && body.oracleSig;
      let oraclePk = body && body.oraclePk;
      if (!oracleSig || !oraclePk) {
        const signed = await signFloorOpen({
          paper: row.id,
          shares: String(shares),
          cents: quoteNow,
          seq,
          address,
        });
        oracleSig = signed.oracleSig;
        oraclePk = signed.oraclePk;
      }
      const out = await applyPaperOpen(
        state,
        {
          address,
          paper: row.id,
          shares: String(shares),
          rail,
          confirmed: !!(body && body.confirmed),
          payment: pay,
          usdPerKas: usd,
          prepaidCents: prepaid && prepaid.prepaidCents,
          chainSompi: prepaid && prepaid.chainSompi,
          chainTxid: prepaid && prepaid.chainTxid,
          oracleSig,
          oraclePk,
        },
        now
      );
      if (out.result && out.result.needsConfirm) return { status: 409, body: out.result };
      state = out.state;
      deps.save(state);
      const paidSompi = pay && pay.paid ? BigInt(pay.paid) : 0n;
      const credited = BigInt((out.result && out.result.cents) || cents || 0);
      return {
        status: 200,
        body: attachQuote(
          {
            ...out.result,
            txids: (prepaid && prepaid.txids) || (pay && pay.txid ? [pay.txid] : undefined),
            peg: !!(prepaid && prepaid.peg),
          },
          shorlessQuoteForOpen({
            sompi: rail === "kas" ? paidSompi : 0n,
            cents: rail === "kas" ? 0n : credited,
            paper: row.ticker,
            shares: String(shares),
            oracle: usd || null,
          })
        ),
      };
    });
  }

  async function fillPaper(address, body) {
    if (body && body.ownerSig && body.ownerPk) {
      await queue(async () => {
        const row = escrowById(state, body.escrow);
        if (!row) throw new Error("That escrow is not on this floor.");
        const ownerId = row.ownerId || undefined;
        await verifyPaperFill({
          escrow: String(row.id),
          paper: row.paper,
          shares: String(row.shares),
          live: String(row.live),
          address,
          ownerSig: body.ownerSig,
          ownerPk: body.ownerPk,
          expectedId: ownerId,
        });
      });
    }
    return await queue(async () => {
      let ownerSig = body && body.ownerSig;
      let ownerPk = body && body.ownerPk;
      if (!ownerSig || !ownerPk) {
        const row = escrowById(state, body.escrow);
        if (!row) throw new Error("That escrow is not on this floor.");
        const signed = await signPaperFill({
          escrow: String(row.id),
          paper: row.paper,
          shares: String(row.shares),
          live: String(row.live),
          address,
        });
        ownerSig = signed.ownerSig;
        ownerPk = signed.ownerPk;
      }
      const out = await applyPaperFill(state, { address, escrow: body.escrow, ownerSig, ownerPk }, deps.now());
      state = out.state;
      deps.save(state);
      return { status: 200, body: out.result };
    });
  }

  async function cancelPaper(address, body) {
    if (body && body.ownerSig && body.ownerPk) {
      await queue(async () => {
        const row = escrowById(state, body.escrow);
        if (!row) throw new Error("That escrow is not on this floor.");
        await verifyPaperCancel({
          escrow: String(row.id),
          paper: row.paper,
          shares: String(row.shares),
          live: String(row.live),
          address,
          ownerSig: body.ownerSig,
          ownerPk: body.ownerPk,
          expectedId: row.ownerId || undefined,
        });
      });
    }
    return await queue(async () => {
      let ownerSig = body && body.ownerSig;
      let ownerPk = body && body.ownerPk;
      if (!ownerSig || !ownerPk) {
        const row = escrowById(state, body.escrow);
        if (!row) throw new Error("That escrow is not on this floor.");
        const signed = await signPaperCancel({
          escrow: String(row.id),
          paper: row.paper,
          shares: String(row.shares),
          live: String(row.live),
          address,
        });
        ownerSig = signed.ownerSig;
        ownerPk = signed.ownerPk;
      }
      const out = await applyPaperCancel(state, { address, escrow: body.escrow, ownerSig, ownerPk }, deps.now());
      state = out.state;
      deps.save(state);
      return { status: 200, body: out.result };
    });
  }

  async function redeemPaper(address, body) {
    if (body && body.ownerSig && body.ownerPk) {
      await queue(async () => {
        const row = body.escrow ? escrowById(state, body.escrow) : null;
        if (body.escrow && !row) throw new Error("That paper is not on this floor.");
        await verifyPaperRedeem({
          escrow: row ? String(row.id) : String(body.escrow || ""),
          paper: row ? row.paper : String(body.paper || "").toLowerCase(),
          shares: row ? String(row.shares) : String(body.shares),
          live: row ? String(row.live) : "2",
          address,
          ownerSig: body.ownerSig,
          ownerPk: body.ownerPk,
          expectedId: (row && row.ownerId) || undefined,
        });
      });
    }
    return await queue(async () => {
      let ownerSig = body && body.ownerSig;
      let ownerPk = body && body.ownerPk;
      if (!ownerSig || !ownerPk) {
        const row = body.escrow ? escrowById(state, body.escrow) : null;
        if (body.escrow && !row) throw new Error("That paper is not on this floor.");
        const signed = await signPaperRedeem({
          escrow: row ? String(row.id) : String(body.escrow || ""),
          paper: row ? row.paper : body.paper,
          shares: row ? String(row.shares) : body.shares,
          live: row ? String(row.live) : "2",
          address,
        });
        ownerSig = signed.ownerSig;
        ownerPk = signed.ownerPk;
      }
      const out = await applyPaperRedeem(
        state,
        { address, escrow: body.escrow, paper: body.paper, shares: body.shares, ownerSig, ownerPk },
        deps.now()
      );
      state = out.state;
      deps.save(state);
      return { status: 200, body: out.result };
    });
  }

  function optionalTkas(raw) {
    const s = String(raw || "").trim();
    if (!s || s === "0") return 0n;
    return parseTkas(s);
  }

  function optionalCents(body) {
    if (body && body.dollar != null && String(body.dollar).trim() !== "") return parseDollars(body.dollar);
    if (body && body.cents != null && String(body.cents).trim() !== "") {
      const n = BigInt(String(body.cents).trim());
      if (n < 0n) throw new Error("Type a K Dollar amount above zero.");
      return n;
    }
    if (body && body.amount != null && String(body.amount).trim() !== "" && classroomRail(body.from) === "poc") {
      return parseDollars(body.amount);
    }
    return 0n;
  }

  async function settleClassroomCents(address, body, cents) {
    if (cents <= 0n) return null;
    if (!deps.pegLock || !deps.guests) return null;
    return chainRail(address.toLowerCase() + ":poc", () =>
      settleSpend({
        pegLock: deps.pegLock,
        guests: guestApi(),
        address,
        token: body.token,
        rail: "poc",
        cents,
        now: deps.now(),
        getState: () => state,
        setState: (next) =>
          queue(async () => {
            state = typeof next === "function" ? next(state) : next;
            deps.save(state);
          }),
      })
    );
  }

  function storedThenPay(address, want) {
    const row = state.accounts[address.toLowerCase()] || {};
    const have = BigInt(row.poolKas || 0);
    if (want <= 0n) return { stored: 0n, pay: 0n };
    const stored = have < want ? have : want;
    return { stored, pay: want - stored };
  }

  async function putPool(address, body, guest) {
    const guests = guest ? guestApi() : deps.guests;
    if (guest) await guests.sessionKey({ token: body.token, address });
    const sompi = optionalTkas(body.kas);
    const cents = optionalCents(body);
    const split = storedThenPay(address, sompi);
    let usd = null;
    try {
      usd = await price();
    } catch (_) {}
    let payment = null;
    if (split.pay > 0n) {
      if (!guest || !guests || typeof guests.pay !== "function") {
        throw new Error("Putting tKAS needs a funded test tab.");
      }
      const paid = await guests.pay({ token: body.token, address, sompi: split.pay });
      payment = await waitPayment(address, paid.txid, split.pay);
    }
    const settled = await settleClassroomCents(address, body, cents);
    return queue(async () => {
      const out = applyDexPut(
        state,
        {
          address,
          payment,
          storedSompi: split.stored,
          cents,
          prepaidCents: settled && settled.prepaidCents,
        },
        deps.now()
      );
      state = out.state;
      deps.save(state);
      const paidSompi = (payment && payment.paid ? BigInt(payment.paid) : 0n) + split.stored;
      return {
        status: 200,
        body: attachQuote(
          out.result,
          shorlessQuoteForPut({ sompi: paidSompi, cents, minted: out.result && out.result.minted, oracle: usd })
        ),
      };
    });
  }

  async function quotePool(body) {
    let usd = null;
    try {
      usd = await price();
    } catch (_) {}
    const from = sideOf(body && body.from ? body.from : "kas");
    const to = sideOf(body && body.to ? body.to : "poc");
    const wantRaw = String((body && body.want) || "").trim();
    let paySompi = 0n;
    let payCents = 0n;
    let wantSompi = 0n;
    let wantCents = 0n;
    if (wantRaw) {
      if (to === "kas") wantSompi = parseTkas(wantRaw);
      else wantCents = parseDollars(wantRaw);
    } else {
      if (from === "kas") paySompi = optionalTkas((body && (body.kas || body.amount)) || "");
      else payCents = optionalCents({ ...(body || {}), from: from === "fiat" ? "poc" : from });
    }
    const quote = describeSwap({
      dex: readDex(state),
      pair: body && body.pair,
      from,
      to,
      paySompi,
      payCents,
      wantSompi,
      wantCents,
      oracle: usd,
    });
    return { status: 200, body: { ok: true, ...quote, shorless: quote } };
  }

  function nativeAmount(side, raw) {
    if (!raw) return 0n;
    return sideOf(side) === "kas" ? parseTkas(raw) : parseDollars(raw);
  }

  async function registerPool(address, body) {
    if (body && body.token) await guestApi().sessionKey({ token: body.token, address });
    const quote = sideOf(body.quote);
    const base = sideOf(body.base);
    const num = nativeAmount(quote, body.quoteAmt || body.num);
    const den = nativeAmount(base, body.baseAmt || body.den);
    return queue(async () => {
      const out = applyDexRegister(state, { address, quote, base, num, den, id: body.id }, deps.now());
      state = out.state;
      deps.save(state);
      return { status: 200, body: out.result };
    });
  }

  async function putPair(address, body, guest) {
    const guests = guest ? guestApi() : deps.guests;
    if (guest) await guests.sessionKey({ token: body.token, address });
    const pair = getPair(readDex(state), body.pair);
    const quoteAmt = nativeAmount(pair.quote, body.quoteAmt || body.quote);
    const baseAmt = nativeAmount(pair.base, body.baseAmt || body.base);
    let kasNeed = 0n;
    if (pair.quote === "kas") kasNeed = quoteAmt;
    else if (pair.base === "kas") kasNeed = baseAmt;
    const split = storedThenPay(address, kasNeed);
    let payment = null;
    if (split.pay > 0n) {
      if (!guest || !guests || typeof guests.pay !== "function") {
        throw new Error("Putting tKAS needs a funded test tab.");
      }
      const paid = await guests.pay({ token: body.token, address, sompi: split.pay });
      payment = await waitPayment(address, paid.txid, split.pay);
    }
    let prepaidQuote = 0n;
    let prepaidBase = 0n;
    if (pair.quote === "poc") {
      const settled = await settleClassroomCents(address, body, quoteAmt);
      prepaidQuote = settled && settled.prepaidCents;
    }
    if (pair.base === "poc") {
      const settled = await settleClassroomCents(address, body, baseAmt);
      prepaidBase = settled && settled.prepaidCents;
    }
    return queue(async () => {
      const out = applyDexPairPut(
        state,
        {
          address,
          pair: pair.id,
          quoteAmt: pair.quote === "kas" ? 0n : quoteAmt,
          baseAmt: pair.base === "kas" ? 0n : baseAmt,
          payment,
          storedSompi: split.stored,
          prepaidQuote,
          prepaidBase,
        },
        deps.now()
      );
      state = out.state;
      deps.save(state);
      return { status: 200, body: out.result };
    });
  }

  async function movePoolReserve(address, body) {
    if (body && body.token) await guestApi().sessionKey({ token: body.token, address });
    const asset = sideOf(body.asset);
    const amount = nativeAmount(asset, body.amount);
    return queue(async () => {
      const out = applyDexMoveReserve(
        state,
        { address, from: body.from, to: body.to, asset, amount },
        deps.now()
      );
      state = out.state;
      deps.save(state);
      return { status: 200, body: out.result };
    });
  }

  async function buyPool(address, body, guest) {
    const guests = guest ? guestApi() : deps.guests;
    if (guest) await guests.sessionKey({ token: body.token, address });
    return enqueueSwap(() => buyPoolNow(address, body, guest, guests));
  }

  async function buyPoolNow(address, body, guest, guests) {
    const from = sideOf(body.from || "kas");
    const to = sideOf(body.to || "poc");
    const wantRaw = String(body.want || "").trim();
    const pairId = String(body.pair || AMM_PAIR).trim() || AMM_PAIR;
    let usd = null;
    try {
      usd = await price();
    } catch (_) {}

    if (pairId !== AMM_PAIR) {
      const pair = getPair(readDex(state), pairId);
      if (pair.kind === "ratio") {
        const quote = describeSwap({
          dex: readDex(state),
          pair: pair.id,
          from,
          to,
          paySompi: from === "kas" ? optionalTkas(body.kas || body.amount) : 0n,
          payCents: from === "kas" ? 0n : optionalCents({ ...body, from: from === "fiat" ? "poc" : from }),
          wantSompi: wantRaw && to === "kas" ? parseTkas(wantRaw) : 0n,
          wantCents: wantRaw && to !== "kas" ? parseDollars(wantRaw) : 0n,
          oracle: usd,
        });
        const payN = from === "kas" ? BigInt(quote.paySompi) : BigInt(quote.payCents);
        const split = from === "kas" ? storedThenPay(address, payN) : { stored: 0n, pay: 0n };
        let payment = null;
        if (split.pay > 0n) {
          if (!guest || !guests || typeof guests.pay !== "function") {
            throw new Error("Paying tKAS needs a funded test tab.");
          }
          const paid = await guests.pay({ token: body.token, address, sompi: split.pay });
          payment = await waitPayment(address, paid.txid, split.pay);
        }
        let settled = null;
        if (from === "poc") settled = await settleClassroomCents(address, body, payN);
        return queue(async () => {
          const out = applyDexPairSwap(
            state,
            {
              address,
              pair: pair.id,
              from,
              to,
              quoteAmt: from === pair.quote && from !== "kas" ? payN : 0n,
              baseAmt: from === pair.base && from !== "kas" ? payN : 0n,
              wantBase: to === pair.base ? (to === "kas" ? BigInt(quote.receiveSompi) : BigInt(quote.receiveCents)) : 0n,
              wantQuote: to === pair.quote ? (to === "kas" ? BigInt(quote.receiveSompi) : BigInt(quote.receiveCents)) : 0n,
              payment,
              storedSompi: split.stored,
              prepaid: settled && settled.prepaidCents,
            },
            deps.now()
          );
          state = out.state;
          deps.save(state);
          return { status: 200, body: swapBody(out.result, quote) };
        });
      }
    }

    if ((from === "poc" && to === "fiat") || (from === "fiat" && to === "poc")) {
      let cents = optionalCents({ ...body, from: "poc" });
      if (cents <= 0n && wantRaw) cents = parseDollars(wantRaw);
      if (cents <= 0n && body.amount) cents = parseDollars(body.amount);
      if (cents <= 0n) throw new Error("Type an amount above zero.");
      let settled = null;
      if (from === "poc") settled = await settleClassroomCents(address, body, cents);
      return queue(async () => {
        const quote = describeSwap({ dex: readDex(state), from, to, payCents: cents, oracle: usd });
        const out = applyFiatSwap(
          state,
          { address, from, to, cents, prepaidCents: settled && settled.prepaidCents },
          deps.now()
        );
        state = out.state;
        deps.save(state);
        return { status: 200, body: swapBody(out.result, quote) };
      });
    }

    if (from === "kas" && (to === "poc" || to === "fiat")) {
      let sompi = optionalTkas(body.kas || body.amount);
      if (wantRaw) {
        const wantCents = parseDollars(wantRaw);
        sompi = quotePayForOut(readDex(state).sompi, readDex(state).cents, wantCents);
      }
      if (sompi <= 0n) throw new Error("Type a tKAS amount above zero.");
      const split = storedThenPay(address, sompi);
      let payment = null;
      if (split.pay > 0n) {
        if (!guest || !guests || typeof guests.pay !== "function") {
          throw new Error("Buying K Dollar needs a funded test tab.");
        }
        const paid = await guests.pay({ token: body.token, address, sompi: split.pay });
        payment = await waitPayment(address, paid.txid, split.pay);
      }
      return queue(async () => {
        const quote = describeSwap({ dex: readDex(state), from, to, paySompi: sompi, oracle: usd });
        let out = applyDexBuy(
          state,
          { address, from: "kas", to: "poc", payment, storedSompi: split.stored },
          deps.now()
        );
        if (to === "fiat") {
          out = applyFiatSwap(
            out.state,
            { address, from: "poc", to: "fiat", cents: BigInt(out.result.out), prepaidCents: BigInt(out.result.out) },
            deps.now()
          );
        }
        state = out.state;
        deps.save(state);
        return { status: 200, body: swapBody(out.result, quote) };
      });
    }

    if ((from === "poc" || from === "fiat") && to === "kas") {
      let cents = optionalCents({ ...body, from: "poc" });
      if (cents <= 0n && body.amount) cents = parseDollars(body.amount);
      if (wantRaw) cents = quotePayForOut(readDex(state).cents, readDex(state).sompi, parseTkas(wantRaw));
      if (cents <= 0n) throw new Error("Type a K Dollar amount above zero.");
      let settled = null;
      if (from === "poc") settled = await settleClassroomCents(address, body, cents);
      return queue(async () => {
        const quote = describeSwap({ dex: readDex(state), from, to, payCents: cents, oracle: usd });
        let book = state;
        let prepaid = settled && settled.prepaidCents;
        if (from === "fiat") {
          const hop = applyFiatSwap(book, { address, from: "fiat", to: "poc", cents }, deps.now());
          book = hop.state;
          prepaid = cents;
        }
        const out = applyDexBuy(
          book,
          { address, from: "poc", to: "kas", cents, prepaidCents: prepaid },
          deps.now()
        );
        state = out.state;
        deps.save(state);
        return { status: 200, body: swapBody(out.result, quote) };
      });
    }
    throw new Error("The Shorless DEX swaps tKAS, K Dollar, and classroom euro.");
  }

  async function transferPool(address, body) {
    if (body && body.token) await guestApi().sessionKey({ token: body.token, address });
    return queue(async () => {
      const out = applyDexTransfer(
        state,
        {
          address,
          to: body.to,
          kind: body.kind,
          shares: body.shares,
          sompi: body.kas ? parseTkas(body.kas) : body.sompi,
          cents: body.dollar ? parseDollars(body.dollar) : body.cents,
        },
        deps.now()
      );
      state = out.state;
      deps.save(state);
      return { status: 200, body: out.result };
    });
  }

  async function takePool(address, body) {
    if (body && body.token) await guestApi().sessionKey({ token: body.token, address });
    let usd = null;
    try {
      usd = await price();
    } catch (_) {}
    return queue(async () => {
      const out = applyDexTake(state, { address, shares: body.shares }, deps.now());
      state = out.state;
      deps.save(state);
      return {
        status: 200,
        body: attachQuote(
          out.result,
          shorlessQuoteForTake({
            shares: body.shares,
            sompi: out.result && out.result.sompi,
            cents: out.result && out.result.cents,
            oracle: usd,
          })
        ),
      };
    });
  }

  async function home() {
    let usd = null;
    let oracleError = "";
    try {
      usd = await price();
    } catch (err) {
      oracleError = err.message || "Oracle down.";
    }
    return {
      status: 200,
      body: {
        ok: true,
        network: "testnet-14",
        reserve: RESERVE,
        shops: SHOPS,
        hunts: HUNTS.map((row) => ({ id: row.id, name: row.name, cents: row.cents, need: row.need, rails: row.rails })),
        papers: publicPaper(state),
        oracle: usd,
        oracleError,
        bench: BENCH,
        post: POST,
        repos: REPOS,
        disclaimer: DISCLAIMER,
        guestDisclaimer: GUEST_DISCLAIMER,
        guestFundSompi: GUEST_FUND_SOMPI.toString(),
        mints: publicMints(state),
        offers: publicOffers(state),
        sites: publicSites(state),
        kns: publicKnsIndex(state),
        dex: publicDex(state),
      },
    };
  }

  async function accountOf(address) {
    const clean = assertTestnet(address);
    let kasSompi = null;
    let kasError = "";
    try {
      kasSompi = (await fetchBalance(clean, deps.fetch)).toString();
    } catch (err) {
      kasError = err.message || "Balance unread.";
    }
    let usd = null;
    try {
      usd = await price();
    } catch (_) {}
    return {
      status: 200,
      body: {
        ok: true,
        account: publicAccount(state, clean),
        kasSompi,
        kasError,
        oracle: usd,
        reserve: RESERVE,
        disclaimer: DISCLAIMER,
      },
    };
  }

  async function inscribeForGuest({ address, name, token }) {
    const guests = guestApi();
    const session = await guests.sessionKey({ token, address });
    const { knsPlan } = await import("./kns-plan.mjs");
    const plan = knsPlan(name);
    const bal = await fetchBalance(address, deps.fetch);
    if (bal < plan.holdSompi) {
      throw new Error(
        "This name costs " + plan.feeKas + " tKAS on the KNS testnet index, plus a small commit. This wallet does not hold that much. No covenant was deployed."
      );
    }
    const { inscribeTn10 } = await import("./kns-inscribe.mjs");
    try {
      return await inscribeTn10({ privHex: session.key, from: session.address, label: name, fetchImpl: deps.fetch });
    } catch (err) {
      const msg = String((err && err.message) || "");
      if (session.key && msg.toLowerCase().includes(String(session.key).toLowerCase())) {
        throw new Error("The inscription did not broadcast.");
      }
      throw err;
    }
  }

  async function sessionFor(address, token) {
    if (!token) return null;
    const guests = guestApi();
    return guests.sessionKey({ token, address });
  }

  async function sealForGuest({ address, token, payload }) {
    const session = await sessionFor(address, token);
    if (!session) throw new Error("The funded test wallet is the click on this tab. A pasted address uses a passphrase, and this desk does not sign it.");
    const { sealOnChain } = await import("./seal-chain.mjs");
    try {
      return await sealOnChain({ privHex: session.key, from: session.address, payload });
    } catch (err) {
      const msg = String((err && err.message) || "");
      if (session.key && msg.toLowerCase().includes(String(session.key).toLowerCase())) {
        throw new Error("The note did not go on Testnet-14.");
      }
      throw err;
    }
  }

  async function sealLayer(address, body) {
    const place = String((body && body.place) || "");
    let dest = address;
    if (place === "funded" || place === "this") dest = address;
    else if (place === "choice") dest = assertTestnet(body.to);
    else throw new Error("Choose the funded test wallet, this address, or an address.");
    let session = null;
    if (body && body.token) {
      try {
        session = await sessionFor(address, body.token);
      } catch (err) {
        if (place === "funded") throw err;
        session = null;
      }
    }
    const same = !!(session && session.address.toLowerCase() === address.toLowerCase());
    const funded = !!(same && (place === "funded" || place === "this" || (place === "choice" && dest.toLowerCase() === address.toLowerCase())));
    if (place === "funded" && !funded) {
      throw new Error("The funded test wallet is the click on this tab. Open one from the welcome gate.");
    }
    const key = address.toLowerCase();
    if (sealing.has(key)) throw new Error("This note is already being sealed.");
    sealing.add(key);
    try {
      if (funded) {
        const sealed = encryptNote(body.plain, session.key);
        let where = "desk";
        let txid = "";
        if (sealed.onChain) {
          const run = deps.sealOnChain || sealForGuest;
          const out = await run({ address, token: body.token, payload: sealed.payload });
          txid = out && out.txid;
          if (!txid) throw new Error("The payload did not return a transaction id.");
          where = "chain";
        }
        return await queue(async () => {
          const marked = applySeal(state, {
            address,
            dest: address,
            cipher: sealed.cipher,
            bytes: sealed.bytes,
            where,
            txid,
            deskHoldsKey: true,
          }, deps.now());
          state = marked.state;
          deps.save(state);
          return { status: 200, body: { ...marked.result, account: publicAccount(state, address) } };
        });
      }
      if (body && body.plain) {
        throw new Error("A chosen address is sealed in the browser. Send the ciphertext. This desk does not keep the note.");
      }
      return await queue(async () => {
        const marked = applySeal(state, {
          address,
          dest,
          cipher: body.cipher,
          bytes: Number(body.bytes) || 0,
          where: "desk",
          deskHoldsKey: false,
        }, deps.now());
        state = marked.state;
        deps.save(state);
        return { status: 200, body: { ...marked.result, account: publicAccount(state, address) } };
      });
    } finally {
      sealing.delete(key);
    }
  }

  async function openSeal(address, body) {
    const session = await sessionFor(address, body && body.token);
    if (!session || session.address.toLowerCase() !== address.toLowerCase()) {
      throw new Error("This desk opens a funded note for the test tab that sealed it.");
    }
    const account = state.accounts[address.toLowerCase()];
    const seal = account && account.seal;
    if (!seal || !seal.cipher) throw new Error("This address has no sealed note.");
    if (!seal.deskHoldsKey) {
      throw new Error("This note was sealed in the browser. Open it there with the passphrase. This desk did not keep one.");
    }
    let plain = "";
    try {
      plain = decryptNote(seal.cipher, session.key);
    } catch (err) {
      const msg = String((err && err.message) || "");
      if (session.key && msg.toLowerCase().includes(String(session.key).toLowerCase())) {
        throw new Error("The sealed note did not open.");
      }
      throw err;
    }
    return { status: 200, body: { ok: true, plain, where: seal.where || "desk", txid: seal.txid || "" } };
  }

  return {
    streamFile(ticket) {
      const key = String(ticket || "");
      const row = streamTickets.get(key);
      const now = deps.now();
      if (!row || row.exp < now) {
        if (row) streamTickets.delete(key);
        return "";
      }
      const name = mediaName(row.file);
      if (!name) return "";
      const full = path.join(mediaDir, name);
      if (!full.startsWith(mediaDir) || !fs.existsSync(full)) return "";
      return full;
    },
    forget(address) {
      return queue(async () => {
        let clean = "";
        try {
          clean = assertTestnet(address);
        } catch {
          return;
        }
        if (!state.accounts[clean]) return;
        delete state.accounts[clean];
        deps.save(state);
      });
    },
    async handle({ method, pathname, query, body, ip }) {
      try {
        if (pathname === "/api/kworld" || (typeof pathname === "string" && pathname.startsWith("/api/kworld/"))) {
          pathname = "/api/1984" + pathname.slice("/api/kworld".length);
        }
        if (method === "GET" && pathname === "/api/1984") return await home();
        if (method === "GET" && pathname === "/api/1984/koni") {
          try {
            return { status: 200, body: await fetchKoni(deps.fetch) };
          } catch {
            return { status: 200, body: { ok: false, network: "testnet-14", blue: "", txs: [], accepted: null, reward: null } };
          }
        }
        if (method === "GET" && pathname === "/api/1984/account") return await accountOf(query.get("address"));
        if (method === "GET" && pathname === "/api/1984/chat") {
          const who = assertTestnet(query.get("address"));
          return { status: 200, body: { ok: true, ...publicChat(state, who) } };
        }
        if (method === "GET" && pathname === "/api/1984/vault") {
          const who = assertTestnet(query.get("address"));
          return { status: 200, body: { ok: true, ...publicVaults(state, who, deps.now()) } };
        }
        if (method === "GET" && pathname === "/api/1984/pool") {
          const raw = query.get("address") || "";
          const who = raw ? assertTestnet(raw) : "";
          return { status: 200, body: { ok: true, ...publicDex(state, who) } };
        }
        if (method === "GET" && pathname === "/api/1984/pool/quote") {
          return await quotePool({
            from: query.get("from"),
            to: query.get("to"),
            kas: query.get("kas") || query.get("amount"),
            dollar: query.get("dollar"),
            want: query.get("want"),
            pair: query.get("pair"),
          });
        }
        if (method === "GET" && pathname === "/api/1984/hunts") {
          const raw = query.get("address") || "";
          const who = raw ? assertTestnet(raw) : "";
          return { status: 200, body: publicHunts(state, who) };
        }
        if (method === "GET" && pathname === "/api/1984/kns") {
          return {
            status: 200,
            body: {
              ok: true,
              index: "square",
              note: "This list is this square's index. The KNS testnet index is still the network record. No covenant is deployed.",
              names: publicKnsIndex(state),
            },
          };
        }
        if (method === "GET" && pathname === "/api/1984/resolve") {
          const hit = await squareResolve(query.get("name") || "");
          if (!hit.found && hit.quiet) throw new Error("The KNS testnet index did not answer.");
          return { status: 200, body: { ok: true, found: hit.found } };
        }
        if (method === "GET" && pathname === "/api/1984/guest") {
          const guests = guestApi();
          const found = typeof guests.job === "function" ? guests.job(query.get("job") || "") : null;
          if (!found || found.key || found.privateKey) {
            return {
              status: 404,
              body: { ok: false, pending: false, error: "That opening expired. Try Test without a wallet again." },
            };
          }
          return { status: 200, body: found };
        }
        if (method === "GET" && pathname === "/api/1984/water-fee") {
          const { waterFeeSnapshot } = await import("./peg-chain.mjs");
          try {
            return { status: 200, body: await waterFeeSnapshot() };
          } catch (err) {
            return { status: 200, body: { ok: false, rule: "water", nodes: 0, dead: true, error: "The fee nodes did not answer." } };
          }
        }
        if (method === "GET" && pathname === "/api/1984/fee") {
          const floor = pageFeeRate(null);
          let rate = floor;
          try {
            const quoted = deps.feeRate ? await deps.feeRate() : await (await import("./peg-chain.mjs")).squareFeeRate();
            const n = Number(quoted);
            if (Number.isFinite(n) && n >= floor) rate = n;
          } catch {
            rate = floor;
          }
          return { status: 200, body: { ok: true, network: "testnet-14", feerate: rate } };
        }
        if (method === "GET" && pathname === "/api/1984/stream") {
          const raw = query.get("address") || "";
          const who = raw ? assertTestnet(raw) : "";
          return { status: 200, body: publicStream(state, ownedStreamIds(who)) };
        }
        if (method === "GET" && pathname === "/api/1984/stream/open") {
          const row = titleById(state, query.get("id"));
          if (!row) throw new Error("That title is not on SI stream.");
          const raw = query.get("address") || "";
          const who = raw ? assertTestnet(raw) : "";
          const link = playLink(row, who);
          if (link.locked) {
            return { status: 402, body: { ok: false, locked: true, cents: link.cents, error: "Pay for this title to play it." } };
          }
          return { status: 200, body: { ok: true, ...link } };
        }
        if (method === "GET" && pathname === "/api/1984/stream/quote") {
          const row = titleById(state, query.get("id"));
          if (!row) throw new Error("That title is not on SI stream.");
          const usd = await price();
          return {
            status: 200,
            body: { ok: true, cents: row.cents, sompi: sompiForCents(row.cents, usd).toString(), usd, name: row.title },
          };
        }
        if (method === "GET" && pathname === "/api/1984/statement") {
          return await statementOf(query);
        }
        if (method === "GET" && pathname === "/api/1984/paper") {
          return { status: 200, body: publicPaper(state) };
        }
        if (method === "GET" && pathname === "/api/1984/olaf") {
          return {
            status: 200,
            body: {
              ok: true,
              network: "testnet-14",
              tick: "OLAF",
              decimals: OLAF_DECIMALS,
              ...publicPool(state.olaf),
              note: OLAF_NOTE.lines,
              experimental: true,
              proof: false,
              zk: false,
            },
          };
        }
        if (method === "GET" && pathname === "/api/1984/quote") {
          const shop = shopById(query.get("shop"));
          const item = shop && itemBySku(shop.id, query.get("sku"));
          if (!item) throw new Error("That item is not on this counter.");
          const usd = await price();
          const sompi = sompiForCents(item.cents, usd);
          return {
            status: 200,
            body: { ok: true, cents: item.cents, sompi: sompi.toString(), usd, name: item.name },
          };
        }
        if (method !== "POST") return { status: 404, body: { ok: false, error: "Not found." } };
        limit(ip || "unknown");
        if (pathname === "/api/1984/guest" || pathname.startsWith("/api/1984/guest/")) {
          return await guestCall(pathname, body || {}, ip || "unknown");
        }
        const address = guard(body || {});
        await assertWriter(address, body && body.token);
        const now = deps.now();

        if (pathname === "/api/1984/practice") {
          return await queue(async () => {
            const out = applyPractice(state, { address }, now);
            state = out.state;
            deps.save(state);
            return { status: 200, body: out.result };
          });
        }
        if (pathname === "/api/1984/olaf/send") {
          return await queue(async () => {
            const out = applyOlafSend(state, { address, inputs: body.inputs, outputs: body.outputs }, now);
            state = out.state;
            deps.save(state);
            return { status: 200, body: out.result };
          });
        }
        if (pathname === "/api/1984/olaf/shield") {
          return await queue(async () => {
            const out = claimOlaf(state, { address, txid: body.txid, note: body.note }, now);
            state = out.state;
            deps.save(state);
            return { status: 200, body: out.result };
          });
        }
        if (pathname === "/api/1984/mint") {
          return await queue(async () => {
            const out = applyToken(state, {
              address,
              option: body.option,
              name: body.name,
              amount: body.amount,
              cap: body.cap,
              to: body.to,
              recvName: body.recvName,
              recvAmount: body.recvAmount,
              offer: body.offer,
            }, now);
            state = out.state;
            deps.save(state);
            return { status: 200, body: out.result };
          });
        }
        if (pathname === "/api/1984/rules") {
          return await queue(async () => {
            const out = applyRules(state, { address, rules: body.rules }, now);
            state = out.state;
            deps.save(state);
            return { status: 200, body: out.result };
          });
        }
        if (pathname === "/api/1984/freeze") {
          return await queue(async () => {
            const settled = await settleFreeze({
              pegLock: deps.pegLock,
              guests: deps.guests,
              address,
              token: body.token,
              frozen: body.frozen,
              now,
              getState: () => state,
              setState: (next) => {
                state = typeof next === "function" ? next(state) : next;
                deps.save(state);
              },
            });
            return settled;
          });
        }
        if (pathname === "/api/1984/hunt/promise") {
          return await queue(async () => {
            const out = applyPromise(
              state,
              { address, hunt: body.hunt, rail: body.rail, need: body.need, confirmed: !!body.confirmed },
              now
            );
            if (out.result && out.result.needsConfirm) return { status: 409, body: out.result };
            state = out.state;
            deps.save(state);
            return { status: 200, body: out.result };
          });
        }
        if (pathname === "/api/1984/hunt/withdraw") {
          return await queue(async () => {
            const out = applyWithdrawPromise(state, { address, hunt: body.hunt }, now);
            state = out.state;
            deps.save(state);
            return { status: 200, body: out.result };
          });
        }
        if (pathname === "/api/1984/hunt/snap") {
          const plan = await queue(async () => planSnap(state, { address, hunt: body.hunt }, now));
          let payment = null;
          let usd = 0;
          const pasted = String((body && body.txid) || "").trim();
          if (plan.rail === "kas" && plan.cents > 0 && (plan.ready || pasted)) {
            usd = await price();
            if (plan.ready && !pasted) {
              return {
                status: 200,
                body: {
                  ok: false,
                  ready: true,
                  paid: false,
                  cents: plan.cents,
                  sompi: sompiForCents(plan.cents, usd).toString(),
                },
              };
            }
            if (pasted) payment = await waitPayment(address, pasted, sompiForCents(plan.cents, usd));
          }
          return await queue(async () => {
            const out = applySnap(state, { address, hunt: body.hunt, payment, usdPerKas: usd }, now);
            state = out.state;
            deps.save(state);
            return { status: 200, body: out.result };
          });
        }
        if (pathname === "/api/1984/spend") {
          if (body.shop === "paper") throw new Error("Paper is bought on the paper desk.");
          const rail = classroomRail(body.rail);
          let usd = null;
          try {
            usd = await price();
          } catch (_) {}
          let pay = null;
          if (rail === "kas") {
            const item = itemBySku(body.shop, body.sku);
            if (!item) throw new Error("That item is not on this counter.");
            const gate = await queue(async () => {
              const account = state.accounts[address] || { rules: {}, spentDay: "", spentCents: "0" };
              return checkRules(
                account,
                { shop: body.shop, rail: "kas", cents: item.cents, confirmed: !!body.confirmed },
                dayKey(now)
              );
            });
            if (gate.needsConfirm) {
              return {
                status: 409,
                body: {
                  ok: false,
                  needsConfirm: true,
                  cents: item.cents,
                  error: "This is over your confirm line. Confirm it to pay.",
                },
              };
            }
            const pasted = String(body.txid || "").trim();
            if (!pasted) {
              return {
                status: 200,
                body: {
                  ok: false,
                  ready: true,
                  cents: item.cents,
                  sompi: sompiForCents(item.cents, usd).toString(),
                },
              };
            }
            pay = await waitPayment(address, pasted, sompiForCents(item.cents, usd));
          }
          let prepaid = null;
          if (rail === "poc" || rail === "kusdt") {
            const item = itemBySku(body.shop, body.sku);
            if (!item) throw new Error("That item is not on this counter.");
            const gate = await queue(async () => {
              const account = state.accounts[address.toLowerCase()] || { rules: {}, spentDay: "", spentCents: "0" };
              return checkRules(
                account,
                { shop: body.shop, rail, cents: item.cents, confirmed: !!body.confirmed },
                dayKey(now)
              );
            });
            if (gate.needsConfirm) {
              return {
                status: 409,
                body: {
                  ok: false,
                  needsConfirm: true,
                  cents: item.cents,
                  error: "This is over your confirm line. Confirm it to pay.",
                },
              };
            }
            const water = body.shop === "cafe" && body.sku === "water";
            prepaid = await chainRail(address.toLowerCase() + ":" + rail, () =>
              settleSpend({
                pegLock: deps.pegLock,
                guests: deps.guests,
                address,
                token: body.token,
                rail,
                cents: BigInt(item.cents),
                now,
                water,
                getState: () => state,
                setState: (next) =>
                  queue(async () => {
                    state = typeof next === "function" ? next(state) : next;
                    deps.save(state);
                  }),
              })
            );
          }
          return await queue(async () => {
            const out = applySpend(
              state,
              {
                address,
                shop: body.shop,
                sku: body.sku,
                rail,
                confirmed: body.confirmed,
                payment: pay,
                usdPerKas: usd,
                prepaidCents: prepaid && prepaid.prepaidCents,
                chainSompi: prepaid && prepaid.chainSompi,
                chainTxid: prepaid && prepaid.chainTxid,
                inputs: body.inputs,
                change: body.change,
              },
              now
            );
            if (out.result && out.result.needsConfirm) return { status: 409, body: out.result };
            state = out.state;
            deps.save(state);
            const item = itemBySku(body.shop, body.sku);
            const paidSompi = pay && pay.paid ? BigInt(pay.paid) : 0n;
            const paidCents = BigInt((item && item.cents) || 0);
            return {
              status: 200,
              body: attachQuote(
                { ...out.result, txids: prepaid && prepaid.txids, peg: !!(prepaid && prepaid.peg) },
                shorlessQuoteForSpend({
                  sompi: rail === "kas" ? paidSompi : 0n,
                  cents: rail === "kas" ? 0n : paidCents,
                  shop: body.shop,
                  sku: body.sku,
                  oracle: usd || null,
                })
              ),
            };
          });
        }
        if (pathname === "/api/1984/paper/buy") {
          return await buyPaper(address, body, false);
        }
        if (pathname === "/api/1984/paper/sell") {
          return await sellPaper(address, body);
        }
        if (pathname === "/api/1984/paper/transfer") {
          return await transferPaper(address, body);
        }
        if (pathname === "/api/1984/paper/quote") {
          return await quotePaper(body);
        }
        if (pathname === "/api/1984/paper/open") {
          return await openPaper(address, body, false);
        }
        if (pathname === "/api/1984/paper/fill") {
          return await fillPaper(address, body);
        }
        if (pathname === "/api/1984/paper/cancel") {
          return await cancelPaper(address, body);
        }
        if (pathname === "/api/1984/paper/redeem") {
          return await redeemPaper(address, body);
        }
        if (pathname === "/api/1984/convert") {
          const usd = await price();
          const pay = await waitPayment(address, body.txid, 1n);
          const rail = classroomRail(body.rail);
          return await queue(async () => {
            const out = rail === "olaf"
              ? applyOlafBuy(state, { address, payment: pay, usdPerKas: usd, note: body.note }, now)
              : applyConvert(state, { address, rail, payment: pay, usdPerKas: usd }, now);
            state = out.state;
            deps.save(state);
            const sompi = pay && pay.paid ? BigInt(pay.paid) : 0n;
            return {
              status: 200,
              body: rail === "olaf" ? out.result : attachShorless(out.result, { sompi, from: "kas", to: "poc", usd }),
            };
          });
        }
        if (pathname === "/api/1984/pool/put") {
          return await putPool(address, body, !!body.token);
        }
        if (pathname === "/api/1984/pool/buy") {
          return await buyPool(address, body, !!body.token);
        }
        if (pathname === "/api/1984/pool/transfer") {
          return await transferPool(address, body);
        }
        if (pathname === "/api/1984/pool/take") {
          return await takePool(address, body);
        }
        if (pathname === "/api/1984/pool/register") {
          return await registerPool(address, body);
        }
        if (pathname === "/api/1984/pool/pair-put") {
          return await putPair(address, body, !!body.token);
        }
        if (pathname === "/api/1984/pool/move") {
          return await movePoolReserve(address, body);
        }
        if (pathname === "/api/1984/exchange") {
          const cents = parseDollars(body.amount);
          return await queue(async () => {
            const settled = await settleExchange({
              pegLock: deps.pegLock,
              guests: deps.guests,
              address,
              token: body.token,
              from: body.from,
              to: body.to,
              cents,
              now,
              getState: () => state,
              setState: (next) => {
                state = typeof next === "function" ? next(state) : next;
                deps.save(state);
              },
            });
            if (settled) return settled;
            const out = applyExchange(state, { address, from: body.from, to: body.to, cents }, now);
            state = out.state;
            deps.save(state);
            return { status: 200, body: out.result };
          });
        }
        if (pathname === "/api/1984/kusd/mint") {
          const usd = await price();
          let seen;
          if (body.token && !body.txid) {
            const sompi = parseTkas(body.amount);
            const paid = await guestApi().pay({ token: body.token, address, sompi });
            seen = await waitPayment(address, paid.txid, sompi);
          } else {
            seen = await waitPayment(address, body.txid, 1n);
          }
          return await queue(async () => {
            const out = mintKusd(state, { address, payment: seen, usdPerKas: usd });
            state = out.state;
            deps.save(state);
            const sompi = seen && seen.paid ? BigInt(seen.paid) : 0n;
            return {
              status: 200,
              body: attachShorless(
                { ...out.result, account: publicAccount(state, address) },
                { sompi, from: "kas", to: "poc", usd }
              ),
            };
          });
        }
        if (pathname === "/api/1984/kusd/send") {
          const cents = parseDollars(body.amount);
          return await queue(async () => {
            const out = sendKusd(state, { address, to: body.to, cents });
            state = out.state;
            deps.save(state);
            return { status: 200, body: { ...out.result, account: publicAccount(state, address) } };
          });
        }
        if (pathname === "/api/1984/kusd/redeem") {
          const cents = parseDollars(body.amount);
          return await queue(async () => {
            const before = clone(state);
            const out = redeemKusd(state, { address, cents });
            state = out.state;
            deps.save(state);
            try {
              const paid = await deps.pay(out.to, out.sompi);
              const txid = paid && paid.txids && paid.txids[0];
              if (!txid) throw new Error("Redeem did not broadcast.");
              return { status: 200, body: { ...out.result, txids: paid.txids, account: publicAccount(state, address) } };
            } catch (err) {
              state = before;
              deps.save(state);
              throw new Error((err && err.message) || "Redeem did not broadcast. The KUSD balance was put back.");
            }
          });
        }
        if (pathname === "/api/1984/redeem") {
          const cents = parseDollars(body.amount);
          const rail = classroomRail(body.rail);
          return await queue(async () => {
            const settled = await settleRedeem({
              pegLock: deps.pegLock,
              guests: deps.guests,
              pay: deps.pay,
              address,
              token: body.token,
              rail,
              cents,
              now,
              getState: () => state,
              setState: (next) => {
                state = typeof next === "function" ? next(state) : next;
                deps.save(state);
              },
            });
            if (settled) return settled;
            const before = clone(state);
            const out = applyRedeem(state, { address, rail, cents }, now);
            state = out.state;
            deps.save(state);
            try {
              const paid = await deps.pay(out.to, out.sompi);
              const txid = paid && paid.txids && paid.txids[0];
              if (!txid) throw new Error("Redeem did not broadcast.");
              state = attachTxid(state, out.receiptId, txid);
              deps.save(state);
              return { status: 200, body: { ...out.result, txids: paid.txids } };
            } catch (err) {
              state = before;
              deps.save(state);
              throw new Error((err && err.message) || "Redeem did not broadcast. The ledger balance was put back.");
            }
          });
        }
        if (pathname === "/api/1984/layer/inscribe") {
          const name = normalizeLabel(body.name);
          const key = address.toLowerCase();
          const held = state.accounts && state.accounts[key];
          const names = accountNames(held);
          if (names.includes(name)) {
            const def = (held && (held.displayName || held.knsName)) || "";
            const tail = def ? " The default is " + def + ".kas." : " The bar shows the address until you choose a default.";
            return {
              status: 200,
              body: {
                ok: true,
                already: true,
                name,
                names,
                note: "This address already inscribed " + name + ".kas." + tail + " No covenant was deployed.",
              },
            };
          }
          const row = lookupSquareName(state, name);
          if (row && row.owner.toLowerCase() !== key) {
            throw new Error("That name is already on this square's index for another address.");
          }
          if (row && row.owner.toLowerCase() === key) {
            return {
              status: 200,
              body: {
                ok: true,
                already: true,
                name,
                names: accountNames(held),
                kns: publicKnsIndex(state),
                note: "This square's index already lists " + name + ".kas for this address. The KNS testnet index has not listed it. No covenant was deployed.",
              },
            };
          }
          if (!body.token) {
            throw new Error("This desk inscribes the funded test wallet it handed you. A pasted address uses the KNS app.");
          }
          const nameKey = "n:" + name;
          if (inscribing.has(key) || inscribing.has(nameKey)) throw new Error("This name is already being inscribed.");
          inscribing.add(key);
          inscribing.add(nameKey);
          try {
            const run = deps.inscribe || inscribeForGuest;
            const out = await run({ address, name, token: body.token });
            if (!out || out.pending || !out.inscriptionId) {
              return {
                status: 200,
                body: {
                  ok: true,
                  pending: true,
                  name,
                  note: (out && out.note) || "The commit is on Testnet-14. Press Inscribe again to finish this name.",
                },
              };
            }
            return await queue(async () => {
              const marked = applyInscribed(state, { address, name, inscriptionId: out.inscriptionId }, deps.now());
              const noted = recordSquareName(marked.state, {
                name,
                owner: address,
                inscriptionId: out.inscriptionId,
                source: "square",
              }, deps.now());
              state = noted.state;
              deps.save(state);
              return {
                status: 200,
                body: {
                  ...marked.result,
                  account: publicAccount(state, address),
                  feeKas: out.feeKas,
                  kns: publicKnsIndex(state),
                },
              };
            });
          } finally {
            inscribing.delete(key);
            inscribing.delete(nameKey);
          }
        }
        if (pathname === "/api/1984/layer/display") {
          const hit = await layerGate(body.name, address);
          return await queue(async () => {
            const show = body.show === true;
            const verified = withVerified(state, hit, body.name, address, now);
            const current = verified.sites && verified.sites[normalizeLabel(body.name)];
            let base = verified;
            if (show || current) {
              base = applyClaim(verified, { address, name: body.name, kns: "tn10" }, now).state;
            }
            if (!show && !(base.sites && base.sites[normalizeLabel(body.name)])) {
              if (base !== state) {
                state = base;
                deps.save(state);
              }
              return {
                status: 200,
                body: { ok: true, displayName: "", note: "This square shows the tKAS address.", account: publicAccount(state, address) },
              };
            }
            const out = applyDisplay(base, { address, name: body.name, show }, now);
            state = out.state;
            deps.save(state);
            return { status: 200, body: { ...out.result, account: publicAccount(state, address) } };
          });
        }
        if (pathname === "/api/1984/layer/claim") {
          const hit = await layerGate(body.name, address);
          return await queue(async () => {
            const base = withVerified(state, hit, body.name, address, now);
            const out = applyClaim(base, { address, name: body.name, kns: "tn10" }, now);
            state = out.state;
            deps.save(state);
            if (hit.found && hit.found.index === "square") {
              out.result.note = "This address owns " + normalizeLabel(body.name) + ".kas on this square's index. The KNS testnet index is still the network record. This desk did not register it. No covenant was deployed.";
            }
            return { status: 200, body: out.result };
          });
        }
        if (pathname === "/api/1984/layer/save") {
          const hit = await layerGate(body.name, address);
          return await queue(async () => {
            const base = withVerified(state, hit, body.name, address, now);
            const claimed = applyClaim(base, { address, name: body.name, kns: "tn10" }, now);
            const out = applySite(claimed.state, {
              address,
              name: body.name,
              title: body.title,
              tagline: body.tagline,
              about: body.about,
              welcome: body.welcome,
              accent: body.accent,
              linkLabel: body.linkLabel,
              linkUrl: body.linkUrl,
              offers: body.offers,
            }, now);
            state = out.state;
            deps.save(state);
            const bodyOut = { ...out.result };
            if (hit.found && hit.found.index === "square") {
              bodyOut.note = "Published " + normalizeLabel(body.name) + ".kas on this square's index. The KNS testnet index is still the network record. Visitors can open the page. No covenant was deployed.";
            }
            return { status: 200, body: bodyOut };
          });
        }
        if (pathname === "/api/1984/layer/buy") {
          return await queue(async () => {
            const out = applyOfferBuy(state, { address, name: body.name, offer: body.offer, rail: body.rail }, now);
            state = out.state;
            deps.save(state);
            return { status: 200, body: { ...out.result, account: publicAccount(state, address) } };
          });
        }
        if (pathname === "/api/1984/layer/default") {
          return await queue(async () => {
            const out = applyDefault(state, { address, name: body.name || "" }, now);
            state = out.state;
            deps.save(state);
            return { status: 200, body: { ...out.result, account: publicAccount(state, address) } };
          });
        }
        if (pathname === "/api/1984/layer/seal") {
          return await sealLayer(address, body);
        }
        if (pathname === "/api/1984/layer/seal/open") {
          return await openSeal(address, body);
        }
        if (pathname === "/api/1984/chat/handshake") {
          return await queue(async () => {
            const out = applyHandshake(state, { address, to: body.to }, now);
            state = out.state;
            deps.save(state);
            return { status: 200, body: { ...out.result, account: publicAccount(state, address) } };
          });
        }
        if (pathname === "/api/1984/chat/accept") {
          return await queue(async () => {
            const out = applyAccept(state, { address, from: body.from }, now);
            state = out.state;
            deps.save(state);
            return { status: 200, body: { ...out.result, account: publicAccount(state, address) } };
          });
        }
        if (pathname === "/api/1984/chat/send") {
          return await queue(async () => {
            const out = applyMessage(state, { address, to: body.to, text: body.text }, now);
            state = out.state;
            deps.save(state);
            return { status: 200, body: { ...out.result, account: publicAccount(state, address) } };
          });
        }
        if (pathname === "/api/1984/vault/save") {
          return await queue(async () => {
            const out = applyVaultSave(state, {
              address,
              id: body.id,
              title: body.title,
              body: body.body,
              readers: body.readers,
              openAt: body.openAt,
              purpose: body.purpose,
              basis: body.basis,
            }, now);
            state = out.state;
            deps.save(state);
            return { status: 200, body: out.result };
          });
        }
        if (pathname === "/api/1984/vault/seal") {
          return await queue(async () => {
            const out = applyVaultSeal(state, { address, id: body.id }, now);
            state = out.state;
            deps.save(state);
            return { status: 200, body: out.result };
          });
        }
        if (pathname === "/api/1984/stream/buy") return await buyStream(address, body, false);
        if (pathname === "/api/1984/stream/open") {
          const row = titleById(state, body.id);
          if (!row) throw new Error("That title is not on SI stream.");
          const link = playLink(row, address);
          if (link.locked) {
            return { status: 402, body: { ok: false, locked: true, cents: link.cents, error: "Pay for this title to play it." } };
          }
          return { status: 200, body: { ok: true, ...link } };
        }
        if (pathname === "/api/1984/stream/share") {
          return await queue(async () => {
            const row = normalizeShare(body, address);
            row.at = now;
            state = addTitle(state, row);
            deps.save(state);
            return { status: 200, body: { ok: true, id: row.id, ...publicStream(state, ownedStreamIds(address)) } };
          });
        }
        if (pathname === "/api/1984/stream/remove") {
          return await queue(async () => {
            state = removeTitle(state, body.id, address);
            deps.save(state);
            return { status: 200, body: { ok: true, ...publicStream(state, ownedStreamIds(address)) } };
          });
        }
        return { status: 404, body: { ok: false, error: "Not found." } };
      } catch (err) {
        const status = Number(err && err.status) || 400;
        return { status, body: { ok: false, error: err.message || String(err), moved: !!err.moved } };
      }
    },
  };
}

const dir = path.dirname(fileURLToPath(import.meta.url));
const ledgerFile = process.env.LEDGER_FILE || path.join(dir, "ledger.json");

function loadFile() {
  try {
    const parsed = JSON.parse(fs.readFileSync(ledgerFile, "utf8"));
    if (!parsed || typeof parsed !== "object") return freshState();
    if (!parsed.hunts || typeof parsed.hunts !== "object" || Array.isArray(parsed.hunts)) parsed.hunts = {};
    return parsed;
  } catch {
    return freshState();
  }
}

function pauseSync(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {}
}

function saveFile(state) {
  const tmp = ledgerFile + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state));
  let last;
  for (let i = 0; i < 8; i += 1) {
    try {
      fs.renameSync(tmp, ledgerFile);
      return;
    } catch (err) {
      last = err;
      const code = err && err.code;
      if (code !== "EPERM" && code !== "EBUSY") break;
      pauseSync(25);
    }
  }
  throw last;
}

let singleton;

export function service1984() {
  if (!singleton) {
    warmNodeWindow();
    const guests = guestDesk();
    singleton = create1984Service({
      load: loadFile,
      save: saveFile,
      fetch: globalThis.fetch,
      now: () => Date.now(),
      lookupTx: lookupAccepted,
      guests,
      pegLock: createPegLock(),
      pay: async (to, sompi) => {
        const { payTn10 } = await import("../faucet/pay.mjs");
        const { squareFeeRate } = await import("./peg-chain.mjs");
        return payTn10(to, sompi, undefined, async () => squareFeeRate());
      },
    });
    guests.onGone = (address) => singleton.forget(address);
  }
  return singleton;
}

export async function handle1984Request(req, res, url, tools) {
  if (req.method === "OPTIONS") {
    tools.sendJson(res, 204, {}, req);
    return;
  }
  let body = {};
  if (req.method === "POST") {
    const raw = await tools.readBody(req);
    if (raw.length > 20_000) {
      tools.sendJson(res, 400, { ok: false, error: "Request too large." }, req);
      return;
    }
    try {
      body = raw ? JSON.parse(raw) : {};
    } catch {
      tools.sendJson(res, 400, { ok: false, error: "Send JSON." }, req);
      return;
    }
  }
  const result = await service1984().handle({
    method: req.method,
    pathname: url.pathname,
    query: url.searchParams,
    body,
    ip: tools.clientIp(req),
  });
  tools.sendJson(res, result.status, result.body, req);
}
