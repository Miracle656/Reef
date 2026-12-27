import { about } from "@/lib/cards";

/** What a link to Apps shows. */
export const metadata = about("apps");

export default function AppsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
