/**
 * When may a cart the server sent back replace what the screen shows?
 *
 * The cart updates the screen first and saves in the background. A reply that
 * left the server before a newer local change (another +5 on a budget, another
 * pick) is stale: showing it would make the number jump back, then forward again
 * when the next reply lands. That is the "lag" seen on the budget buttons.
 *
 * - "skip": a save is still running or waiting to be sent; its reply will settle it.
 * - "apply": nothing changed locally since this request started.
 * - "reconcile": the reply is stale but nothing else is coming; fetch the cart once more.
 */
export type ServerCartDecision = "apply" | "skip" | "reconcile";

export function decideServerCart(state: {
  /** Requests to the cart API still waiting for a reply (not counting this one). */
  inflight: number;
  /** Budget saves waiting for the user to stop clicking. */
  pendingSaves: number;
  /** The local change counter now. */
  versionNow: number;
  /** The local change counter when this request started. */
  versionAtStart: number;
}): ServerCartDecision {
  if (state.inflight > 0 || state.pendingSaves > 0) return "skip";
  if (state.versionNow === state.versionAtStart) return "apply";
  return "reconcile";
}

/** How long the budget buttons wait for the next click before saving, in ms. */
export const BUDGET_SAVE_DELAY_MS = 400;
