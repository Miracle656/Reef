import { WalletAction } from "@/components/wallet-action";
import { about } from "@/lib/cards";

export const metadata = about("receive");

/** /wallet/receive: The address and QR code to get paid at. */
export default function Page() {
  return <WalletAction action="receive" />;
}
