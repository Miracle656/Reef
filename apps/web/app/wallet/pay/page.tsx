import { WalletPay } from "@/components/wallet-pay";
import { about } from "@/lib/cards";

export const metadata = about("pay", { partly: true });

/** /wallet/pay: a payment someone asked for, by link or QR code, ready to check and approve. */
export default function Page() {
  return <WalletPay />;
}
