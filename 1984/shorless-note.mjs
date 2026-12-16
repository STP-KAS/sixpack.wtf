/** Classroom copy of https://shorless.com/how-it-works/. Never print a seed. */

export const SHORLESS_URL = "https://shorless.com/how-it-works/";
export const SHORLESS_SITE = "https://shorless.com";

export const SHORLESS_NOTE = Object.freeze({
  title: "How this wallet works",
  source: SHORLESS_URL,
  lines: Object.freeze([
    "This square wallet follows Shorless, a wallet a Kaspa developer is making. Hash-based keys. Not an elliptic-curve Kaspa import.",
    "Shorless default backup is a BIP-39 24-word seed. This desk never shows, prints, or stores a seed on the page.",
    "Shorless-only keys cannot import an existing Kaspa elliptic-curve wallet. Open a funded test address here and move tKAS to it.",
    "Seedless mode locks the key in phone hardware (Android Keystore or iOS Keychain) and never exports it. This tab's funded guest is the classroom form of that: the pool key stays off the page.",
    "Seedless trade-off: if the phone is lost, broken, wiped, or the screen lock is removed, there is no recovery. This tab matches the same browser. Another browser cannot be matched.",
    "Pay path: a kaspatest: URI, optional ?amount=, or paste a 64-hex txid. Never a seed. Never import an elliptic Kaspa wallet. Never a mainnet kaspa: URI.",
    "Alexander Säfström introduced Shorless on 7 Dec 2026 as the first PQ-safe mobile-first Kaspa wallet, coming to the app store. This square is the classroom pay path, not that app.",
  ]),
});

function amountFromQuery(q) {
  if (!q) return "";
  const params = new URLSearchParams(q);
  const a = String(params.get("amount") || params.get("amt") || "").trim();
  if (!a || !/^[0-9]+(?:\.[0-9]+)?$/.test(a)) return "";
  return a;
}

/** Parse a Shorless-style paste. Never returns a seed. */
export function shorlessPay(input) {
  const s = String(input || "").trim();
  if (!s) return { kind: "", value: "", amount: "" };
  const words = s.split(/[\s,]+/).filter(Boolean);
  if (words.length >= 12) return { kind: "", value: "", amount: "" };
  if (/^kaspa:/i.test(s) && !/^kaspatest:/i.test(s)) return { kind: "", value: "", amount: "" };
  if (/^[0-9a-f]{64}$/i.test(s)) return { kind: "txid", value: s.toLowerCase(), amount: "" };
  const m = s.match(/^kaspatest:([a-z0-9]+)(?:\?(.+))?$/i);
  if (m) {
    return {
      kind: "address",
      value: ("kaspatest:" + m[1]).toLowerCase(),
      amount: amountFromQuery(m[2]),
    };
  }
  return { kind: "", value: "", amount: "" };
}

export function shorlessPayUri(input) {
  const pay = shorlessPay(input);
  return pay.kind === "address" || pay.kind === "txid" ? pay.value : "";
}

export function shorlessGateHtml() {
  return (
    '<p class="fine">This wallet follows <a href="' +
    SHORLESS_URL +
    '" target="_blank" rel="noopener">Shorless</a>: hash-based keys, never a seed on this page, no elliptic Kaspa import. Pay with a kaspatest: URI or a pasted txid.</p>'
  );
}
