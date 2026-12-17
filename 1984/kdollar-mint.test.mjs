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
  assert.match(mint, /200 tKAS/);
  assert.match(mint, /Spend it at the cafe/);
  assert.match(sliceFn(client, "mintTkasSompi"), /kind !== "5"/);
  assert.match(sliceFn(client, "mintTkasSompi"), /kind !== "200"/);
  assert.match(sliceFn(client, "mintWithTkas"), /buyKdollar/);
  assert.doesNotMatch(sliceFn(client, "mintWithTkas"), /const buyOlaf = !picked/);
  assert.match(sliceFn(client, "mintKdollarSompi"), /\/api\/1984\/guest\/mint/);
  assert.match(sliceFn(client, "spend"), /\/api\/1984\/guest\/spend/);
  assert.match(sliceFn(client, "spend"), /rail === "poc"/);
  assert.match(service, /pathname === "\/api\/1984\/guest\/mint"/);
  assert.match(service, /classroomRail\(body.rail \|\| "kas"\)/);
  assert.match(service, /sompiForCents\(1n, usd\)/);
  assert.match(html, /not Kaspa Dollar the product/);
  assert.match(html, /1984\/client\.mjs\?v=223/);
  assert.match(sliceFn(client, "paintShorlessLines"), /YOU PAY/);
  assert.match(sliceFn(client, "paintShorlessLines"), /YOU RECEIVE/);
  assert.match(sliceFn(client, "paintShorlessLines"), /Shorless AMM would give/);
  assert.match(sliceFn(client, "paintShorlessLines"), /this put mints pool shares/);
  assert.match(sliceFn(client, "paintShorlessLines"), /this take burns pool shares/);
  assert.match(sliceFn(client, "paintShorlessLines"), /shop ticket/);
  assert.match(sliceFn(client, "paintShorlessLines"), /Paper Hall escrow/);
  assert.match(sliceFn(client, "paintKdollarPreview"), /paintShorlessLines/);
  assert.match(sliceFn(client, "paintKdollarPreview"), /shorlessQuoteForConvert/);
  assert.match(sliceFn(client, "paintLockPreview"), /paintShorlessLines/);
  assert.match(sliceFn(client, "paintLockPreview"), /shorlessQuoteForConvert/);
  assert.match(sliceFn(client, "mintKdollarSompi"), /linkedShorless/);
  assert.match(sliceFn(client, "buyPaper"), /linkedShorless/);
  assert.match(sliceFn(client, "openPaperEscrow"), /linkedShorless/);
  assert.match(sliceFn(client, "runPoolPut"), /linkedShorless/);
  assert.match(sliceFn(client, "runPoolTake"), /linkedShorless/);
  assert.match(sliceFn(client, "tookPayment"), /linkedShorless/);
  assert.match(service, /attachShorless/);
  assert.match(service, /shorlessQuoteForConvert/);
  assert.match(service, /shorlessQuoteForPut/);
  assert.match(service, /shorlessQuoteForTake/);
  assert.match(service, /shorlessQuoteForSpend/);
  assert.match(service, /shorlessQuoteForOpen/);
});

test("the classroom pool stores tKAS and K Dollar beside the Shorless vault", () => {
  assert.match(sliceFn(client, "paintPool"), /The three things/);
  assert.match(sliceFn(client, "paintPool"), /Put into the pool/);
  assert.match(sliceFn(client, "paintPool"), /Shorless DEX/);
  assert.match(sliceFn(client, "paintPoolPreview"), /YOU PAY/);
  assert.match(sliceFn(client, "paintPoolPreview"), /YOU RECEIVE/);
  assert.match(sliceFn(client, "paintPool"), /EUR classroom/);
  assert.match(sliceFn(client, "paintPool"), /Shorless vault/);
  assert.match(sliceFn(client, "paintPool"), /There is no real dollar/);
  assert.match(sliceFn(client, "runPoolPut"), /\/api\/1984\/guest\/pool\/put/);
  assert.match(sliceFn(client, "runPoolBuy"), /\/api\/1984\/guest\/pool\/buy/);
  assert.match(sliceFn(client, "runPoolBuy"), /payload\.want/);
  assert.match(sliceFn(client, "runPoolTransfer"), /\/api\/1984\/guest\/pool\/transfer/);
  assert.match(sliceFn(client, "runPoolTake"), /\/api\/1984\/guest\/pool\/take/);
  assert.match(sliceFn(client, "paintVault"), /The three things/);
  assert.match(sliceFn(client, "paintBank"), /bank-pool/);
  assert.match(html, /Shorless DEX: vault and DexCore together/);
  assert.match(service, /pathname === "\/api\/1984\/guest\/pool\/put"/);
  assert.match(service, /pathname === "\/api\/1984\/guest\/pool\/quote"/);
  assert.match(service, /pathname === "\/api\/1984\/guest\/pool\/register"/);
  assert.match(service, /pathname === "\/api\/1984\/guest\/pool\/move"/);
  assert.match(service, /quotePayForOut/);
  assert.match(sliceFn(client, "paintPool"), /DexCore registers pairs/);
  assert.match(sliceFn(client, "runPoolRegister"), /\/api\/1984\/guest\/pool\/register/);
  assert.match(sliceFn(client, "runPoolMoveReserve"), /\/api\/1984\/guest\/pool\/move/);
});

test("a bank swap below 0.01 raises YOU PAY to the live-price floor", () => {
  assert.match(sliceFn(client, "paintLockPreview"), /Need at least/);
  assert.match(sliceFn(client, "paintLockPreview"), /Swap uses that floor/);
  assert.match(sliceFn(client, "paintLockPreview"), /paintShorlessLines/);
  assert.match(sliceFn(client, "paintShorlessLines"), /YOU PAY/);
  const raise = sliceFn(client, "raiseLockToMintFloor");
  assert.match(raise, /sompiForCents\(1n/);
  assert.match(sliceFn(client, "lock"), /raiseLockToMintFloor\(sompi\)/);
});

test("a failed bank swap stops the Done spinner", () => {
  const lock = sliceFn(client, "lock");
  assert.match(lock, /hideSteps\(\)/);
  assert.match(lock, /if \(!body\.ok\) \{[\s\S]*hideSteps\(\)/);
  assert.match(sliceFn(client, "showSteps"), /finished = index >= steps\.length/);
  assert.match(sliceFn(client, "showSteps"), /load\.hidden = finished/);
});
