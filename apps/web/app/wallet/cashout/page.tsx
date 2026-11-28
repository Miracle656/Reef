import { WalletAction } from "@/components/wallet-action";

/** /wallet/cashout: Turn dollars into naira in a Nigerian bank account. */
export default function Page() {
  return <WalletAction action="cashout" />;
}
