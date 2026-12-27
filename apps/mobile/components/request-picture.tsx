import { type Ref } from "react";
import { View } from "react-native";
import * as Sharing from "expo-sharing";
import { captureRef } from "react-native-view-shot";
import { TONE } from "@umbra/ui/tones";
import { Code } from "./code";
import { Big, OnTone, ReefMark, Rings, T } from "./kit";

const WIDE = 360;
const TALL = 528;
const EDGE = 26;

/**
 * A request as a picture, for a chat, a status or a printer: how much, and the
 * code to pay it. It lies under the screen, laid out in ordinary views, until
 * it is photographed. What the request is for isn't on it: under ReeF's name
 * that line would read as ReeF's own words.
 */
export function RequestPicture({ ref, url, amount }: { ref: Ref<View>; url: string; amount: { text: string; small: string } }) {
  return (
    // collapsable off: Android drops a plain view otherwise, and then there is nothing to photograph
    <View ref={ref} collapsable={false} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: "absolute", top: 0, left: 0, width: WIDE, height: TALL, padding: EDGE, justifyContent: "space-between", overflow: "hidden", backgroundColor: TONE.receive }}>
      <OnTone tone="receive">
        <Rings />
        <View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <T w="black" size={24} track={-0.035} allowFontScaling={false}>
              Scan to pay
            </T>
            <ReefMark size={30} />
          </View>
          <Big {...amount} max={116} room={WIDE - EDGE * 2} style={{ marginTop: 2 }} />
        </View>
        <Code value={url} label="" size={WIDE - EDGE * 2} />
      </OnTone>
    </View>
  );
}

/** Hand the picture over with the phone's own share sheet. Says what went wrong, when it did. */
export async function sharePicture(view: View | null): Promise<string | null> {
  try {
    if (!view || !(await Sharing.isAvailableAsync())) return "This phone can't share pictures. Share the link instead.";
    await Sharing.shareAsync(await captureRef(view, { format: "png", result: "tmpfile" }), { mimeType: "image/png", UTI: "public.png" });
    return null;
  } catch {
    return "The picture couldn't be shared. Try again, or share the link instead.";
  }
}
