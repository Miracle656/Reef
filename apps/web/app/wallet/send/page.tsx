import { WalletAction } from "@/components/wallet-action";

/** /wallet/send: Send money to a .sui name or a Sui address. */
export default function Page() {
  return <WalletAction action="send" />;
}
