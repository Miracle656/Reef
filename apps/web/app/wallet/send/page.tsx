import { WalletAction } from "@/components/wallet-action";
import { about } from "@/lib/cards";

export const metadata = about("send");

/** /wallet/send: Send money to a .sui name or a Sui address. */
export default function Page() {
  return <WalletAction action="send" />;
}
