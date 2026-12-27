import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { ANSWER_MS, fetchWithin, wallet, type activity } from "@umbra/core";
import { Days } from "@/components/days";
import { Big, Bone, Job, Main, Pill, Quiet, Sentence, StepIn, T, ToneLink, Words, Wrong } from "@/components/kit";
import { Payment } from "@/components/payments";
import { ToWelcome } from "@/components/to-welcome";
import { WalletNav } from "@/components/wallet-nav";
import { Lines } from "@/components/wallet-screen";
import { useAuth } from "@/lib/auth";
import { WALLET_API_URL, walletConfig } from "@/lib/config";
import type { HistoryItem } from "@/lib/wallet-data";

const TITLE = "Activity";

type Filter = "all" | Exclude<activity.ActivityKind, "fee">;
const FILTERS: readonly { value: Filter; show: string }[] = [
  { value: "all", show: "Everything" },
  { value: "in", show: "Received" },
  { value: "out", show: "Sent" },
  { value: "swap", show: "Swapped" },
  { value: "cashout", show: "Cashed out" },
];
/** What the large number counts. */
const COUNTED: Record<Filter, string> = { all: "payments", in: "received", out: "sent", swap: "swapped", cashout: "cashed out" };
/** What will be here once there is one, and the job that makes the first: its colour is its name, and its screen's. */
const START = {
  in: { job: "receive", icon: "down", name: "Receive", line: "Your address, as a code or to copy", none: "Money that comes in will be listed here." },
  out: { job: "send", icon: "send", name: "Send", line: "To an address or a .sui name", none: "Money you send will be listed here." },
  swap: { job: "swap", icon: "swap", name: "Swap", line: "SUI to dollars, and back", none: "What you swap will be listed here." },
  cashout: { job: "cashout", icon: "bank", name: "Cash out", line: "Naira, to your bank account", none: "What you send to your bank will be listed here." },
} as const;

/**
 * Everything that has happened in the wallet, newest first under its day, with
 * a choice of what to show and older pages on request. Read from the web
 * wallet's /api/activity, the same history the browser shows.
 */
export default function Activity() {
  const router = useRouter();
  const { address } = useAuth();
  const [filter, setFilter] = useState<Filter>("all");
  const [pulled, setPulled] = useState(false);

  const qc = useQueryClient();
  const history = useInfiniteQuery({
    queryKey: ["wallet-activity-all", address],
    enabled: Boolean(address),
    refetchInterval: 45_000,
    initialPageParam: null as string | null,
    getNextPageParam: (last: { older: string | null }) => last.older,
    queryFn: async ({ pageParam }): Promise<{ items: HistoryItem[]; older: string | null }> => {
      const res = await fetchWithin(ANSWER_MS, `${WALLET_API_URL}/api/activity?owner=${address}${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ""}`);
      if (!res.ok) throw new Error("History can't be read right now.");
      const body = (await res.json()) as { items: HistoryItem[]; older?: string | null };
      return { items: body.items, older: body.older ?? null };
    },
  });

  if (!address || !walletConfig) return <ToWelcome />;
  // A transaction that only cost its fee moved no money worth a line.
  const all = (history.data?.pages ?? []).flatMap((p) => p.items).filter((i) => i.kind !== "fee");
  const items = filter === "all" ? all : all.filter((i) => i.kind === filter);
  const place = {
    tone: "activity",
    title: TITLE,
    nav: <WalletNav />,
    refreshing: pulled,
    onRefresh: () => {
      setPulled(true);
      void history.refetch().finally(() => setPulled(false));
    },
  };

  if (!history.data && history.isError) {
    return (
      <Job {...place} step="stuck" top={<Sentence size={46}>Your history can&apos;t be read right now</Sentence>}>
        <T size={17} color="soft">
          Your money isn&apos;t affected.
        </T>
        <Main label={history.isFetching ? "Trying…" : "Try again"} busy={history.isFetching} onPress={() => void history.refetch()} style={{ marginTop: 18 }} />
      </Job>
    );
  }

  if (history.data && all.length === 0 && !history.hasNextPage) {
    return (
      <Job
        {...place}
        step="empty"
        top={
          <View style={{ flexGrow: 1, justifyContent: "flex-end", paddingBottom: 8 }}>
            <Words>Nothing here yet</Words>
            <T size={18} lh={1.35} style={{ marginTop: 14 }}>
              Payments you get, send or swap will show up here.
            </T>
            <Main icon="down" label="Receive" onPress={() => router.push("/receive" as never)} style={{ marginTop: 22 }} />
          </View>
        }
      />
    );
  }

  // Only where the wallet can do it. Home has asked about cashing out already: its answer will do, nothing more is asked from here.
  const can = filter === "swap" ? walletConfig.network === wallet.SWAP_NETWORK : filter === "cashout" ? qc.getQueryData<{ available: boolean }>(["cashout-info", address])?.available === true : true;
  return (
    <Job
      {...place}
      step="list"
      top={
        <>
          {history.data ? <Big text={`${items.length}${history.hasNextPage && items.length ? "+" : ""}`} small={` ${filter === "all" && items.length === 1 && !history.hasNextPage ? "payment" : COUNTED[filter]}`} max={150} /> : <Bone width="66%" height={132} radius={34} style={{ marginVertical: 8 }} />}
          <View accessibilityRole="radiogroup" accessibilityLabel="What to show" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
            {FILTERS.map((f) => (
              <Pill key={f.value} label={f.show} on={filter === f.value} onPress={() => setFilter(f.value)} style={{ paddingLeft: 20, paddingRight: 20 }} />
            ))}
          </View>
        </>
      }
    >
      <StepIn id={filter}>
        {!history.data ? (
          <Lines rows={7} />
        ) : items.length === 0 ? (
          filter === "all" || history.hasNextPage ? (
            <T w="bold" size={18} lh={1.35}>
              None in what is loaded so far. Show older to look further back.
            </T>
          ) : (
            <None kind={filter} can={can} />
          )
        ) : (
          <Days items={items} at={(i) => i.at} id={(i) => i.digest} many={["payment", "payments"]}>
            {(item, time) => <Payment item={item} time={time} />}
          </Days>
        )}
      </StepIn>
      {history.hasNextPage ? (
        <View style={{ marginTop: 26, gap: 12 }}>
          {history.isFetchNextPageError ? <Wrong>Couldn&apos;t load older payments.</Wrong> : null}
          <Quiet label={history.isFetchingNextPage ? "Loading…" : "Show older"} disabled={history.isFetchingNextPage} onPress={() => void history.fetchNextPage()} />
        </View>
      ) : items.length > 0 ? (
        <T size={14} color="soft" style={{ marginTop: 20, paddingHorizontal: 4 }}>
          That is everything.
        </T>
      ) : null}
    </Job>
  );
}

/** None of one kind yet: what will be here, and the way to the first. */
function None({ kind, can }: { kind: keyof typeof START; can: boolean }) {
  const router = useRouter();
  const { job, icon, name, line, none } = START[kind];
  return (
    <View style={{ gap: 18 }}>
      <T w="bold" size={18} lh={1.35}>
        {none}
      </T>
      {can ? (
        <ToneLink tone={job} icon={icon} line={line} onPress={() => router.push(`/${job}` as never)}>
          {name}
        </ToneLink>
      ) : null}
    </View>
  );
}
