import { useCallback, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { useFocusEffect, useNavigation } from "expo-router";

/**
 * The colour of the phone's own clock and signs. Only the screen in front sets
 * it: the ones underneath are still there, and whichever was drawn last would win.
 */
export function Clock({ style = "dark" }: { style?: "dark" | "light" }) {
  const navigation = useNavigation();
  const [front, setFront] = useState(() => navigation.isFocused());
  useFocusEffect(
    useCallback(() => {
      setFront(true);
      return () => setFront(false);
    }, []),
  );
  return front ? <StatusBar style={style} animated /> : null;
}
