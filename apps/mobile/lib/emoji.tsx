import { useState, useSyncExternalStore, type ReactNode } from "react";
import { AccessibilityInfo, Text, View } from "react-native";
import { Image } from "expo-image";

/**
 * Emoji that move: each is Google's Noto Animated Emoji, as on the web. Under
 * it stands the phone's own, so there is never a hole: that one shows until the
 * other has come, when it can't, and for somebody who asked their phone for
 * less movement. Only large ones move. In a line of reading an emoji is the
 * phone's own, which costs nothing to draw while a list is scrolled.
 */
const NOTO = "https://fonts.gstatic.com/s/e/notoemoji/latest";

/** An emoji with what belongs to it: a skin tone, a second sign joined on. Signs like © and ™ are letters here. */
const EMOJI = /(?=[\u2190-\u{1faff}])\p{Extended_Pictographic}(?:\u200d\p{Extended_Pictographic}|[\ufe0f\u{1f3fb}-\u{1f3ff}])*/gu;

/** More than these in one post, and they stand still: each is a small film. */
const MOST_MOVING = 8;

/** What Noto calls it: its characters in hex, without the one that only says "as a picture". */
const called = (emoji: string) =>
  [...emoji]
    .map((c) => c.codePointAt(0)!.toString(16))
    .filter((c) => c !== "fe0f")
    .join("_");

let less = false;
const watching = new Set<() => void>();
const hear = (on: boolean) => {
  less = on;
  watching.forEach((told) => told());
};
void AccessibilityInfo.isReduceMotionEnabled()
  .then(hear)
  .catch(() => undefined);
AccessibilityInfo.addEventListener("reduceMotionChanged", hear);
const subscribe = (told: () => void) => {
  watching.add(told);
  return () => void watching.delete(told);
};

/** One emoji beside letters of `size`. */
function Moving({ char, size }: { char: string; size: number }) {
  const still = useSyncExternalStore(subscribe, () => less);
  const [state, setState] = useState<"coming" | "here" | "failed">("coming");
  const side = Math.round(size * 1.1);
  return (
    <View style={{ width: side, height: side, alignItems: "center", justifyContent: "center", transform: [{ translateY: size * 0.18 }] }}>
      {state === "here" && !still ? null : (
        <Text allowFontScaling={false} style={{ fontSize: side * 0.8, lineHeight: side }}>
          {char}
        </Text>
      )}
      {state === "failed" || still ? null : <Image source={{ uri: `${NOTO}/${called(char)}/512.webp` }} onLoad={() => setState("here")} onError={() => setState("failed")} style={{ position: "absolute", width: side, height: side }} contentFit="contain" />}
    </View>
  );
}

export const hasEmoji = (text: string) => text.search(EMOJI) >= 0;

/** Words with their emoji made to move, for inside a `T` of `size`. */
export function lively(text: string, size: number): ReactNode {
  const found = [...text.matchAll(EMOJI)];
  if (found.length === 0 || found.length > MOST_MOVING) return text;
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of found) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(<Moving key={m.index} char={m[0]} size={size} />);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
