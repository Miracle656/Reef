/**
 * The line of history the received screen is showing. Held here rather than
 * passed in the route, so that a link from outside the app can't make ReeF draw
 * a receipt for money that never came.
 */
import type { HistoryItem } from "./wallet-data";

let held: { owner: string; item: HistoryItem } | null = null;

export function holdReceived(owner: string, item: HistoryItem) {
  held = { owner, item };
}

export const heldReceived = (owner: string): HistoryItem | null => (held?.owner === owner ? held.item : null);
