import { about } from "@/lib/cards";

/** What a link to About ReeF shows: it is where the Android app is. */
export const metadata = about("about");

export default function AboutLayout({ children }: { children: React.ReactNode }) {
  return children;
}
