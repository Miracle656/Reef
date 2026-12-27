import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Platform, Share, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useRouter } from "expo-router";
import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Post, ReactionMessage, SignedReaction } from "@umbra/core";
import { GLYPH } from "@umbra/ui/glyphs";
import { useAuth } from "@/lib/auth";
import { WALLET_API_URL } from "@/lib/config";
import { useSignReaction } from "@/lib/gasless";
import { plainly } from "@/lib/people";
import { forgetReactionSession } from "@/lib/reaction-session";
import { trpc } from "@/lib/trpc";
import { StepIn, T, Tap, useBack, useGround, useRoom, type GlyphName } from "./kit";
import { toast } from "./toaster";

type Kind = ReactionMessage["kind"];
type Actions = Awaited<ReturnType<typeof trpc.postActions.query>>;
/** One press: what it turns on or off, and what the passkey's helper key is signing for it. */
type Press = { kind: Kind; on: boolean; signed: Promise<SignedReaction> };

/** How each of the three is kept: whether it is on, and how many people have. */
const HELD = { like: ["liked", "likes"], repost: ["reposted", "reposts"], bookmark: ["bookmarked", "bookmarks"] } as const satisfies Record<Kind, readonly [keyof Actions, keyof Actions]>;
const turned = (was: Actions, { kind, on }: Pick<Press, "kind" | "on">): Actions => {
  const [is, many] = HELD[kind];
  return was[is] === on ? was : { ...was, [is]: on, [many]: Math.max(0, was[many] + (on ? 1 : -1)) };
};

/** "1.2K". By hand: not every phone's JavaScript can shorten a number. */
function short(n: number): string {
  if (n < 1000) return String(n);
  const [by, unit] = n < 999_500 ? [1000, "K"] : [1_000_000, "M"];
  const m = n / by;
  return `${m < 9.95 ? m.toFixed(1).replace(/\.0$/, "") : Math.round(m)}${unit}`;
}
/** What a button is for, with how many have done it once that is known. */
const says = (what: string, n: number | undefined, one: string, more: string) => (n === undefined ? what : `${what}: ${n === 0 ? `no ${more} yet` : n === 1 ? `1 ${one}` : `${n.toLocaleString("en")} ${more}`}`);

/** The counts are asked for again when a post comes back on the screen, but not on every flick up and down. */
const FRESH_MS = 15_000;

/** It is said once, the first time somebody keeps a post: most apps keep this list to yourself. */
let saidWhoSees = false;

/** What can be done with a post: answer it, pass it on, like it, keep it, send it to somebody. */
export function ActionBar({ post, name, here = false }: { post: Post; name: string; /** this is the post's own page */ here?: boolean }) {
  const { address } = useAuth();
  const me = address ?? undefined;
  const router = useRouter();
  const sign = useSignReaction();
  const qc = useQueryClient();
  const [passing, setPassing] = useState(false);
  /** what was pressed before it was known how the post stands */
  const [early, setEarly] = useState<Partial<Record<Kind, boolean>>>({});

  const key = ["post-actions", post.id, me];
  const state = useQuery({ queryKey: key, queryFn: () => trpc.postActions.query({ postId: post.id, viewer: me }), staleTime: FRESH_MS });

  // Every press counts at once, on every card of the same post: what is still on its way is laid over
  // what the server last said, so one that fails leaves nothing behind to be put right.
  const about = ["press", post.id, me];
  const pressed = useMutationState({ filters: { mutationKey: about, status: "pending" }, select: (m) => m.state.variables as Press });
  const d = state.data && pressed.reduce(turned, state.data);
  const isOn = (kind: Kind) => (d ? d[HELD[kind][0]] : (early[kind] ?? false));

  const press = useMutation({
    mutationKey: about,
    // Sent one after another: the server keeps whichever arrives last.
    scope: { id: about.join(" ") },
    mutationFn: async ({ signed }: Press) => {
      const { ok } = await trpc.addReaction.mutate(await signed);
      if (ok) return;
      await forgetReactionSession(me);
      throw new Error("The feed didn't take that. Try again.");
    },
    onSuccess: async (_, was) => {
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData<Actions>(key, (known) => known && turned(known, was));
      void qc.invalidateQueries({ queryKey: ["reacted"] });
      if (was.kind !== "bookmark" || !was.on || saidWhoSees) return;
      saidWhoSees = true;
      // Somebody without a handle has no page yet.
      toast(qc.getQueryData(["profile-by-addr", me]) === null ? "Kept. Once you pick a name it is on your page, where everybody can see it ✓" : "Kept on your page, where everybody can see it ✓");
    },
    onError: (e, was) => {
      setEarly((all) => ({ ...all, [was.kind]: !was.on }));
      toast(plainly(e, "That didn't go through. Try again."));
    },
    // Counted afresh after the last one, and not waited for.
    onSettled: () => {
      if (qc.isMutating({ mutationKey: about }) === 1) void qc.invalidateQueries({ queryKey: ["post-actions", post.id] });
    },
  });

  /** Turn one the other way than its button shows. Until it is known how the post stands they all show off, so a press then means on: what somebody liked before stays liked. */
  const act = (kind: Kind) => {
    if (!me) return toast("Open your wallet first: it is your account here too.");
    const on = !isOn(kind);
    if (!d) setEarly((all) => ({ ...all, [kind]: on }));
    // The first one on this phone asks for the passkey once; after that they are silent.
    const signed = sign({ kind, postId: post.id, reactor: me, timestamp: Date.now(), value: on ? 1 : 0 });
    signed.catch(() => undefined); // heard where it is sent
    press.mutate({ kind, on, signed });
  };

  const share = () => {
    const url = `${WALLET_API_URL}/p/${post.id}`;
    // An iPhone draws a card for an address by itself; Android passes on words.
    void Share.share(Platform.OS === "ios" ? { url } : { message: url }, { dialogTitle: `A post by ${name} on ReeF`, subject: `A post by ${name} on ReeF` }).catch(() => toast("This phone can't share the post right now."));
  };

  // A phone 360 wide still has them all on one line, with counts on most of them.
  const tight = useRoom(32) < 325;
  const row = { flexDirection: "row", alignItems: "center", gap: tight ? 4 : 6, marginTop: 16 } as const;
  if (passing)
    return (
      <StepIn id="pass" always style={row}>
        <Turned back={() => setPassing(false)} />
        <Pass
          name="repost"
          label={isOn("repost") ? "Undo repost" : "Repost"}
          onPress={() => {
            setPassing(false);
            act("repost");
          }}
        />
        <Pass
          name="pen"
          label="Quote"
          onPress={() => {
            setPassing(false);
            router.push(`/compose?quote=${post.id}` as never);
          }}
        />
        <Act name="close" label="Never mind" onPress={() => setPassing(false)} />
      </StepIn>
    );
  return (
    <View style={{ ...row, flexWrap: "wrap" }}>
      {here ? null : <Act tight={tight} name="reply" label={says("Replies", d?.replyCount, "reply", "replies")} count={d?.replyCount} onPress={() => router.push(`/p/${post.id}` as never)} />}
      <Act tight={tight} name="repost" on={isOn("repost")} count={d?.reposts} label={says(isOn("repost") ? "You reposted this. Repost or quote" : "Repost or quote", d?.reposts, "repost", "reposts")} onPress={() => (me ? setPassing(true) : act("repost"))} />
      <Act tight={tight} name="drop" filled on={isOn("like")} count={d?.likes} label={says("Like", d?.likes, "like", "likes")} onPress={() => act("like")} />
      <Act tight={tight} name="save" filled on={isOn("bookmark")} count={d?.bookmarks} label={says("Bookmark", d?.bookmarks, "bookmark", "bookmarks")} onPress={() => act("bookmark")} />
      <View style={{ flexGrow: 1, alignItems: "flex-end" }}>
        <Act name="share" label="Share" onPress={share} />
      </View>
    </View>
  );
}

/** While the row is turned over, the phone's back button turns it back. */
function Turned({ back }: { back: () => void }): ReactNode {
  useBack(back);
  return null;
}

/** One thing to do with a post: its sign, and how many have done it once anybody has. */
function Act({ name, label, on = false, count = 0, filled = false, tight = false, onPress }: { name: GlyphName; label: string; on?: boolean; count?: number; /** its sign fills up when it is on */ filled?: boolean; tight?: boolean; onPress: () => void }) {
  const g = useGround();
  const ink = on ? g.onInk : g.ink;
  return (
    <Tap feel={filled ? "choose" : "press"} scale={0.9} accessibilityLabel={label} accessibilityState={filled || on ? { selected: on } : undefined} onPress={onPress} style={{ height: 44, minWidth: 44, borderRadius: 22, paddingHorizontal: tight ? 9 : 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: tight ? 5 : 6, backgroundColor: on ? g.ink : `${g.ink}1a` }}>
      <Sign name={name} full={filled && on} color={ink} />
      {count > 0 ? (
        <T w="bold" size={15} color={ink} numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ fontVariant: ["tabular-nums"] }}>
          {short(count)}
        </T>
      ) : null}
    </Tap>
  );
}

/** One of the two ways to pass a post on. */
function Pass({ name, label, onPress }: { name: GlyphName; label: string; onPress: () => void }) {
  const g = useGround();
  return (
    <Tap scale={0.95} accessibilityLabel={label} onPress={onPress} style={{ flex: 1, height: 44, borderRadius: 22, paddingHorizontal: 8, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, backgroundColor: g.ink }}>
      <Sign name={name} color={g.onInk} />
      <T w="bold" size={15} color="onInk" numberOfLines={1} maxFontSizeMultiplier={1.1}>
        {label}
      </T>
    </Tap>
  );
}

/** A sign that fills up when it is on, and pops as it does. */
function Sign({ name, full = false, color }: { name: GlyphName; full?: boolean; color: string }) {
  const pop = useRef(new Animated.Value(1)).current;
  const was = useRef(full);
  useEffect(() => {
    if (was.current === full) return;
    was.current = full;
    if (!full) return;
    pop.setValue(0.4);
    Animated.spring(pop, { toValue: 1, speed: 20, bounciness: 16, useNativeDriver: true }).start();
  }, [full, pop]);
  return (
    <Animated.View style={{ transform: [{ scale: pop }] }}>
      <Svg width={20} height={20} viewBox="0 0 24 24">
        <Path d={GLYPH[name]} fill={full ? color : "none"} stroke={color} strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </Animated.View>
  );
}
