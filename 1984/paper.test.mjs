import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  applyPaperBuy,
  applyPaperCancel,
  applyPaperFill,
  applyPaperOpen,
  applyPaperQuote,
  applyPaperRedeem,
  applyPaperSell,
  applyPaperTransfer,
  applyPractice,
  applySpend,
  freshState,
  publicAccount,
  publicPaper,
  stepQuote,
} from "./ledger.mjs";
import { ARGENT_APP, ARGENT_PIN, CAP_DEN, CAP_NUM, OTS_CHAIN, PAPERS, PAPER_NOTE, paperById, quoteCents } from "./paper.mjs";
import {
  otherOraclePriv,
  signFloorOpen,
  signFloorQuote,
  signPaperCancel,
  signPaperFill,
  signPaperRedeem,
  signPaperTransfer,
} from "./floor-oracle.mjs";
import { sompiForCents } from "./money.mjs";
import { create1984Service } from "./service.mjs";
import { shopVisit, world } from "./world.mjs";

const USER = "kaspatest:qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq";
const PEER = "kaspatest:qpppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppp";
const NOW = Date.UTC(2026, 11, 15, 18, 0, 0);
const ARTIFACT_ID = "3a62f6bf7dd03f8038d5de0f7e10a2eb3198481bc570ceb899b819f492b43ab3";

function desk() {
  let state = null;
  const svc = create1984Service({
    squareOpen: true,
    load: () => state || freshState(),
    save: (next) => {
      state = next;
    },
    fetch: async () => ({ ok: false, status: 404, json: async () => ({}) }),
    now: () => NOW,
    guests: {
      async sessionKey({ token, address }) {
        if (token !== "good" || address !== USER) throw new Error("This test tab does not match that address.");
        return { key: "22".repeat(32), address };
      },
    },
  });
  return { svc, read: () => state };
}

function post(svc, pathname, body) {
  return svc.handle({
    method: "POST",
    pathname,
    query: new URLSearchParams(),
    body: { address: USER, network: "testnet-10", token: "good", ...body },
    ip: "127.0.0.1",
  });
}

async function signedOpen(state, input, now, priv) {
  const quote = quoteCents(state, input.paper);
  const seq = (state.paper && state.paper.seq) || "0";
  const signed = await signFloorOpen({
    paper: input.paper,
    shares: input.shares,
    cents: quote,
    seq,
    address: input.address,
    priv,
  });
  return applyPaperOpen(
    state,
    { ...input, oracleSig: signed.oracleSig, oraclePk: signed.oraclePk },
    now
  );
}

async function signedFill(state, input, now, priv) {
  const row = state.paper.escrows[String(input.escrow)];
  const signed = await signPaperFill({
    escrow: String(row.id),
    paper: row.paper,
    shares: row.shares,
    live: row.live,
    address: input.address,
    priv,
  });
  return applyPaperFill(
    state,
    { ...input, ownerSig: signed.ownerSig, ownerPk: signed.ownerPk },
    now
  );
}

async function signedCancel(state, input, now, priv) {
  const row = state.paper.escrows[String(input.escrow)];
  const signed = await signPaperCancel({
    escrow: String(row.id),
    paper: row.paper,
    shares: row.shares,
    live: row.live,
    address: input.address,
    priv,
  });
  return applyPaperCancel(
    state,
    { ...input, ownerSig: signed.ownerSig, ownerPk: signed.ownerPk },
    now
  );
}

async function signedTransfer(state, input, now, priv) {
  const signed = await signPaperTransfer({
    escrow: String(input.escrow || ""),
    paper: input.paper,
    shares: input.shares,
    live: "2",
    address: input.address,
    to: input.to,
    priv,
  });
  return applyPaperTransfer(
    state,
    { ...input, ownerSig: signed.ownerSig, ownerPk: signed.ownerPk },
    now
  );
}

async function signedRedeem(state, input, now, priv) {
  let escrow = String(input.escrow || "");
  let paper = input.paper;
  let shares = input.shares;
  let live = "2";
  if (input.escrow && state.paper && state.paper.escrows) {
    const row = state.paper.escrows[String(input.escrow)];
    if (row) {
      paper = row.paper;
      shares = row.shares;
      live = row.live;
      escrow = String(row.id);
    }
  }
  const signed = await signPaperRedeem({
    escrow,
    paper,
    shares,
    live,
    address: input.address,
    priv,
  });
  return applyPaperRedeem(
    state,
    { ...input, ownerSig: signed.ownerSig, ownerPk: signed.ownerPk },
    now
  );
}

test("the Sutton pin compiled PaperHall and did not weld the OTS vault", () => {
  const source = readFileSync(new URL("./covenant/paper/paper.ag", import.meta.url), "utf8");
  const pin = readFileSync(new URL("./covenant/paper/SOURCE.txt", import.meta.url), "utf8");
  const artifact = JSON.parse(readFileSync(new URL("./covenant/paper/build/artifact.json", import.meta.url), "utf8"));
  assert.match(pin, /a7675a3203608b3c0220f287f82ce49503399fa9/);
  assert.match(pin, /d04d0fd9e954c4d781154c7406402d7db5a502c3/);
  assert.match(pin, /not KCC-20/i);
  assert.match(pin, /Do not weld the OTS/);
  assert.match(source, /app PaperHall/);
  assert.match(source, /actor Floor/);
  assert.match(source, /actor Paper/);
  assert.match(source, /next_cents \* 4 <= cents \* 5/);
  assert.match(source, /cents \* 4 <= next_cents \* 5/);
  assert.match(source, /live: ESCROW/);
  assert.match(source, /live: SHARE/);
  assert.doesNotMatch(source, /blake3/);
  assert.doesNotMatch(source, /receive_vault/);
  assert.equal(artifact.app, "PaperHall");
  assert.equal(artifact.id, ARTIFACT_ID);
  assert.equal(artifact.generator.name, "argentc");
  assert.doesNotMatch(JSON.stringify(artifact.root), /C:\\\\Users|C:\/Users/i);
  assert.equal(ARGENT_APP, "PaperHall");
  assert.equal(ARGENT_PIN, "a7675a3203608b3c0220f287f82ce49503399fa9");
  assert.equal(OTS_CHAIN, "d04d0fd9e954c4d781154c7406402d7db5a502c3");
  assert.equal(CAP_NUM, 5n);
  assert.equal(CAP_DEN, 4n);
  assert.match(PAPER_NOTE, /Not a security/);
  assert.match(PAPER_NOTE, /No perpetuals/);
  assert.match(PAPER_NOTE, /TESLA/);
  assert.equal(PAPERS.length, 4);
  assert.equal(paperById("hash").id, "tesla");
  assert.equal(paperById("hash").ticker, "TESLA");
  assert.equal(paperById("hash").cents, 25);
  assert.equal(paperById("tesla").cents, 25);
  assert.equal(paperById("spacex").ticker, "SPACEX");
  assert.equal(paperById("nvidia").ticker, "NVIDIA");
  assert.equal(paperById("keyence").ticker, "KEYENCE");
  assert.equal(paperById("keyence").cents, 30);
});

test("the till fills a Paper share from POCencept and redeems it", () => {
  let state = applyPractice(freshState(), { address: USER }, NOW).state;
  const spendPaper = () =>
    applySpend(state, { address: USER, shop: "paper", sku: "hash", rail: "poc", confirmed: true }, NOW);
  assert.throws(spendPaper, /paper desk/);
  const bought = applyPaperBuy(
    state,
    { address: USER, paper: "hash", shares: "2", rail: "poc", confirmed: true },
    NOW
  );
  assert.equal(bought.result.ok, true);
  assert.equal(bought.result.filled, true);
  assert.equal(bought.result.ticker, "TESLA");
  assert.equal(bought.result.shares, "2");
  assert.equal(bought.result.cents, "50");
  assert.equal(bought.result.quote, "25");
  const account = publicAccount(bought.state, USER);
  assert.equal(account.paper.tesla, "2");
  assert.equal(account.poc, "1950");
  const book = publicPaper(bought.state);
  assert.equal(book.papers.find((row) => row.id === "tesla").supply, "2");
  const sold = applyPaperSell(
    bought.state,
    { address: USER, paper: "hash", shares: "1", rail: "poc" },
    NOW
  );
  assert.equal(sold.result.ok, true);
  assert.equal(publicAccount(sold.state, USER).paper.tesla, "1");
  assert.equal(publicAccount(sold.state, USER).poc, "1975");
  assert.equal(publicPaper(sold.state).filled, 1);
  assert.throws(
    () => applyPaperSell(sold.state, { address: USER, paper: "hash", shares: "1", rail: "kas" }, NOW),
    /tKAS stays a buy rail/
  );
});

test("the floor oracle refuses a quote step larger than 25 percent", () => {
  const state = freshState();
  const up = stepQuote(state, { paper: "hash", cents: "31" });
  assert.equal(up.result.cents, "31");
  assert.throws(() => stepQuote(state, { paper: "hash", cents: "32" }), /25 percent/);
  assert.throws(() => stepQuote(state, { paper: "hash", cents: "19" }), /25 percent/);
  const down = stepQuote(state, { paper: "hash", cents: "20" });
  assert.equal(down.result.cents, "20");
});

test("Floor.quote refuses a signature from another key", async () => {
  const state = freshState();
  const nowCents = quoteCents(state, "bps");
  const foreign = await signFloorQuote({
    paper: "bps",
    cents: "12",
    nowCents,
    seq: "0",
    priv: otherOraclePriv(),
  });
  await assert.rejects(
    () =>
      applyPaperQuote(state, {
        paper: "bps",
        cents: "12",
        oracleSig: foreign.oracleSig,
        oraclePk: foreign.oraclePk,
      }),
    /not this floor/
  );
  const ok = await signFloorQuote({ paper: "bps", cents: "12", nowCents, seq: "0" });
  const quoted = await applyPaperQuote(state, {
    paper: "bps",
    cents: "12",
    oracleSig: ok.oracleSig,
    oraclePk: ok.oraclePk,
  });
  assert.equal(quoted.result.cents, "12");
  assert.equal(quoted.result.oracle, true);
});

test("Paper.transfer moves shares and leaves supply put", async () => {
  let state = applyPractice(freshState(), { address: USER }, NOW).state;
  const bought = applyPaperBuy(
    state,
    { address: USER, paper: "hash", shares: "2", rail: "poc", confirmed: true },
    NOW
  );
  const moved = await signedTransfer(
    bought.state,
    { address: USER, to: PEER, paper: "hash", shares: "1" },
    NOW
  );
  assert.equal(moved.result.ok, true);
  assert.equal(moved.result.transfer, "checkSig");
  assert.equal(publicAccount(moved.state, USER).paper.tesla, "1");
  assert.equal(publicAccount(moved.state, PEER).paper.tesla, "1");
  assert.equal(publicPaper(moved.state).papers.find((row) => row.id === "tesla").supply, "2");
  const filled = Object.values(moved.state.paper.escrows || {}).filter((row) => Number(row.live) === 2);
  assert.equal(filled.length, 2);
  assert.equal(filled.filter((row) => String(row.address).toLowerCase() === USER.toLowerCase()).length, 1);
  assert.equal(filled.filter((row) => String(row.address).toLowerCase() === PEER.toLowerCase()).length, 1);
  const sold = applyPaperSell(moved.state, { address: PEER, paper: "hash", shares: "1", rail: "poc" }, NOW);
  assert.equal(publicAccount(sold.state, PEER).paper.tesla, "0");
  assert.equal(publicPaper(sold.state).papers.find((row) => row.id === "tesla").supply, "1");
  assert.equal(publicPaper(sold.state).filled, 1);
  const left = Object.values(sold.state.paper.escrows || {}).filter((row) => Number(row.live) === 2);
  assert.equal(left.length, 1);
  assert.equal(String(left[0].address).toLowerCase(), USER.toLowerCase());
  await assert.rejects(
    () => signedTransfer(moved.state, { address: USER, to: USER, paper: "hash", shares: "1" }, NOW),
    /another address/
  );
});

test("Floor.open holds escrow, Paper.cancel refunds, Paper.fill writes the share", async () => {
  let state = applyPractice(freshState(), { address: USER }, NOW).state;
  const opened = await signedOpen(
    state,
    { address: USER, paper: "hash", shares: "1", rail: "poc", confirmed: true },
    NOW
  );
  assert.equal(opened.result.ok, true);
  assert.equal(opened.result.filled, false);
  assert.equal(opened.result.live, 1);
  assert.equal(opened.result.oracle, true);
  assert.equal(opened.result.open, "checkSig");
  assert.equal(publicAccount(opened.state, USER).paper.tesla, "0");
  assert.equal(publicPaper(opened.state).papers.find((row) => row.id === "tesla").supply, "0");
  assert.equal(publicPaper(opened.state).escrows.length, 1);
  assert.equal(publicPaper(opened.state).escrows[0].ticker, "TESLA");
  assert.equal(publicAccount(opened.state, USER).poc, "1975");
  await assert.rejects(
    () => signedRedeem(opened.state, { address: USER, escrow: opened.result.escrow }, NOW),
    /cancelled, not redeemed/
  );
  const cancelled = await signedCancel(opened.state, { address: USER, escrow: opened.result.escrow }, NOW);
  assert.equal(cancelled.result.ok, true);
  assert.equal(cancelled.result.cancel, "checkSig");
  assert.equal(publicAccount(cancelled.state, USER).poc, "2000");
  assert.equal(publicPaper(cancelled.state).papers.find((row) => row.id === "tesla").supply, "0");
  assert.equal(publicPaper(cancelled.state).escrows.length, 0);
  const again = await signedOpen(
    cancelled.state,
    { address: USER, paper: "hash", shares: "1", rail: "poc", confirmed: true },
    NOW
  );
  const filled = await signedFill(again.state, { address: USER, escrow: again.result.escrow }, NOW);
  assert.equal(filled.result.filled, true);
  assert.equal(filled.result.fill, "checkSig");
  assert.equal(filled.result.owner, true);
  assert.equal(publicAccount(filled.state, USER).paper.tesla, "1");
  assert.equal(publicPaper(filled.state).papers.find((row) => row.id === "tesla").supply, "1");
  assert.equal(publicPaper(filled.state).escrows.length, 0);
  await assert.rejects(
    () => signedCancel(filled.state, { address: USER, escrow: again.result.escrow }, NOW),
    /redeemed, not cancelled/
  );
  const burned = await signedRedeem(filled.state, { address: USER, escrow: again.result.escrow }, NOW);
  assert.equal(burned.result.redeemed, true);
  assert.equal(burned.result.redeem, "checkSig");
  assert.equal(burned.result.live, 0);
  assert.equal(publicAccount(burned.state, USER).paper.tesla, "0");
  assert.equal(publicAccount(burned.state, USER).poc, "1975");
  assert.equal(publicPaper(burned.state).papers.find((row) => row.id === "tesla").supply, "0");
});

test("Floor.open spends prepaid covenant cents without a practice purse", async () => {
  await assert.rejects(
    () =>
      signedOpen(
        freshState(),
        { address: USER, paper: "hash", shares: "1", rail: "poc", confirmed: true },
        NOW
      ),
    /Not enough K Dollar/
  );
  const opened = await signedOpen(
    freshState(),
    { address: USER, paper: "hash", shares: "1", rail: "poc", confirmed: true, prepaidCents: 25n },
    NOW
  );
  assert.equal(opened.result.ok, true);
  assert.equal(opened.result.peg, true);
  assert.equal(opened.result.filled, false);
  assert.equal(opened.result.live, 1);
  assert.equal(publicAccount(opened.state, USER).paper.tesla, "0");
  assert.equal(publicAccount(opened.state, USER).poc, "0");
  const cancelled = await signedCancel(opened.state, { address: USER, escrow: opened.result.escrow }, NOW);
  assert.equal(publicAccount(cancelled.state, USER).poc, "25");
});

test("Floor.open takes a tKAS payment and Paper.fill writes the share", async () => {
  const txid = "ab".repeat(32);
  const opened = await signedOpen(
    freshState(),
    {
      address: USER,
      paper: "bps",
      shares: "1",
      rail: "kas",
      confirmed: true,
      usdPerKas: 0.05,
      payment: { paid: sompiForCents(15n, 0.05), txid },
    },
    NOW
  );
  assert.equal(opened.result.ok, true);
  assert.equal(opened.result.peg, false);
  assert.equal(opened.result.filled, false);
  assert.equal(opened.result.live, 1);
  assert.equal(opened.result.cents, "15");
  assert.equal(publicPaper(opened.state).escrows[0].rail, "kas");
  const filled = await signedFill(opened.state, { address: USER, escrow: opened.result.escrow }, NOW);
  assert.equal(filled.result.filled, true);
  assert.equal(filled.result.fill, "checkSig");
  assert.equal(publicAccount(filled.state, USER).paper.nvidia, "1");
  const burned = await signedRedeem(filled.state, { address: USER, paper: "bps", shares: "1" }, NOW);
  assert.equal(burned.result.redeemed, true);
  assert.equal(burned.result.redeem, "checkSig");
  assert.equal(publicAccount(burned.state, USER).paper.nvidia, "0");
  assert.equal(publicAccount(burned.state, USER).poc, "0");
  assert.equal(publicPaper(burned.state).papers.find((row) => row.id === "nvidia").supply, "0");
  const again = await signedOpen(
    freshState(),
    {
      address: USER,
      paper: "bps",
      shares: "1",
      rail: "kas",
      confirmed: true,
      usdPerKas: 0.05,
      payment: { paid: sompiForCents(15n, 0.05), txid: "cd".repeat(32) },
    },
    NOW
  );
  const cancelled = await signedCancel(again.state, { address: USER, escrow: again.result.escrow }, NOW);
  assert.equal(cancelled.result.live, 0);
  assert.equal(publicAccount(cancelled.state, USER).poc, "0");
  await assert.rejects(
    () =>
      signedOpen(
        freshState(),
        { address: USER, paper: "bps", shares: "1", rail: "kas", confirmed: true, usdPerKas: 0.05 },
        NOW
      ),
    /smaller than the quote/
  );
});

test("Floor.open refuses a signature from another key", async () => {
  const state = applyPractice(freshState(), { address: USER }, NOW).state;
  await assert.rejects(
    () =>
      signedOpen(
        state,
        { address: USER, paper: "hash", shares: "1", rail: "poc", confirmed: true },
        NOW,
        otherOraclePriv()
      ),
    /not this floor/
  );
  await assert.rejects(
    () =>
      applyPaperOpen(
        state,
        { address: USER, paper: "hash", shares: "1", rail: "poc", confirmed: true },
        NOW
      ),
    /did not sign this open/
  );
  const opened = await signedOpen(
    state,
    { address: USER, paper: "hash", shares: "1", rail: "poc", confirmed: true },
    NOW
  );
  assert.equal(opened.result.ok, true);
  assert.equal(opened.result.oracle, true);
  assert.equal(opened.result.open, "checkSig");
  assert.equal(opened.result.live, 1);
});

test("Paper.fill refuses a signature from another key", async () => {
  const opened = await signedOpen(
    applyPractice(freshState(), { address: USER }, NOW).state,
    { address: USER, paper: "hash", shares: "1", rail: "poc", confirmed: true },
    NOW
  );
  await assert.rejects(
    () => signedFill(opened.state, { address: USER, escrow: opened.result.escrow }, NOW, otherOraclePriv()),
    /not this paper's owner/
  );
  await assert.rejects(
    () => applyPaperFill(opened.state, { address: USER, escrow: opened.result.escrow }, NOW),
    /did not sign this fill/
  );
  const filled = await signedFill(opened.state, { address: USER, escrow: opened.result.escrow }, NOW);
  assert.equal(filled.result.ok, true);
  assert.equal(filled.result.filled, true);
  assert.equal(filled.result.live, 2);
  assert.equal(filled.result.fill, "checkSig");
  assert.equal(filled.result.owner, true);
});

test("Paper.cancel refuses a signature from another key", async () => {
  const opened = await signedOpen(
    applyPractice(freshState(), { address: USER }, NOW).state,
    { address: USER, paper: "hash", shares: "1", rail: "poc", confirmed: true },
    NOW
  );
  await assert.rejects(
    () => signedCancel(opened.state, { address: USER, escrow: opened.result.escrow }, NOW, otherOraclePriv()),
    /not this paper's owner/
  );
  await assert.rejects(
    () => applyPaperCancel(opened.state, { address: USER, escrow: opened.result.escrow }, NOW),
    /did not sign this cancel/
  );
  const cancelled = await signedCancel(opened.state, { address: USER, escrow: opened.result.escrow }, NOW);
  assert.equal(cancelled.result.ok, true);
  assert.equal(cancelled.result.live, 0);
  assert.equal(cancelled.result.cancel, "checkSig");
  assert.equal(cancelled.result.owner, true);
});

test("Paper.transfer refuses a signature from another key", async () => {
  const bought = applyPaperBuy(
    applyPractice(freshState(), { address: USER }, NOW).state,
    { address: USER, paper: "hash", shares: "1", rail: "poc", confirmed: true },
    NOW
  );
  await assert.rejects(
    () => signedTransfer(bought.state, { address: USER, to: PEER, paper: "hash", shares: "1" }, NOW, otherOraclePriv()),
    /not this paper's owner/
  );
  const moved = await signedTransfer(bought.state, { address: USER, to: PEER, paper: "hash", shares: "1" }, NOW);
  assert.equal(moved.result.ok, true);
  assert.equal(moved.result.transfer, "checkSig");
  assert.equal(publicAccount(moved.state, PEER).paper.tesla, "1");
});

test("Paper.redeem refuses a signature from another key", async () => {
  const opened = await signedOpen(
    applyPractice(freshState(), { address: USER }, NOW).state,
    { address: USER, paper: "hash", shares: "1", rail: "poc", confirmed: true },
    NOW
  );
  const filled = await signedFill(opened.state, { address: USER, escrow: opened.result.escrow }, NOW);
  await assert.rejects(
    () => signedRedeem(filled.state, { address: USER, escrow: opened.result.escrow }, NOW, otherOraclePriv()),
    /not this paper's owner/
  );
  await assert.rejects(
    () => applyPaperRedeem(filled.state, { address: USER, escrow: opened.result.escrow }, NOW),
    /did not sign this redeem/
  );
  const burned = await signedRedeem(filled.state, { address: USER, escrow: opened.result.escrow }, NOW);
  assert.equal(burned.result.ok, true);
  assert.equal(burned.result.redeemed, true);
  assert.equal(burned.result.redeem, "checkSig");
  assert.equal(publicAccount(burned.state, USER).paper.tesla, "0");
});

test("the till quotes through Floor.quote and transfers through Paper.transfer", async () => {
  const { svc } = desk();
  const purse = await post(svc, "/api/1984/practice", {});
  assert.equal(purse.status, 200);
  const foreignOpen = await signFloorOpen({
    paper: "hash",
    shares: "1",
    cents: "25",
    seq: "0",
    address: USER,
    priv: otherOraclePriv(),
  });
  const badOpen = await post(svc, "/api/1984/paper/open", {
    paper: "hash",
    shares: "1",
    rail: "poc",
    confirmed: true,
    oracleSig: foreignOpen.oracleSig,
    oraclePk: foreignOpen.oraclePk,
  });
  assert.equal(badOpen.status, 400);
  assert.match(badOpen.body.error, /not this floor/);
  const buy = await post(svc, "/api/1984/paper/buy", { paper: "hash", shares: "2", rail: "poc", confirmed: true });
  assert.equal(buy.status, 200);
  const foreignXfer = await signPaperTransfer({
    paper: "hash",
    shares: "1",
    live: "2",
    address: USER,
    to: PEER,
    priv: otherOraclePriv(),
  });
  const badXfer = await post(svc, "/api/1984/paper/transfer", {
    paper: "hash",
    shares: "1",
    to: PEER,
    ownerSig: foreignXfer.ownerSig,
    ownerPk: foreignXfer.ownerPk,
  });
  assert.equal(badXfer.status, 400);
  assert.match(badXfer.body.error, /not this paper's owner/);
  const moved = await post(svc, "/api/1984/paper/transfer", { paper: "hash", shares: "1", to: PEER });
  assert.equal(moved.status, 200);
  assert.equal(moved.body.transfer, "checkSig");
  assert.equal(moved.body.account.paper.tesla, "1");
  assert.equal(moved.body.toAccount.paper.tesla, "1");
  assert.equal(moved.body.book.papers.find((row) => row.id === "tesla").supply, "2");
  const up = await post(svc, "/api/1984/paper/quote", { paper: "hash", cents: "31" });
  assert.equal(up.status, 200);
  assert.equal(up.body.cents, "31");
  const over = await post(svc, "/api/1984/paper/quote", { paper: "hash", cents: "40" });
  assert.equal(over.status, 400);
  assert.match(over.body.error, /25 percent/);
  const fresh = freshState();
  const signed = await signFloorQuote({
    paper: "bps",
    cents: "12",
    nowCents: quoteCents(fresh, "bps"),
    seq: "0",
  });
  const quoted = await applyPaperQuote(fresh, {
    paper: "bps",
    cents: "12",
    oracleSig: signed.oracleSig,
    oraclePk: signed.oraclePk,
  });
  assert.equal(quoted.result.cents, "12");
  assert.equal(quoted.result.oracle, true);
  assert.equal(quoted.result.quote, "checkSig");
  await assert.rejects(
    () => applyPaperQuote(freshState(), { paper: "bps", cents: "12" }),
    /did not sign this quote/
  );
  const opened = await post(svc, "/api/1984/paper/open", { paper: "dag", shares: "1", rail: "poc", confirmed: true });
  assert.equal(opened.status, 200);
  assert.equal(opened.body.filled, false);
  assert.equal(opened.body.oracle, true);
  assert.equal(opened.body.open, "checkSig");
  const foreignCancel = await signPaperCancel({
    escrow: opened.body.escrow,
    paper: "dag",
    shares: "1",
    live: "1",
    address: USER,
    priv: otherOraclePriv(),
  });
  const badCancel = await post(svc, "/api/1984/paper/cancel", {
    escrow: opened.body.escrow,
    ownerSig: foreignCancel.ownerSig,
    ownerPk: foreignCancel.ownerPk,
  });
  assert.equal(badCancel.status, 400);
  assert.match(badCancel.body.error, /not this paper's owner/);
  const cancelled = await post(svc, "/api/1984/paper/cancel", { escrow: opened.body.escrow });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.cancel, "checkSig");
  assert.equal(cancelled.body.owner, true);
  const opened2 = await post(svc, "/api/1984/paper/open", { paper: "dag", shares: "1", rail: "poc", confirmed: true });
  const foreignFill = await signPaperFill({
    escrow: opened2.body.escrow,
    paper: "dag",
    shares: "1",
    live: "1",
    address: USER,
    priv: otherOraclePriv(),
  });
  const badFill = await post(svc, "/api/1984/paper/fill", {
    escrow: opened2.body.escrow,
    ownerSig: foreignFill.ownerSig,
    ownerPk: foreignFill.ownerPk,
  });
  assert.equal(badFill.status, 400);
  assert.match(badFill.body.error, /not this paper's owner/);
  const filled = await post(svc, "/api/1984/paper/fill", { escrow: opened2.body.escrow });
  assert.equal(filled.status, 200);
  assert.equal(filled.body.filled, true);
  assert.equal(filled.body.ticker, "SPACEX");
  assert.equal(filled.body.fill, "checkSig");
  assert.equal(filled.body.owner, true);
  const foreignRedeem = await signPaperRedeem({
    escrow: opened2.body.escrow,
    paper: "dag",
    shares: "1",
    live: "2",
    address: USER,
    priv: otherOraclePriv(),
  });
  const badRedeem = await post(svc, "/api/1984/paper/redeem", {
    escrow: opened2.body.escrow,
    ownerSig: foreignRedeem.ownerSig,
    ownerPk: foreignRedeem.ownerPk,
  });
  assert.equal(badRedeem.status, 400);
  assert.match(badRedeem.body.error, /not this paper's owner/);
  const burned = await post(svc, "/api/1984/paper/redeem", { escrow: opened2.body.escrow });
  assert.equal(burned.status, 200);
  assert.equal(burned.body.redeemed, true);
  assert.equal(burned.body.redeem, "checkSig");
  assert.equal(burned.body.account.paper.spacex, "0");
  assert.equal(burned.body.account.poc, filled.body.account.poc);
});

test("the paper desk answers on the till and takes practice POCencept", async () => {
  const { svc, read } = desk();
  const home = await svc.handle({
    method: "GET",
    pathname: "/api/1984",
    query: new URLSearchParams(),
    body: {},
    ip: "127.0.0.1",
  });
  assert.equal(home.status, 200);
  assert.equal(home.body.papers.argent.app, "PaperHall");
  assert.equal(home.body.papers.argent.pin, ARGENT_PIN);
  assert.equal(home.body.papers.argent.oracle, true);
  assert.equal(home.body.papers.argent.quote, "checkSig");
  assert.equal(home.body.papers.argent.open, "checkSig");
  assert.equal(home.body.papers.argent.fill, "checkSig");
  assert.equal(home.body.papers.argent.cancel, "checkSig");
  assert.equal(home.body.papers.argent.transfer, "checkSig");
  assert.equal(home.body.papers.argent.redeem, "checkSig");
  const listed = await svc.handle({
    method: "GET",
    pathname: "/api/1984/paper",
    query: new URLSearchParams(),
    body: {},
    ip: "127.0.0.1",
  });
  assert.equal(listed.status, 200);
  assert.equal(listed.body.ok, true);
  assert.match(listed.body.note, /Not a security/);
  const purse = await post(svc, "/api/1984/practice", {});
  assert.equal(purse.status, 200);
  const spent = await post(svc, "/api/1984/spend", { shop: "paper", sku: "hash", rail: "poc", confirmed: true });
  assert.equal(spent.status, 400);
  assert.match(spent.body.error, /paper desk/);
  const buy = await post(svc, "/api/1984/paper/buy", { paper: "dag", shares: "3", rail: "poc", confirmed: true });
  assert.equal(buy.status, 200);
  assert.equal(buy.body.ok, true);
  assert.equal(buy.body.ticker, "SPACEX");
  assert.equal(buy.body.shares, "3");
  assert.equal(buy.body.cents, "120");
  assert.equal(buy.body.account.paper.spacex, "3");
  const sold = await post(svc, "/api/1984/paper/sell", { paper: "dag", shares: "1", rail: "kusdt" });
  assert.equal(sold.status, 200);
  assert.equal(sold.body.account.paper.spacex, "2");
  assert.equal(read().paper.supply.spacex, "2");
});

test("Paper Hall sits between the cafe and the mint", () => {
  assert.equal(shopVisit("paper"), true);
  const hall = world().buildings.find((row) => row.id === "paper");
  assert.equal(hall.sign, "Paper");
  assert.equal(hall.x, 16);
  assert.equal(hall.y, 2);
  const quill = world().npcs.find((row) => row.shop === "paper");
  assert.equal(quill.name, "Quill");
  assert.match(quill.line, /Not a security/);
});
