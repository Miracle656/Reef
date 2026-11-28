/** The wallet's actions. Each is a page: /wallet/<action>. */
export type WalletPanel = "receive" | "send" | "swap" | "cashout";

/** Go to one of the wallet's actions; each has a page of its own (/wallet/send and so on). */
export function openWalletPanel(panel: WalletPanel, _pathname: string, push: (href: string) => void) {
  push(`/wallet/${panel}`);
}
