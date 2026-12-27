import { useEffect, useRef, useState } from "react";
import { Animated, Easing, View, useWindowDimensions } from "react-native";
import { AppIcon } from "./app-icon";
import { Host, type Part, type Site } from "./app-ask";
import { Big, Glyph, Main, OnPaint, OnTone, Quiet, Rings, Round, SIDE, Sentence, T, Tap, WIDEST, paintOf, useGround, type GlyphName } from "./kit";

/** ReeF's own black, the same in light and in dark: what is ReeF's and what is the site's can't be mixed up. */
export const BLACK = "#15151a";
const PAPER = "#f6f5f1";
const EASE = Easing.bezier(0.22, 1, 0.36, 1);
const COLUMN = { width: "100%", maxWidth: WIDEST, alignSelf: "center" } as const;

/** ReeF's edge along the top of somebody else's site: what it is, whether it knows this wallet, and the way out. */
export function AppBar({ site, connected, note, progress, tint, onClose, onMore }: { site: Site; /** it has been told whose wallet this is */ connected: boolean; /** how a wallet gets connected, while that has to be said */ note?: string; /** how much of the page is there, 0 to 1; null once it is */ progress: number | null; tint: string; onClose: () => void; onMore: () => void }) {
  return (
    <OnPaint paint={BLACK} ink={PAPER}>
      <View style={{ backgroundColor: BLACK }}>
        <View style={{ ...COLUMN, paddingHorizontal: 10, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Round icon="close" label="Close" onPress={onClose} />
          <View accessible accessibilityLabel={[site.app?.name, site.host || "Not a secure page", connected ? "Connected to your wallet" : "Not connected to your wallet"].filter(Boolean).join(". ")} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 11 }}>
            <AppIcon app={site.app ?? { name: site.host || "?", iconUrl: null }} size={42} />
            <View style={{ flex: 1 }}>
              {/* Too long to fit, an address loses its start and never its end: the end is what says whose it is. */}
              <T w="black" size={17.5} lh={1.2} track={-0.02} numberOfLines={1} ellipsizeMode={site.app ? "tail" : "head"} maxFontSizeMultiplier={1.1}>
                {site.app?.name ?? (site.host || "Not a secure page")}
              </T>
              <View style={{ flexDirection: "row", gap: 6 }}>
                {connected || !site.app ? (
                  <T w="bold" size={14} lh={1.25} maxFontSizeMultiplier={1.1}>
                    {connected ? "Connected" : "Not connected"}
                  </T>
                ) : null}
                {site.app ? (
                  <T size={14} lh={1.25} numberOfLines={1} ellipsizeMode="head" maxFontSizeMultiplier={1.1} style={{ flexShrink: 1, opacity: 0.78 }}>
                    {site.host}
                  </T>
                ) : null}
              </View>
            </View>
          </View>
          <Round icon="more" label="More" onPress={onMore} />
        </View>
        {note ? (
          <T size={14.5} lh={1.3} style={{ ...COLUMN, paddingHorizontal: SIDE, paddingTop: 2, paddingBottom: 12 }}>
            {note}
          </T>
        ) : null}
        <Loaded progress={progress} tint={tint} />
      </View>
    </OnPaint>
  );
}

/** A line along the foot of the bar, as far as the page has come. */
function Loaded({ progress, tint }: { progress: number | null; tint: string }) {
  const { width } = useWindowDimensions();
  const at = useRef(new Animated.Value(0)).current;
  const seen = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (progress === null) {
      const end = Animated.sequence([Animated.timing(at, { toValue: 1, duration: 180, useNativeDriver: true }), Animated.timing(seen, { toValue: 0, duration: 260, useNativeDriver: true }), Animated.timing(at, { toValue: 0, duration: 0, useNativeDriver: true })]);
      end.start();
      return () => end.stop();
    }
    seen.setValue(1);
    Animated.timing(at, { toValue: Math.max(0.08, progress), duration: 300, easing: EASE, useNativeDriver: true }).start();
  }, [at, progress, seen]);
  return (
    <View style={{ height: 3, overflow: "hidden" }}>
      <Animated.View style={{ width, height: 3, backgroundColor: tint, opacity: seen, transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] }) }] }} />
    </View>
  );
}

/** Over the page until there is something of it to see: what is being opened, on its colour. */
export function Opening({ site, tint, on }: { site: Site; tint: string; on: boolean }) {
  const [there, setThere] = useState(on);
  const at = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (on) return;
    Animated.timing(at, { toValue: 0, duration: 300, useNativeDriver: true }).start(({ finished }) => finished && setThere(false));
  }, [at, on]);
  if (!there) return null;
  return (
    <OnTone tone={tint}>
      <Animated.View pointerEvents={on ? "auto" : "none"} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, overflow: "hidden", backgroundColor: tint, opacity: at, justifyContent: "center" }}>
        <View style={{ ...COLUMN, paddingHorizontal: SIDE, paddingBottom: 60, alignItems: "center" }}>
          <View style={{ width: 148, height: 148 }}>
            <Rings x={50} y={50} />
            <AppIcon app={site.app ?? { name: site.host, iconUrl: null }} size={148} lifted />
          </View>
          <T w="bold" size={17} style={{ marginTop: 26 }}>
            Opening
          </T>
          <Big text={site.app?.name ?? site.host} max={110} />
        </View>
      </Animated.View>
    </OnTone>
  );
}

/** What went wrong with a page. */
export type Trouble = "unreachable" | "certificate" | "stopped";
const WRONG: Record<Trouble, { title: (host: string) => string; body: string }> = {
  unreachable: { title: (host) => `${host} can't be opened right now.`, body: "Check your connection, or the address, then try again." },
  certificate: { title: (host) => `${host} isn't safe to open.`, body: "Its security certificate isn't valid: somebody else could be answering in its place." },
  stopped: { title: (host) => `${host} stopped.`, body: "A page sometimes takes more than a phone can give it. Open it again to go on." },
};

/** Over a page that can't be shown. */
export function PageTrouble({ what, host, busy, onRetry, onLeave, onOut }: { what: Trouble; host: string; busy: boolean; onRetry: () => void; onLeave: () => void; onOut?: () => void }) {
  // Nobody is helped on to a page that isn't safe, here or in another browser.
  const unsafe = what === "certificate";
  return (
    <OnTone tone="plain">
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, overflow: "hidden", backgroundColor: paintOf("plain"), justifyContent: "flex-end" }}>
        <Rings />
        <View style={{ ...COLUMN, paddingHorizontal: SIDE, paddingBottom: 14 }}>
          <Sentence>{WRONG[what].title(host || "This page")}</Sentence>
          <T size={17} lh={1.35} style={{ marginTop: 14 }}>
            {WRONG[what].body}
          </T>
          <View style={{ marginTop: 26, gap: 10 }}>
            {unsafe ? <Main label="Leave" onPress={onLeave} /> : <Main label="Try again" busy={busy} onPress={onRetry} />}
            {unsafe ? <Quiet label="Try again" disabled={busy} onPress={onRetry} /> : onOut ? <Quiet icon="out" label="Open in my browser" onPress={onOut} /> : null}
          </View>
        </View>
      </View>
    </OnTone>
  );
}

function Do({ icon, children, onPress, last = false }: { icon: GlyphName; children: string; onPress: () => void; last?: boolean }) {
  const g = useGround();
  return (
    <Tap scale={0.98} onPress={onPress} style={{ minHeight: 58, flexDirection: "row", alignItems: "center", gap: 16, borderBottomWidth: last ? 0 : 1, borderBottomColor: g.border }}>
      <Glyph name={icon} size={22} width={2.2} />
      <T w="bold" size={17.5}>
        {children}
      </T>
    </Tap>
  );
}

/** Behind the three dots: whose site this is, whether it knows this wallet and how it gets to, and what else can be done with it. */
export function morePart({ site, tint, wallet, connected, onBack, onReload, onReviews, onOut, onDisconnect }: { site: Site; tint: string; /** there is a wallet that could be connected */ wallet: boolean; connected: boolean; /** a page back, when there is one */ onBack?: () => void; onReload: () => void; onReviews?: () => void; onOut?: () => void; onDisconnect: () => void }): Part {
  return {
    tone: tint,
    title: site.app?.name ?? "This site",
    top: (
      <View style={{ marginTop: 6 }}>
        <Host>{site.host || "Not a secure page"}</Host>
        <T w="bold" size={17} style={{ marginTop: 12 }}>
          {connected ? "Your wallet is connected to it." : wallet ? "Your wallet isn't connected to it." : "Open your wallet to connect it to sites."}
        </T>
      </View>
    ),
    children: (
      <>
        {wallet ? (
          <T size={16} color="soft" lh={1.35} style={{ marginBottom: 8 }}>
            {connected ? "It can see your address, and with it your balances and history. It can't move anything: every transaction needs your approval." : "To use your wallet here, tap the site's own Connect button and choose ReeF."}
          </T>
        ) : null}
        {onBack ? (
          <Do icon="back" onPress={onBack}>
            Go back a page
          </Do>
        ) : null}
        <Do icon="again" onPress={onReload}>
          Reload
        </Do>
        {onReviews ? (
          <Do icon="note" onPress={onReviews}>
            About this app, and its reviews
          </Do>
        ) : null}
        {onOut ? (
          <Do icon="out" onPress={onOut} last>
            Open in my browser
          </Do>
        ) : null}
      </>
    ),
    foot: connected ? <Quiet danger label="Disconnect my wallet" onPress={onDisconnect} /> : undefined,
  };
}
