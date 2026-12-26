/** The ways to pay, in the words the page shows. */

export const RAIL_NAMES = Object.freeze({
  poc: "KSD",
  kdollar: "KSD",
  kusdt: "KSD",
  kas: "tKAS",
  olaf: "KSD",
});

/** The two-way swap. A buy pays tKAS or KSD. */
export const RAIL_DIFF = Object.freeze([
  Object.freeze({ id: "kas", name: "tKAS", short: "the coin" }),
  Object.freeze({ id: "poc", name: "KSD", short: "Kaspa dollar" }),
]);

/** The rail a buy will use. KSD is the poc invoice rail. Anything except tKAS is KSD. */
export function payRail(selected) {
  return selected === "kas" ? "kas" : "poc";
}

export const RAILS_NOTE = Object.freeze({
  title: "What each rail is",
  lines: Object.freeze([
    "tKAS is Testnet-14 KAS, the coin that moves. The miner fee is always tKAS. Take it to the bank. Miners are paid tKAS. They do not mint KSD into a pool.",
    "KSD is the Kaspa dollar on this square. It follows the kas-vault-lab vault and peg study: lock already-held tKAS at a quote, then invoice in KSD. It is not a stablecoin, and not USDT as gas.",
    "The swap is tKAS and KSD. The bank, the vault, and paper move those two.",
    "A vault mint locks tKAS someone already holds. Mint KSD in the mint building is that lock on this square, at the live quote. KVOT is a price vote in coinbase extra, not a mint of dollars. Electricity is not a redeemable reserve.",
    "A counter, the ticket, the snacks, a hop, gifts, SI stream, and the roadster take tKAS or KSD. Hunt Hall takes the same. Paper Hall buys, holds, and sells TESLA, SPACEX, NVIDIA, and KEYENCE. No perpetuals.",
    "Those rails are for a bill a stranger can take. This square is the classroom. A promise here does not buy the car, the service, the game, or the rental. TESLA, SPACEX, NVIDIA, and KEYENCE are testnet papers, not company shares.",
    "To pay on the square, mint KSD or swap tKAS for KSD at the bank, then spend it at a counter. No tKAS, go to the bank. No KSD, go to the mint or the bank and lock already-held tKAS.",
  ]),
  links: Object.freeze([
    Object.freeze(["Why, what, how", "https://github.com/STP-KAS/1984-why-what-how"]),
    Object.freeze(["1984 raw idea", "https://sixpack.wtf/rails.html"]),
    Object.freeze(["Rails", "https://sixpack.wtf/rails-why.html"]),
    Object.freeze(["kas-vault-lab", "https://github.com/STP-KAS/kas-vault-lab"]),
    Object.freeze(["Shorless how it works", "https://shorless.com/how-it-works/"]),
  ]),
});

export const SWAP_PAY = "To pay for something, mint KSD, or swap tKAS for KSD at the bank, then spend it.";

export function swapNeed(balances) {
  const poc = BigInt(balances.poc || 0);
  if (poc > 0n) return "";
  const lines = [SWAP_PAY];
  if (balances.kas != null && BigInt(balances.kas) <= 0n) lines.push("No tKAS. Go to the bank.");
  if (poc <= 0n) lines.push("No KSD. Go to the bank and swap.");
  return lines.join(" ");
}

export function shortRail(rail, have) {
  const none = BigInt(have || 0) <= 0n;
  const id = rail === "kdollar" ? "poc" : rail;
  if (id === "kas") return none ? "No tKAS. Go to the bank." : "Not enough tKAS. Go to the bank.";
  if (id === "poc" || id === "kusdt" || id === "olaf") return none ? "No KSD. Go to the bank and swap." : "Not enough KSD. Go to the bank and swap.";
  return "";
}

/** One line per rail. A known selection gets class "on". */
export function railLegendHtml(selected) {
  const onId = selected === "kas" || selected === "poc" || selected === "kdollar" ? (selected === "kdollar" ? "poc" : selected) : "";
  return '<ul class="rail-legend">' + RAIL_DIFF.map((row) => {
    const on = row.id === onId ? ' class="on"' : "";
    return '<li data-rail="' + row.id + '"' + on + "><strong>" + row.name + "</strong> " + row.short + "</li>";
  }).join("") + "</ul>";
}

/** The same lines as one bar control. A click opens the long note. */
export function railStripHtml() {
  const text = RAIL_DIFF.map((row) => row.name + " " + row.short).join(" · ");
  return '<p class="bal-extra rail-strip"><button type="button" class="rail-strip-btn" data-rails>' + text + "</button></p>";
}

/** The difference, the picker, and the button that opens the note. */
export function railBarHtml(selected) {
  const rail = payRail(selected);
  const shown = rail === "kusdt" || rail === "olaf" ? "poc" : rail;
  const picks = ["poc", "kas"].map((id) => {
    const on = id === shown ? ' class="on"' : "";
    return '<button type="button" data-rail-pick="' + id + '"' + on + ">" + RAIL_NAMES[id] + "</button>";
  }).join("");
  return '<div class="rail-bar">' + railLegendHtml(shown) + '<div class="booth-tabs">' + picks + '</div><button type="button" class="rails-open" data-rails>What are the rails?</button></div>';
}
