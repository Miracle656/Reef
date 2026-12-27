import { about } from "@/lib/cards";

/** What a link to the notifications shows. */
export const metadata = about("notifications");

export default function NotificationsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
