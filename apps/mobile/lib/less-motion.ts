import { useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";

/** Whether this phone is set to show less motion. It is asked for as the app starts, because the opening already needs the answer. */
let less = false;
const heard = new Set<() => void>();

const set = (on: boolean) => {
  if (on === less) return;
  less = on;
  heard.forEach((f) => f());
};
void AccessibilityInfo.isReduceMotionEnabled().then(set, () => undefined);
AccessibilityInfo.addEventListener("reduceMotionChanged", set);

const listen = (f: () => void) => {
  heard.add(f);
  return () => void heard.delete(f);
};

export const useLessMotion = () => useSyncExternalStore(listen, () => less);
