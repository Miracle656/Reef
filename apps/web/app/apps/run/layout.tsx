import { about } from "@/lib/cards";

/** The same for one that is opened inside ReeF. */
export const metadata = about("apps", { partly: true });

export default function RunLayout({ children }: { children: React.ReactNode }) {
  return children;
}
