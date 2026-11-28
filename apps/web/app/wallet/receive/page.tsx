import { WalletAction } from "@/components/wallet-action";

/** /wallet/receive: The address and QR code to get paid at. */
export default function Page() {
  return <WalletAction action="receive" />;
}
