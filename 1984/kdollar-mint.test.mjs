import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const client = readFileSync(new URL("./client.mjs", import.meta.url), "utf8");
const service = readFileSync(new URL("./service.mjs", import.meta.url), "utf8");
const html = readFileSync(new URL("../1984.html", import.meta.url), "utf8");

function sliceFn(source, name) {
  const start = source.indexOf("function " + name + "(");
  assert.notEqual(start, -1, name);
  const next = source.indexOf("\nfunction ", start + 1);
  return source.slice(start, next === -1 ? source.length : next);
}

test("the mint building invoices classroom K Dollar from already-held tKAS", () => {
  const mint = sliceFn(client, "paintMint");
  assert.match(mint, /Mint K Dollar/);
  assert.match(mint, /data-mint-view="kdollar"/);
  assert.match(mint, /data-mint-for="kdollar"/);
  assert.match(mint, /not a KSD mint/);
  assert.match(mint, /kas-vault-lab/);
  assert.match(sliceFn(client, "mintTkasSompi"), /kind !== "5"/);
  assert.match(sliceFn(client, "mintWithTkas"), /buyKdollar/);
  assert.doesNotMatch(sliceFn(client, "mintWithTkas"), /const buyOlaf = !picked/);
  assert.match(sliceFn(client, "mintKdollarSompi"), /\/api\/1984\/guest\/mint/);
  assert.match(service, /pathname === "\/api\/1984\/guest\/mint"/);
  assert.match(html, /not Kaspa Dollar the product/);
  assert.match(html, /1984\/client\.mjs\?v=212/);
});
