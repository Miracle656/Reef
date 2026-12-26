/** The wallet's actions. Each is a page: /wallet/<action>. */
export type WalletPanel = "receive" | "send" | "swap" | "cashout";

/** Go to one of the wallet's actions; each has a page of its own (/wallet/send and so on). */
export function openWalletPanel(panel: WalletPanel, _pathname: string, push: (href: string) => void) {
  push(`/wallet/${panel}`);
}

/** The coin a link asks for (`/wallet/send?coin=SUI`, from that coin's page), when it is one of `symbols`. */
export function coinInLink(symbols: string[]): string | null {
  const wanted = new URLSearchParams(window.location.search).get("coin")?.toUpperCase();
  return symbols.find((s) => s.toUpperCase() === wanted) ?? null;
}
