import assert from "node:assert/strict";
import test from "node:test";
import { SHORLESS_NOTE, SHORLESS_URL, shorlessGateHtml, shorlessPay, shorlessPayUri } from "./shorless-note.mjs";

test("Shorless copy stays seedless and names the pay path", () => {
  assert.equal(SHORLESS_URL, "https://shorless.com/how-it-works/");
  assert.equal(SHORLESS_NOTE.title, "How this wallet works");
  assert.match(SHORLESS_NOTE.lines[1], /never shows, prints, or stores a seed/);
  assert.match(SHORLESS_NOTE.lines[5], /kaspatest:/);
  assert.match(SHORLESS_NOTE.lines[5], /txid/);
  assert.match(SHORLESS_NOTE.lines[5], /Never a seed/);
  assert.match(SHORLESS_NOTE.lines[6], /PQ-safe/);
  const gate = shorlessGateHtml();
  assert.match(gate, /shorless\.com\/how-it-works/);
  assert.match(gate, /never a seed/);
  assert.match(gate, /kaspatest:/);
});

test("Shorless pay URI accepts kaspatest and a txid and refuses a seed phrase", () => {
  assert.equal(
    shorlessPayUri("kaspatest:qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqs6yd998"),
    "kaspatest:qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqs6yd998"
  );
  assert.equal(
    shorlessPayUri("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"),
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  );
  assert.equal(shorlessPayUri(""), "");
  assert.equal(shorlessPayUri("kaspa:qqs6yd998"), "");
  assert.equal(
    shorlessPayUri("abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about"),
    ""
  );
  assert.equal(
    shorlessPayUri("abandon, abandon, abandon, abandon, abandon, abandon, abandon, abandon, abandon, abandon, abandon, about"),
    ""
  );
});

test("Shorless pay parses a kaspatest URI amount and keeps a txid paste", () => {
  const uri = shorlessPay("kaspatest:qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqs6yd998?amount=20");
  assert.equal(uri.kind, "address");
  assert.equal(uri.value, "kaspatest:qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqs6yd998");
  assert.equal(uri.amount, "20");
  const tx = shorlessPay("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
  assert.equal(tx.kind, "txid");
  assert.equal(tx.value, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  assert.equal(shorlessPay("kaspa:qqs6yd998").kind, "");
  assert.equal(shorlessPay("word ".repeat(24).trim()).kind, "");
});
