import { about } from "@/lib/cards";

/** What a link to the wallet shows. Its pages that are worth sharing say their own. */
export const metadata = about("wallet");

export default function WalletLayout({ children }: { children: React.ReactNode }) {
  return children;
}
