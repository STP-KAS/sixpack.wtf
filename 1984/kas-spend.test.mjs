import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buyAskLine, kasSpendAction, lockSigner, payKind, redeemAskLine, settleLine, shopBanner, swapAskLine, tn10TxUrl, txidFromWallet } from "./kas-spend.mjs";

test("a guest shop payment stays on the server, which asks before the key signs", () => {
  assert.equal(kasSpendAction({ kind: "guest", txid: "", needsConfirm: true, ready: false }), "guest");
});

test("a shop buy names this square's ledger, and a tKAS swap names the transaction", () => {
  const shop = payKind("shop");
  const lock = payKind("lock");
  assert.match(shop, /square's ledger/);
  assert.match(shop, /SquarePeg spend is a Testnet 14 lock/);
  assert.match(lock, /Testnet 14 payment/);
  assert.match(lock, /square's own ledger/);
  const bank = payKind("bank");
  const covenant = payKind("covenant");
  assert.match(bank, /SquarePeg script/);
  assert.match(bank, /cannot sign the script/);
  assert.match(bank, /Redeem returns that lock/);
  assert.equal(covenant, "This is a SquarePeg lock on Testnet 14. The script holds your tKAS. K Dollar is the classroom invoice. Redeem returns the tKAS.");
  assert.doesNotMatch(covenant, /Argent|vProg|KCC-20|POCencept|KUSDT|not dollars/);
  assert.doesNotMatch(bank, /Argent|vProg|not dollars/);
  assert.match(shop, /share of tKAS goes to the reserve/);
  assert.equal(settleLine(true), "Settled. Confirmations are ongoing.");
  assert.equal(settleLine(false), "Settled on this ledger.");
  const client = readFileSync(new URL("./client.mjs", import.meta.url), "utf8");
  assert.match(client, /info\.kind \? settleLine\(!!chain\)/);
  assert.match(client, /Waiting for Testnet 14 to settle/);
  assert.match(client, /confirmations are still ongoing/);
  assert.match(client, /Miner fee is extra tKAS/);
  assert.match(client, /The miner fee is always tKAS/);
  assert.doesNotMatch(client, /extra KAS/);
  assert.doesNotMatch(client, /always KAS/);
  assert.match(client, /settleLine\(false\)/);
});

test("a shop purchase shows a banner, including an ordinary item", () => {
  assert.equal(shopBanner("keys"), "Launch into space.");
  assert.equal(shopBanner("lap"), "One lap.");
  assert.equal(shopBanner("coffee"), "Paid.");
  assert.equal(shopBanner("water"), "Paid.");
});

const PAGE = "kaspatest:qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq";
const OTHER = "kaspatest:qzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz";

test("a bank lock signs with Kasware when that wallet is the page address", () => {
  assert.equal(lockSigner({ kind: "kasware", pageAddress: PAGE, kit: true }), "kit");
  assert.equal(lockSigner({ kind: "kasware", pageAddress: PAGE, kit: false, kaswareReady: true }), "kasware");
  assert.equal(lockSigner({
    kind: "address",
    pageAddress: PAGE,
    kit: false,
    kaswareReady: true,
    kaswareAddress: PAGE.toUpperCase(),
  }), "kasware");
  assert.equal(lockSigner({ kind: "address", pageAddress: PAGE, kit: true, kaswareReady: false }), "stop");
  assert.equal(lockSigner({ kind: "kasware", pageAddress: PAGE, kit: false, kaswareReady: false }), "absent");
  assert.equal(lockSigner({
    kind: "kasware",
    pageAddress: PAGE,
    kit: true,
    kaswareReady: true,
    kaswareAddress: OTHER,
  }), "mismatch");
  assert.equal(lockSigner({
    kind: "address",
    pageAddress: PAGE,
    kaswareReady: true,
    kaswareAddress: "kaspa:qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq",
  }), "mainnet");
  assert.equal(txidFromWallet('{"txid":"ab"}'), "ab");
  assert.equal(txidFromWallet({ id: "cd" }), "cd");
});

test("a shop buy and a swap ask on the page", () => {
  assert.equal(buyAskLine("Coffee", "2.50 POCencept"), "You want to buy Coffee for 2.50 POCencept?");
  assert.equal(swapAskLine("1.00", "POCencept", "KUSDT"), "You want to swap 1.00 POCencept for KUSDT?");
  assert.equal(swapAskLine("1.00", "KUSDT", "tKAS"), "You want to swap 1.00 KUSDT for tKAS?");
  assert.equal(redeemAskLine("1.00", "KUSDT"), "You want to redeem 1.00 KUSDT for tKAS?");
  assert.equal(redeemAskLine("1.00", "KUSD"), "You want to redeem 1.00 KUSD for tKAS?");
  assert.equal(buyAskLine("", ""), "You want to buy this for this?");
});

test("open tx stays blank while Testnet 14 has no explorer", () => {
  const id = "a7a042501c32cfede58d8672b12a86deaaa2f538606d82002d2e286e689028e7";
  assert.equal(tn10TxUrl(id), "");
  assert.equal(tn10TxUrl(id.toUpperCase()), "");
  assert.equal(tn10TxUrl({ txid: id }), "");
  assert.equal(tn10TxUrl("Tx " + id), "");
  assert.equal(tn10TxUrl(""), "");
  assert.equal(tn10TxUrl("[object Object]"), "");
  assert.equal(tn10TxUrl("https://tn10.kaspa.stream/transactions/" + id), "");
});

test("a wallet shop payment asks before it signs, then signs, and a pasted txid is only claimed", () => {
  assert.equal(kasSpendAction({ kind: "kasware", txid: "", needsConfirm: true, ready: false }), "ask");
  assert.equal(kasSpendAction({ kind: "kasware", txid: "", needsConfirm: false, ready: true }), "sign");
  assert.equal(kasSpendAction({ kind: "kastle", txid: "ab", needsConfirm: false, ready: false }), "credit");
  assert.equal(kasSpendAction({ kind: "kasware", txid: "", needsConfirm: false, ready: false }), "stop");
});
