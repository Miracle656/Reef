import { WalletEarn } from "@/components/wallet-earn";
import { about } from "@/lib/cards";

export const metadata = about("earn");

/** /wallet/earn: lend the wallet's dollars on NAVI, and take them back. */
export default function Page() {
  return <WalletEarn />;
}
