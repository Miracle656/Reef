import { WalletInvite } from "@/components/wallet-invite";
import { about } from "@/lib/cards";

export const metadata = about("invite");

/** /wallet/invite: your own invite link, and how many people made a wallet through it. */
export default function Page() {
  return <WalletInvite />;
}
