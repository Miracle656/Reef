import { useSafeAreaFrame, useSafeAreaInsets } from "react-native-safe-area-context";
import { useShort, useTiny } from "./kit";

const within = (least: number, value: number, most: number) => Math.round(Math.max(least, Math.min(most, value)));

/**
 * Two large figures over the number pad: what is typed, and what comes of it.
 * Both have to be in sight while somebody types, so they share the height this
 * phone has left after the pad, the button and `taken`, which is everything
 * else that stands there. `under` is what goes below them, the most first: it
 * gets its place as long as the figures stay large, and is scrolled to if not.
 */
export function useFigures(taken: number, under: readonly number[]): readonly [typed: number, comes: number] {
  const { height } = useSafeAreaFrame();
  const insets = useSafeAreaInsets();
  const short = useShort();
  const pad = 4 * (useTiny() ? 42 : short ? 46 : 56) + 6;
  // A `Job` takes 70 down to its first line, and 86 round the pad and the button.
  const left = height - insets.top - 70 - pad - 86 - Math.max(insets.bottom, 10) - taken;
  const room = left - (under.find((h) => left - h >= 134) ?? 0);
  const typed = within(56, room * 0.57, 132);
  return [typed, within(40, room - typed, 100)];
}
