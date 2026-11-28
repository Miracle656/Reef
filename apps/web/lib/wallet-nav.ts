/** What the wallet page can open under its tiles. */
export type WalletPanel = "receive" | "send" | "swap" | "cashout";

/** Fired on `window` to open a panel when the wallet page is already showing. */
export const WALLET_OPEN_EVENT = "reef:wallet-open";

/**
 * Open a panel on the wallet page from anywhere (the bottom bar's middle
 * button). On the wallet page it is an event; from another page it is a visit
 * with `?open=`, which the page reads once and clears.
 */
export function openWalletPanel(panel: WalletPanel, pathname: string, push: (href: string) => void) {
  if (pathname.startsWith("/wallet")) window.dispatchEvent(new CustomEvent<WalletPanel>(WALLET_OPEN_EVENT, { detail: panel }));
  else push(`/wallet?open=${panel}`);
}
