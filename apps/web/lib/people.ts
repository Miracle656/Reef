"use client";

import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { buildFollowTx, buildUnfollowTx, SponsorHttpError, type Profile } from "@umbra/core";
import { toast } from "@/components/toaster";
import { useSocialAccount } from "./account";
import { umbraConfig } from "./config";
import { MaybeDone, Said, useGasless } from "./gasless";
import { getFollowSetId } from "./objects";
import { straight } from "./post-text";
import { socialClient } from "./social-client";
import { trpc } from "./trpc";
import { shortAddr } from "./utils";

/**
 * The feed's server reads the chain a few seconds behind, so for a moment it
 * doesn't know what was just done here. Until it does, what was just saved, and
 * who was just followed, is put right as it is read: the page would jump back
 * otherwise, and a second change would start from the old one.
 */
const KNOWN_IN_MS = 20_000;
export const REFRESH_AT_MS = [0, 3_500, 8_000];

type Told = Pick<Profile, "displayName" | "bio" | "avatarBlobId">;
const saved = new Map<string, Told & { until: number }>();
const current = (p: Profile | null): Profile | null => {
  const own = p ? saved.get(p.owner) : undefined;
  if (!p || !own || own.until < Date.now()) return p;
  return { ...p, displayName: own.displayName, bio: own.bio, avatarBlobId: own.avatarBlobId };
};

/** Who is behind an address on the feed. Null once it is known that nobody is yet. `coming`: they have just made their profile, and are asked for until they are there. */
export function useProfile(address: string | undefined, coming = false) {
  return useQuery({
    queryKey: ["profile-by-addr", address],
    queryFn: async () => current(await trpc.profileByAddress.query({ address: address! })),
    enabled: Boolean(address),
    refetchInterval: coming ? (q) => (q.state.data ? false : 1500) : false,
  });
}
/** The same, by what they are called. */
export function useProfileCalled(handle: string) {
  return useQuery({ queryKey: ["profile-by-handle", handle], queryFn: async () => current(await trpc.profileByHandle.query({ handle })) });
}

/** Somebody's own profile was just changed here: shown at once, and asked for again while the feed's server reads it from the chain. Without what it is now, it is only asked for: it may have been changed. */
export function useSaved() {
  const qc = useQueryClient();
  return (p: Profile, is?: Told) => {
    const keys = [
      ["profile-by-addr", p.owner],
      ["profile-by-handle", p.handle],
    ];
    if (is) {
      saved.set(p.owner, { ...is, until: Date.now() + KNOWN_IN_MS });
      for (const queryKey of keys) qc.setQueryData<Profile | null>(queryKey, (was) => (was ? { ...was, ...is } : was));
    }
    for (const ms of REFRESH_AT_MS) setTimeout(() => keys.forEach((queryKey) => qc.invalidateQueries({ queryKey })), ms);
  };
}

/** What to call somebody: their name, or their handle, or the ends of their address. */
export const nameOf = (p: Pick<Profile, "displayName" | "handle"> | null | undefined, address: string) => straight(p?.displayName ?? "").trim() || p?.handle || shortAddr(address);

/** A failed step on the feed, in words. What ReeF itself says is already plain, and is thrown as a plain Error or as `Said`. What the feed's server, the chain and the browser say isn't, and comes in kinds of its own. */
export function plainly(e: unknown, otherwise: string): string {
  if (e instanceof SponsorHttpError && e.status === 429) return "The feed can't pay the network's fee for this right now. Try again later.";
  const said = e instanceof Said || (e instanceof Error && e.constructor === Error) ? e.message : "";
  return said && said.length < 170 && !/0x|abort|fetch|http|json|rpc|undefined|object|[{}[\]]/i.test(said) ? said : otherwise;
}

/** Who somebody follows, with who was just followed here. */
const done = new Map<string, { on: boolean; until: number }>();
const pair = (from: string, to: string) => `${from}>${to}`;

export function useFollowing(address: string | undefined) {
  return useQuery({
    queryKey: ["following", address],
    enabled: Boolean(address),
    queryFn: async () => {
      const list = new Set((await trpc.following.query({ address: address! })).map((r) => r.followee));
      for (const [key, { on, until }] of done) {
        const [from, to] = key.split(">") as [string, string];
        if (until < Date.now()) done.delete(key);
        else if (from !== address) continue;
        else if (on) list.add(to);
        else list.delete(to);
      }
      return [...list];
    },
  });
}

/** Follow somebody, or stop. One passkey prompt, and nothing to pay. */
export function useFollow(target: string) {
  const account = useSocialAccount();
  const me = account?.address;
  const mine = useProfile(me);
  const following = useFollowing(me);
  const run = useGasless();
  const router = useRouter();
  const qc = useQueryClient();
  const on = following.data?.includes(target) ?? false;

  // One key for each of them, so every button for the same person knows it is on its way, and so does one drawn anew.
  const about = ["follow", me, target];
  const underWay = useIsMutating({ mutationKey: about }) > 0;
  const change = useMutation({
    mutationKey: about,
    mutationFn: async (next: boolean) => {
      if (!me) throw new Error("Open your wallet first");
      const set = await getFollowSetId(socialClient, me);
      if (!set) throw new Error("Pick a name first: only a profile can follow people.");
      await run((next ? buildFollowTx : buildUnfollowTx)(umbraConfig, set, target));
      return next;
    },
    onSuccess: (next) => {
      done.set(pair(me!, target), { on: next, until: Date.now() + KNOWN_IN_MS });
      qc.setQueryData<string[]>(["following", me], (was) => (next ? [...new Set([...(was ?? []), target])] : (was ?? []).filter((a) => a !== target)));
      refresh();
    },
    onError: (e) => {
      toast(plainly(e, "That didn't go through. Try again."));
      // It may have gone through all the same: the button then says so as soon as the server knows.
      if (e instanceof MaybeDone) refresh();
    },
  });
  const refresh = () => {
    for (const ms of REFRESH_AT_MS) setTimeout(() => ["following", "feed", "profile-by-handle", "profile-by-addr"].forEach((k) => qc.invalidateQueries({ queryKey: [k] })), ms);
  };

  return {
    on,
    /** it has been asked who is followed, so the button can say which of the two it does */
    known: !me || following.data !== undefined || following.errorUpdateCount > 0,
    self: me === target,
    busy: underWay || (following.data === undefined && following.isFetching),
    press: async () => {
      if (!me) return router.push("/feed");
      if (mine.data === null) return router.push("/onboarding");
      if (following.data) return change.mutate(!on);
      // Who is followed couldn't be read before. Asked again: they may be followed already.
      const list = (await following.refetch()).data;
      if (!list) toast("Who you follow can't be loaded right now. Try again.");
      else if (!list.includes(target)) change.mutate(true);
    },
  };
}
