import { about } from "@/lib/cards";

/** What a link to the search shows. Who is looked for stands in the address. */
export const metadata = about("search", { partly: true });

export default function SearchLayout({ children }: { children: React.ReactNode }) {
  return children;
}
