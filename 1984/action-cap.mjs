/** One ceiling for the whole 1984 environment.
 * Swap, spend, shield, inscribe, vault, stream, in-square chat, and the help desk.
 * 120 actions a minute per address by default. The node and the covenant set the real pace.
 */
export const ACTION_WINDOW_MS = 60_000;
/** Default 120 actions a minute per address (was 10,000). Override with SIXPACK_ACTION_CAP. */
function envCap() {
  const raw = process.env.SIXPACK_ACTION_CAP;
  if (raw === undefined || String(raw).trim() === "") return 120;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 120;
}
export const ACTION_CAP = envCap();
