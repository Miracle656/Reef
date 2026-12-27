import { Platform } from "react-native";
import * as Haptics from "expo-haptics";

/**
 * What a tap feels like. Android has its own small set, which follows the
 * phone's "touch feedback" setting; iOS has another. Never waited for, and a
 * phone without a motor simply says nothing.
 */

const android = Platform.OS === "android";
const quietly = (feel: () => Promise<void>) => {
  try {
    void feel().catch(() => undefined);
  } catch {
    /* the module isn't in this build */
  }
};
const A = Haptics.AndroidHaptics;

export const touch = {
  /** nothing at all */
  none: () => undefined,
  /** a key on the number pad */
  key: () => quietly(() => (android ? Haptics.performAndroidHapticsAsync(A.Keyboard_Tap) : Haptics.selectionAsync())),
  /** a button */
  press: () => quietly(() => (android ? Haptics.performAndroidHapticsAsync(A.Context_Click) : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light))),
  /** one of a few choices, a switch, a tab */
  choose: () => quietly(() => (android ? Haptics.performAndroidHapticsAsync(A.Segment_Tick) : Haptics.selectionAsync())),
  /** money went, a link was made */
  done: () => quietly(() => (android ? Haptics.performAndroidHapticsAsync(A.Confirm) : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success))),
  /** it didn't work */
  wrong: () => quietly(() => (android ? Haptics.performAndroidHapticsAsync(A.Reject) : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error))),
};

export type Feel = keyof typeof touch;
