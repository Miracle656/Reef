import { WalletAction } from "@/components/wallet-action";
import { about } from "@/lib/cards";

export const metadata = about("swap");

/** /wallet/swap: Swap SUI for USDC. */
export default function Page() {
  return <WalletAction action="swap" />;
}
