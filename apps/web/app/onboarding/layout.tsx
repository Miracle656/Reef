import { about } from "@/lib/cards";

/** What a link to picking a name on the feed shows. */
export const metadata = about("name");

export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
