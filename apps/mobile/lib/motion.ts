import { useCallback, useEffect, useState } from "react";
import { AccessibilityInfo, AppState } from "react-native";
import { useFocusEffect } from "expo-router";

/** What the phone last said about less motion, so a screen opened later doesn't start still and then jump. */
let reduced: boolean | null = null;
void AccessibilityInfo.isReduceMotionEnabled()
  .then((value) => (reduced = value))
  .catch(() => undefined);

/** Whether things may move: not when the phone asks for less motion. */
export function useMotionAllowed() {
  const [allowed, setAllowed] = useState(reduced === false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      reduced = value;
      setAllowed(!value);
    });
    const listener = AccessibilityInfo.addEventListener("reduceMotionChanged", (value) => {
      reduced = value;
      setAllowed(!value);
    });
    return () => listener.remove();
  }, []);
  return allowed;
}

/** True while this screen is the one in front and the app is open: nothing should animate otherwise. */
export function useOnScreen() {
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState(AppState.currentState !== "background");
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => setOpen(state === "active"));
    return () => listener.remove();
  }, []);
  return focused && open;
}

/** 0 to 1 over `ms`, once, fast off the mark: for a figure counting up and water rising as a receipt opens. */
export function useArrival(run: boolean, ms = 900) {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    if (!run) return;
    const from = Date.now();
    let frame = requestAnimationFrame(function step() {
      const p = Math.min(1, (Date.now() - from) / ms);
      setProgress(p);
      if (p < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [run, ms]);
  return run ? progress : 1;
}
