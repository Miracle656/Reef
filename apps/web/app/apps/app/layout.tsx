import { about } from "@/lib/cards";

/** What a link to one app shows: the page of all of them, since which one it is stands in the address. */
export const metadata = about("apps", { partly: true });

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return children;
}
