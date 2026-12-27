"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { deepbook, type Profile } from "@umbra/core";
import { SOCIAL_EXTRAS } from "@/lib/config";
import { PAIRS, useDeepBook } from "@/lib/deepbook";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { BigField } from "@/components/big-field";
import { Nothing } from "@/components/feed";
import { PREVIEW } from "@/components/feed-ready";
import { Job, JobPage, Pill } from "@/components/job";
import { PairIcons } from "@/components/market-select";
import { PersonRow, useNewPeople } from "@/components/people";
import { Bone } from "@/components/skeleton";
import { Button } from "@/components/ui";

/** The longest name the feed's server looks for. */
const MOST = 64;
const asked = (words: string) => words.trim().replace(/^@+/, "").slice(0, MOST);

/** Find somebody by what they are called. Before anything is written: the newest people here. */
export default function SearchPage() {
  const [words, setWords] = useState("");
  const [q, setQ] = useState("");
  const field = useRef<HTMLDivElement>(null);

  // What was looked for stands in the address, so the way back from somebody's page finds it again.
  useEffect(() => {
    setWords(new URLSearchParams(location.search).get("q")?.slice(0, MOST) ?? "");
    // With a finger, the keyboard would cover the people who are shown first.
    if (window.matchMedia("(pointer: fine)").matches) field.current?.querySelector("input")?.focus({ preventScroll: true });
  }, []);
  const pause = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** What is written is looked for, once the typing stops, or before something it found is opened: put in the address after that, it would call the way there off. */
  const settle = () => {
    clearTimeout(pause.current);
    const next = asked(words);
    setQ(next);
    const at = next ? `?q=${encodeURIComponent(next)}` : "";
    if (at !== location.search) window.history.replaceState(null, "", location.pathname + at);
  };
  useEffect(() => {
    pause.current = setTimeout(settle, 250);
    return () => clearTimeout(pause.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words]);

  const found = useQuery({ queryKey: ["search-profiles", q], queryFn: () => trpc.searchProfiles.query({ q }), enabled: q !== "", placeholderData: keepPreviousData });
  const people = q ? found.data : undefined;
  return (
    <JobPage href="/feed">
      <Job
        tone="home"
        title="Search"
        note={PREVIEW}
        list
        level
        top={
          <div ref={field}>
            {/* Not a field of type "search": Safari cuts the tails off large letters in one. */}
            <BigField label="Find people" role="searchbox" inputMode="search" enterKeyHint="search" empty="Find people" value={words} onValue={setWords} maxLength={MOST} max={110} />
            <div className="mt-3 flex min-h-11 items-center justify-between gap-3 text-[17px] font-medium">
              By their handle or their name.
              {words ? (
                <Pill
                  className="px-4"
                  onClick={() => {
                    setWords("");
                    field.current?.querySelector("input")?.focus();
                  }}
                >
                  Clear
                </Pill>
              ) : null}
            </div>
          </div>
        }
      >
        <p role="status" className="sr-only">
          {people && !found.isPlaceholderData ? (people.length === 0 ? "Nobody found" : people.length === 1 ? "1 person" : `${people.length} people`) : ""}
        </p>
        <div onClickCapture={settle}>
          {!q ? (
            <NewHere />
          ) : people ? (
            people.length > 0 ? (
              <People people={people} className={found.isPlaceholderData ? "opacity-50" : ""} />
            ) : (
              <Nothing title={`Nobody called “${q.length > 24 ? `${q.slice(0, 23)}…` : q}”.`}>Try their handle, or fewer letters.</Nothing>
            )
          ) : found.isError ? (
            <Nothing title="The search didn't go through.">
              <Button size="lg" className="mt-2" onClick={() => found.refetch()}>
                Try again
              </Button>
            </Nothing>
          ) : (
            <div role="status" aria-label="Searching" className="space-y-2">
              {[0, 1, 2].map((i) => (
                <Bone key={i} className="h-20 w-full rounded-[26px]" />
              ))}
            </div>
          )}
        </div>
        {SOCIAL_EXTRAS ? <Pairs q={q} /> : null}
      </Job>
    </JobPage>
  );
}

const People = ({ people, className = "" }: { people: Profile[]; className?: string }) => (
  <ul className={cn("space-y-2 transition-opacity", className)}>
    {people.map((p) => (
      <PersonRow key={p.id} person={p} />
    ))}
  </ul>
);

function NewHere() {
  const people = useNewPeople(20);
  if (people.length === 0) return null;
  return (
    <section className="job-in">
      <h2 className="mb-3 text-[26px] font-black leading-none tracking-[-0.03em]">New here</h2>
      <People people={people} />
    </section>
  );
}

/** What can be traded. Trade is closed for now (lib/mode.ts: SOCIAL_EXTRAS). */
function Pairs({ q }: { q: string }) {
  const pairs = PAIRS.filter((p) => `${p.base} ${p.quote} ${p.key}`.toLowerCase().includes(q.toLowerCase()));
  if (pairs.length === 0) return null;
  return (
    <section className="mt-7">
      <h2 className="mb-3 text-[26px] font-black leading-none tracking-[-0.03em]">Token pairs</h2>
      <ul className="space-y-2">
        {pairs.map((p) => (
          <Pair key={p.key} id={p.key} base={p.base} quote={p.quote} />
        ))}
      </ul>
    </section>
  );
}

function Pair({ id, base, quote }: { id: string; base: string; quote: string }) {
  const db = useDeepBook();
  const mid = useQuery({ queryKey: ["mid", id], queryFn: () => deepbook.getMidPrice(db, id), refetchInterval: 20_000 });
  return (
    <li>
      <Link href="/trade" className="flex items-center gap-3.5 rounded-[22px] bg-[color:var(--field)] p-3.5 text-[17px] font-black">
        <PairIcons base={base} quote={quote} size={40} />
        <span className="flex-1">
          {base}/{quote}
        </span>
        {mid.data ? mid.data.toLocaleString("en-US", { maximumSignificantDigits: 5 }) : null}
      </Link>
    </li>
  );
}
