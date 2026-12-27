import { useEffect, useState } from "react";
import { Platform, Share, View, useWindowDimensions } from "react-native";
import * as Clipboard from "expo-clipboard";
import QRCode from "react-native-qrcode-svg";
import type { Tone } from "@umbra/ui/tones";
import { touch } from "@/lib/touch";
import { Main, Quiet, Sheet, T } from "./kit";

/**
 * Hand a link over: the phone's own share sheet, a copy, or a code to scan.
 * Never through a web page of somebody else's: a money link is the money.
 */
export function ShareButtons({ url, tone, send = "Send it", wait = false, code = "Let them scan it" }: { url: string; tone: Tone; /** what the first button says */ send?: string; /** the link's preview picture is still being drawn */ wait?: boolean; /** what the code is called */ code?: string }) {
  const { width } = useWindowDimensions();
  const [copied, setCopied] = useState(false);
  const [showing, setShowing] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2200);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <>
      <Main
        icon="share"
        label={wait ? "Almost…" : send}
        busy={wait}
        // The link alone: a message around it can stop some apps from drawing the picture.
        onPress={() => void Share.share(Platform.OS === "ios" ? { url } : { message: url }).catch(() => undefined)}
      />
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Quiet
          style={{ flex: 1 }}
          icon={copied ? "check" : "copy"}
          label={copied ? "Copied" : "Copy link"}
          disabled={wait}
          onPress={() =>
            void Clipboard.setStringAsync(url).then(() => {
              touch.done();
              setCopied(true);
            })
          }
        />
        <Quiet style={{ flex: 1 }} icon="qr" label="Show code" disabled={wait} onPress={() => setShowing(true)} />
      </View>
      <Sheet
        open={showing}
        onClose={() => setShowing(false)}
        tone={tone}
        title={code}
        top={
          <View style={{ alignSelf: "center", marginTop: 6, marginBottom: 12, padding: 22, borderRadius: 30, backgroundColor: "#ffffff" }}>
            <QRCode value={url} size={Math.min(width - 110, 300)} backgroundColor="#ffffff" color="#0b0b0f" ecl="L" />
          </View>
        }
        foot={<Main label="Done" onPress={() => setShowing(false)} />}
      >
        <T w="mono" size={13} color="soft" selectable>
          {url}
        </T>
      </Sheet>
    </>
  );
}
