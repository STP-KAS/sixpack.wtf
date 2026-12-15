/** Classroom copy of https://shorless.com/how-it-works/. Never print a seed. */

export const SHORLESS_URL = "https://shorless.com/how-it-works/";

export const SHORLESS_NOTE = Object.freeze({
  title: "How this wallet works",
  source: SHORLESS_URL,
  lines: Object.freeze([
    "This square wallet follows Shorless, a wallet a Kaspa developer is making. Hash-based keys. Not an elliptic-curve Kaspa import.",
    "Shorless default backup is a BIP-39 24-word seed. This desk never shows, prints, or stores a seed on the page.",
    "Shorless-only keys cannot import an existing Kaspa elliptic-curve wallet. Open a funded test address here and move tKAS to it.",
    "Seedless mode locks the key in phone hardware (Android Keystore or iOS Keychain) and never exports it. This tab's funded guest is the classroom form of that: the pool key stays off the page.",
    "Seedless trade-off: if the phone is lost, broken, wiped, or the screen lock is removed, there is no recovery. This tab matches the same browser. Another browser cannot be matched.",
  ]),
});

export function shorlessGateHtml() {
  return (
    '<p class="fine">This wallet follows <a href="' +
    SHORLESS_URL +
    '" target="_blank" rel="noopener">Shorless</a>: hash-based keys, never a seed on this page, no elliptic Kaspa import.</p>'
  );
}
