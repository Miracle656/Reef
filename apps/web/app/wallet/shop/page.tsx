import { WalletShop } from "@/components/wallet-shop";
import { about } from "@/lib/cards";

export const metadata = about("shop");

/** /wallet/shop: the wallet's shop: its sales, refunds, and the page customers pay from. */
export default function Page() {
  return <WalletShop />;
}
