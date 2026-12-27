import { about } from "@/lib/cards";

/** What a link to the profile shows. The two pages under it say their own. */
export const metadata = about("profile");

export default function ProfileLayout({ children }: { children: React.ReactNode }) {
  return children;
}
