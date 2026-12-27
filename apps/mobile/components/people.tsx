import { useRef, type ReactNode } from "react";
import { ActivityIndicator, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type Profile } from "@umbra/core";
import { toneOf } from "@umbra/ui/tones";
import { useAuth } from "@/lib/auth";
import { nameOf, useFollow, useFollowing } from "@/lib/people";
import { trpc } from "@/lib/trpc";
import { Face } from "./face";
import { Bone, OnTone, T, Tap, useGround } from "./kit";

/** Follow somebody, or stop. Not drawn on yourself, and not before it is known which of the two it does. */
export function FollowButton({ target, name, large = false, wide = false }: { target: string; name: string; large?: boolean; /** as wide as there is room */ wide?: boolean }) {
  const g = useGround();
  const follow = useFollow(target);
  const height = large ? 54 : 44;
  if (follow.self) return null;
  if (!follow.known) return <Bone width={wide ? "100%" : 104} height={height} radius={height / 2} />;
  return (
    <Tap
      feel="choose"
      scale={0.95}
      disabled={follow.busy}
      accessibilityLabel={follow.on ? `Following ${name}. Press to stop.` : `Follow ${name}`}
      accessibilityState={{ selected: follow.on }}
      onPress={follow.press}
      style={{ height, minWidth: 96, borderRadius: height / 2, paddingHorizontal: large ? 24 : 17, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", alignSelf: wide ? "stretch" : "auto", backgroundColor: follow.on ? "transparent" : g.ink, borderWidth: 2, borderColor: g.ink }}
    >
      {follow.busy ? <ActivityIndicator size="small" color={follow.on ? g.ink : g.onInk} /> : null}
      <T w="bold" size={large ? 17 : 15} color={follow.on ? g.ink : g.onInk} numberOfLines={1} maxFontSizeMultiplier={1.1}>
        {follow.on ? "Following" : "Follow"}
      </T>
    </Tap>
  );
}

/** One person in a list, on their own colour. All of it opens their page, apart from the button. */
export function PersonRow({ person, line, action }: { person: Profile; line?: string; action?: ReactNode }) {
  const router = useRouter();
  const qc = useQueryClient();
  const name = nameOf(person, person.owner);
  const open = () => {
    // Their page opens with what is known here, in their colour at once, and asks again by itself.
    qc.setQueryData<Profile | null>(["profile-by-handle", person.handle], (was) => was ?? person);
    router.push(`/u/${person.handle}` as never);
  };
  return (
    <OnTone tone={toneOf(person.owner)}>
      <Tap scale={0.985} accessibilityLabel={`${name}, @${person.handle}${line ?? ""}`} onPress={open} style={{ flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 26, paddingVertical: 12, paddingLeft: 12, paddingRight: 14, backgroundColor: toneOf(person.owner) }}>
        <Face address={person.owner} blob={person.avatarBlobId} size={56} />
        <View style={{ flex: 1 }}>
          <T w="black" size={20} track={-0.025} numberOfLines={1}>
            {name}
          </T>
          <T w="medium" size={15} numberOfLines={1}>
            @{person.handle}
            {line}
          </T>
        </View>
        {action ?? <FollowButton target={person.owner} name={name} />}
      </Tap>
    </OnTone>
  );
}

/** The newest people here who weren't followed yet when the list was drawn. Somebody followed from it stays on it, and their button says so: the next person would move up under the finger otherwise. */
export function useNewPeople(count: number): Profile[] {
  const { address: me } = useAuth();
  const people = useQuery({ queryKey: ["suggested-profiles", me], queryFn: () => trpc.suggestedProfiles.query({ viewer: me ?? undefined, limit: 20 }) });
  const following = useFollowing(me);
  const before = useRef<{ me: string | null; followed: Set<string> } | null>(null);
  if (before.current?.me !== me) before.current = null;
  if (following.data) before.current ??= { me, followed: new Set(following.data) };
  // Who is followed comes a moment later: until then, nobody, rather than people who vanish again.
  if (!people.data || (me && !before.current && !following.errorUpdateCount)) return [];
  return people.data.filter((p) => p.owner !== me && !before.current?.followed.has(p.owner)).slice(0, count);
}
