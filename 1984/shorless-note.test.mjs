import assert from "node:assert/strict";
import test from "node:test";
import { SHORLESS_NOTE, SHORLESS_URL, shorlessGateHtml, shorlessPayUri } from "./shorless-note.mjs";

test("Shorless copy stays seedless and names the pay path", () => {
  assert.equal(SHORLESS_URL, "https://shorless.com/how-it-works/");
  assert.equal(SHORLESS_NOTE.title, "How this wallet works");
  assert.match(SHORLESS_NOTE.lines[1], /never shows, prints, or stores a seed/);
  assert.match(SHORLESS_NOTE.lines[5], /kaspatest:/);
  assert.match(SHORLESS_NOTE.lines[5], /txid/);
  assert.match(SHORLESS_NOTE.lines[5], /Never a seed/);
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
});
