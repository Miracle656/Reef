import { WalletLink } from "@/components/wallet-link";
import { about } from "@/lib/cards";

export const metadata = about("link");

/** /wallet/link: Send money with a link, and see the links sent before. */
export default function Page() {
  return <WalletLink />;
}
