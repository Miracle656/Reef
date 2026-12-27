import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, View, type TextInput } from "react-native";
import { useRouter } from "expo-router";
import { keepPreviousData, useIsFetching, useQuery } from "@tanstack/react-query";
import type { Profile } from "@umbra/core";
import { SOCIAL_EXTRAS } from "@/lib/config";
import { PAIRS, fetchMid, type Pair } from "@/lib/deepbook";
import { trpc } from "@/lib/trpc";
import { BigField } from "@/components/big-field";
import { PREVIEW } from "@/components/feed-ready";
import { Bone, Job, Main, Pill, T, Tap, useGround } from "@/components/kit";
import { PairIcons } from "@/components/market-select";
import { Nothing } from "@/components/nothing";
import { PersonRow, useNewPeople } from "@/components/people";
import { Rise } from "@/components/rise";
import { WalletNav } from "@/components/wallet-nav";

/** The longest name the feed's server looks for. */
const MOST = 64;
const asked = (words: string) => words.trim().replace(/^@+/, "").slice(0, MOST);

/** Find somebody by what they are called. Before anything is written: the newest people here. */
export default function Search() {
  const [words, setWords] = useState("");
  const [q, setQ] = useState("");
  // It has the focus only once it is touched: the keyboard would cover the people who are shown first.
  const field = useRef<TextInput>(null);
  useEffect(() => {
    const t = setTimeout(() => setQ(asked(words)), 250);
    return () => clearTimeout(t);
  }, [words]);

  const found = useQuery({ queryKey: ["search-profiles", q], queryFn: () => trpc.searchProfiles.query({ q }), enabled: q !== "", placeholderData: keepPreviousData });
  const people = q ? found.data : undefined;
  const aloud = people && !found.isPlaceholderData ? (people.length === 0 ? "Nobody found" : people.length === 1 ? "1 person" : `${people.length} people`) : "";
  useEffect(() => {
    if (aloud) AccessibilityInfo.announceForAccessibility(aloud);
  }, [aloud, q]);
  const again = () => {
    setWords("");
    setQ("");
    // With the keyboard put away it still has the focus, and wouldn't bring it back.
    field.current?.blur();
    field.current?.focus();
  };

  return (
    <Job
      tone="home"
      title="Search"
      note={PREVIEW}
      nav={<WalletNav />}
      top={
        <>
          <BigField ref={field} label="Find people" empty="Find people" value={words} onValue={setWords} maxLength={MOST} max={104} autoCapitalize="none" inputMode="search" returnKeyType="search" onSubmitEditing={() => setQ(asked(words))} />
          <View style={{ marginTop: 12, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 }}>
            <T size={17} style={{ flex: 1 }}>
              By their handle or their name.
            </T>
            {words ? <Pill label="Clear" onPress={again} /> : null}
          </View>
        </>
      }
    >
      {!q ? (
        <NewHere />
      ) : people ? (
        people.length > 0 ? (
          <People people={people} faint={found.isPlaceholderData} />
        ) : (
          <Nothing title={`Nobody called “${q.length > 24 ? `${q.slice(0, 23)}…` : q}”.`} action={<Main label="Search again" onPress={again} />}>
            Try their handle, or fewer letters.
          </Nothing>
        )
      ) : found.isError ? (
        <Nothing title="The search didn't go through." action={<Main label={found.isFetching ? "Trying…" : "Try again"} busy={found.isFetching} onPress={() => void found.refetch()} />} />
      ) : (
        <Coming />
      )}
      {SOCIAL_EXTRAS ? <Pairs q={q} /> : null}
    </Job>
  );
}

const People = ({ people, faint = false }: { people: Profile[]; faint?: boolean }) => (
  <View collapsable={false} style={{ gap: 8, opacity: faint ? 0.5 : 1 }}>
    {people.map((p, i) => (
      <Rise key={p.id} at={i}>
        <PersonRow person={p} />
      </Rise>
    ))}
  </View>
);

const Coming = () => (
  <View accessibilityLabel="Loading" style={{ gap: 8 }}>
    {[0, 1, 2, 3].map((i) => (
      <Bone key={i} width="100%" height={80} radius={26} />
    ))}
  </View>
);

const Heading = ({ children }: { children: string }) => (
  <T w="black" size={26} track={-0.03} accessibilityRole="header" style={{ marginBottom: 12 }}>
    {children}
  </T>
);

function NewHere() {
  const people = useNewPeople(20);
  const coming = useIsFetching({ queryKey: ["suggested-profiles"] }) + useIsFetching({ queryKey: ["following"] }) > 0;
  if (people.length === 0) return coming ? <Coming /> : null;
  return (
    <>
      <Heading>New here</Heading>
      <People people={people} />
    </>
  );
}

/** What can be traded. Only in the old Google build, never beside the wallet (lib/config.ts: SOCIAL_EXTRAS). */
function Pairs({ q }: { q: string }) {
  const pairs = PAIRS.filter((p) => `${p.base} ${p.quote} ${p.key}`.toLowerCase().includes(q.toLowerCase()));
  if (pairs.length === 0) return null;
  return (
    <View style={{ marginTop: 28 }}>
      <Heading>Token pairs</Heading>
      <View style={{ gap: 8 }}>
        {pairs.map((p) => (
          <PairRow key={p.key} pair={p} />
        ))}
      </View>
    </View>
  );
}

function PairRow({ pair }: { pair: Pair }) {
  const g = useGround();
  const router = useRouter();
  const mid = useQuery({ queryKey: ["mid", pair.key], queryFn: () => fetchMid(pair.key), refetchInterval: 20_000 });
  return (
    <Tap scale={0.985} onPress={() => router.push(`/asset/${pair.key}` as never)} style={{ flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 22, padding: 14, backgroundColor: g.field }}>
      <PairIcons base={pair.base} quote={pair.quote} size={40} />
      <T w="black" size={17} style={{ flex: 1 }}>
        {pair.base}/{pair.quote}
      </T>
      {mid.data ? (
        <T w="black" size={17}>
          {mid.data < 1 ? mid.data.toPrecision(4) : mid.data.toLocaleString("en-US", { maximumFractionDigits: 2 })}
        </T>
      ) : null}
    </Tap>
  );
}
