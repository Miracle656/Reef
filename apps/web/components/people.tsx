"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { walrus, type Profile } from "@umbra/core";
import { useSocialAccount } from "@/lib/account";
import { umbraConfig } from "@/lib/config";
import { nameOf, useFollow, useFollowing } from "@/lib/people";
import { toneOf } from "@/lib/tones";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Bone } from "./skeleton";
import { Button, Spinner, type ButtonProps } from "./ui";
import { WalletMark } from "./wallet-mark";

/** Somebody's picture; without one, or when it can't be fetched any more, the mark their address draws. */
export function Face({ address, blob, src, className = "h-11 w-11" }: { address: string; blob?: string | null; /** a picture that isn't stored yet */ src?: string | null; className?: string }) {
  const from = src ?? (blob ? walrus.urlFor(umbraConfig, blob) : null);
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span className={cn("block shrink-0 overflow-hidden rounded-full bg-[#15151a]", className)}>
      {from && from !== broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={from} alt="" onError={() => setBroken(from)} className="h-full w-full object-cover" />
      ) : (
        <WalletMark address={address} className="h-full w-full" />
      )}
    </span>
  );
}

/** Follow somebody, or stop. Not drawn on yourself, and not before it is known which of the two it does. */
export function FollowButton({ target, name, size = "md", className = "" }: { target: string; name: string; size?: ButtonProps["size"]; className?: string }) {
  const follow = useFollow(target);
  if (follow.self) return null;
  if (!follow.known) return <Bone className={cn("w-[96px] rounded-full", size === "lg" ? "h-14" : "h-11", className)} />;
  return (
    <Button size={size} variant={follow.on ? "outline" : "primary"} disabled={follow.busy} aria-pressed={follow.on} aria-label={follow.on ? `Following ${name}. Press to stop.` : `Follow ${name}`} onClick={follow.press} className={cn("shrink-0", className)}>
      {follow.busy ? <Spinner /> : null}
      {follow.on ? "Following" : "Follow"}
    </Button>
  );
}

/** One person in a list, on their own colour. All of it opens their page, apart from the button. */
export function PersonRow({ person, line, action }: { person: Profile; line?: ReactNode; action?: ReactNode }) {
  const name = nameOf(person, person.owner);
  return (
    <li className="on-tint relative flex items-center gap-3 rounded-[26px] py-3 pl-3 pr-3.5 transition-transform has-[>a:active]:scale-[0.985]" style={{ background: toneOf(person.owner) }}>
      <Face address={person.owner} blob={person.avatarBlobId} className="h-14 w-14" />
      <span className="min-w-0 flex-1">
        <Link href={`/u/${person.handle}`} className="block truncate pb-px text-[20px] font-black leading-tight tracking-[-0.025em] after:absolute after:inset-0 after:rounded-[26px]">
          <bdi>{name}</bdi>
        </Link>
        <span className="block truncate text-[15px] font-medium">
          @{person.handle}
          {line}
        </span>
      </span>
      <span className="relative">{action ?? <FollowButton target={person.owner} name={name} />}</span>
    </li>
  );
}

/** The newest people here who weren't followed yet when the list was drawn. Somebody followed from it stays on it, and their button says so: the next person would move up under the finger otherwise. */
export function useNewPeople(count: number) {
  const me = useSocialAccount()?.address;
  const people = useQuery({ queryKey: ["suggested-profiles", me], queryFn: () => trpc.suggestedProfiles.query({ viewer: me, limit: 20 }) });
  const following = useFollowing(me);
  const before = useRef<{ me: string | undefined; followed: Set<string> } | null>(null);
  if (before.current?.me !== me) before.current = null;
  if (following.data) before.current ??= { me, followed: new Set(following.data) };
  // Who is followed comes a moment later: until then, nobody, rather than people who vanish again.
  if (!people.data || (me && !before.current && !following.errorUpdateCount)) return [];
  return people.data.filter((p) => p.owner !== me && !before.current?.followed.has(p.owner)).slice(0, count);
}
