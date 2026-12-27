import { useQuery } from "@tanstack/react-query";
import { useAuth } from "./auth";
import { isNew, useSeen } from "./notif-seen";
import { trpc } from "./trpc";

export type Notification = Awaited<ReturnType<typeof trpc.notifications.query>>[number];

/** What people did about you: who followed you, and what they said, liked and passed on. The bell and its page ask the same question, so they never disagree. */
export function useNotifications() {
  const { address } = useAuth();
  return useQuery({ queryKey: ["notifications", address], queryFn: () => trpc.notifications.query({ address: address!, limit: 40 }), enabled: Boolean(address), refetchInterval: 30_000 });
}

/** How many of them came since their page was last looked at on this phone (lib/notif-seen.ts). */
export function useUnreadNotifications(): number {
  const { address } = useAuth();
  const list = useNotifications();
  const seen = useSeen(address);
  return address ? (list.data ?? []).filter((n) => isNew(n, seen)).length : 0;
}
