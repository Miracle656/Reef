import { WalletAddMoney } from "@/components/wallet-add-money";
import { about } from "@/lib/cards";

export const metadata = about("add");

/** /wallet/add: Add money from a Nigerian bank account by transfer. */
export default function Page() {
  return <WalletAddMoney />;
}
