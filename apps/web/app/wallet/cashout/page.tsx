import { WalletAction } from "@/components/wallet-action";
import { about } from "@/lib/cards";

export const metadata = about("cashout");

/** /wallet/cashout: Turn dollars into naira in a Nigerian bank account. */
export default function Page() {
  return <WalletAction action="cashout" />;
}
