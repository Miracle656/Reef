import { useEffect, useRef } from "react";
import { Animated, Easing, Image, Pressable, Text, useWindowDimensions, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Path } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FEED } from "@/lib/config";
import { useMotionAllowed, useOnScreen } from "@/lib/motion";
import { useWalletTheme } from "@/lib/wallet-theme";

/** Room to leave at the bottom of a screen's content so the bar never covers it. */
export const NAV_SPACE = 140;

type Tab = { path: string; label: string; glyph: keyof typeof Ionicons.glyphMap; on: keyof typeof Ionicons.glyphMap };
// With the feed on, it takes Activity's place in the bar; Activity stays one tap away on the wallet's home and in Profile.
const LEFT: Tab[] = [
  { path: "/", label: "Home", glyph: "home-outline", on: "home" },
  FEED ? { path: "/feed", label: "Feed", glyph: "newspaper-outline", on: "newspaper" } : { path: "/activity", label: "Activity", glyph: "receipt-outline", on: "receipt" },
];
/** Screens that belong to the feed: its tab stays lit on them. */
const FEED_PLACES = /^\/(feed|u\/|p\/|search|notifications)/;
const RIGHT: Tab[] = [
  { path: "/apps", label: "Apps", glyph: "grid-outline", on: "grid" },
  { path: "/profile", label: "Profile", glyph: "person-outline", on: "person" },
];

/** Each stone's shape, left to right: its corners and height. */
const SHAPES = [
  { height: 62, borderTopLeftRadius: 34, borderTopRightRadius: 36, borderBottomRightRadius: 20, borderBottomLeftRadius: 24 },
  { height: 56, borderTopLeftRadius: 38, borderTopRightRadius: 28, borderBottomRightRadius: 24, borderBottomLeftRadius: 18 },
  { height: 76, borderTopLeftRadius: 40, borderTopRightRadius: 36, borderBottomRightRadius: 26, borderBottomLeftRadius: 28 },
  { height: 66, borderTopLeftRadius: 28, borderTopRightRadius: 40, borderBottomRightRadius: 20, borderBottomLeftRadius: 28 },
  { height: 58, borderTopLeftRadius: 36, borderTopRightRadius: 32, borderBottomRightRadius: 22, borderBottomLeftRadius: 22 },
] as const;

/** Speckles and a crevice: what makes it stone. Places are shares of the stone's size. */
const SPECKLES = [
  ["16%", "34%", 5, "rgba(0,0,0,0.28)"],
  ["78%", "26%", 4, "rgba(255,255,255,0.24)"],
  ["70%", "72%", 7, "rgba(0,0,0,0.24)"],
  ["26%", "80%", 3, "rgba(255,255,255,0.18)"],
] as const;

function Stone({ shape, colors, label, glyph, big, lifted, onPress }: { shape: (typeof SHAPES)[number]; colors: readonly [string, string]; label: string; glyph: keyof typeof Ionicons.glyphMap; big?: boolean; lifted?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: lifted }}
      onPress={onPress}
      style={({ pressed }) => ({ flex: big ? 1.3 : 1, maxWidth: big ? 96 : 76, transform: [{ translateY: pressed ? 2 : lifted ? -8 : 0 }, { scale: pressed ? 0.95 : 1 }] })}
    >
      <LinearGradient colors={colors} start={{ x: 0.3, y: 0 }} end={{ x: 0.7, y: 1 }} style={{ ...shape, overflow: "hidden", alignItems: "center", justifyContent: "center", gap: 2 }}>
        <View style={{ position: "absolute", left: "-20%", top: "-55%", width: "90%", height: "80%", borderRadius: 999, backgroundColor: "rgba(255,255,255,0.14)" }} />
        <View style={{ position: "absolute", left: "58%", top: "-10%", width: 2, height: "130%", backgroundColor: "rgba(0,0,0,0.14)", transform: [{ rotate: "24deg" }] }} />
        {SPECKLES.map(([left, top, size, color]) => (
          <View key={`${left}${top}`} style={{ position: "absolute", left, top, width: size, height: size, borderRadius: size, backgroundColor: color }} />
        ))}
        <Ionicons name={glyph} size={big ? 22 : 20} color="#fff" />
        <Text allowFontScaling={false} style={{ fontFamily: "Expose-Bold", fontSize: big ? 14 : 11, color: "#fff" }}>
          {label}
        </Text>
      </LinearGradient>
    </Pressable>
  );
}

/** A strand of seaweed, swaying from its root. */
function Weed({ left, height, color, seconds, moving }: { left: `${number}%`; height: number; color: string; seconds: number; moving: boolean }) {
  const sway = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    if (!moving) return;
    const swing = (toValue: number) => Animated.timing(sway, { toValue, duration: seconds * 1000, easing: Easing.inOut(Easing.sin), useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([swing(1), swing(0)]));
    loop.start();
    return () => loop.stop();
  }, [sway, seconds, moving]);
  const rotate = sway.interpolate({ inputRange: [0, 1], outputRange: ["-7deg", "8deg"] });
  return (
    <Animated.View pointerEvents="none" style={{ position: "absolute", left, bottom: 0, width: 30, height, transformOrigin: "50% 100%", transform: [{ rotate }] }}>
      <Svg width="100%" height="100%" viewBox="0 0 30 110" preserveAspectRatio="none">
        <Path d="M10 110 C-4 64 22 46 6 0 C32 34 12 66 20 110Z" fill={color} />
      </Svg>
    </Animated.View>
  );
}

/**
 * The phone wallet's bottom bar: the floor of the sea. ReeF's own reef artwork
 * with a stone for each place, and a coral one in the middle for the thing
 * people come to do. The same bar as the web wallet's. It sits on the wallet's
 * main screens (home, feed, apps, profile) and under the feed's; an action
 * screen has a back button and no bar.
 */
export function WalletNav() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const t = useWalletTheme();
  const allowed = useMotionAllowed();
  const onScreen = useOnScreen();
  const moving = allowed && onScreen;
  const stone = t.dark ? (["#3a4148", "#262c33"] as const) : (["#8d8a86", "#6f6c6a"] as const);
  const floor = Math.max(insets.bottom, 10);
  // the artwork is 1080 x 126; kept at that shape and centred
  const art = { height: 112, width: (112 * 1080) / 126 };

  const tab = (it: Tab, shape: (typeof SHAPES)[number]) => {
    const active = pathname === it.path || (it.path === "/feed" && FEED_PLACES.test(pathname));
    return (
      <Stone
        key={it.path}
        shape={shape}
        label={it.label}
        glyph={active ? it.on : it.glyph}
        lifted={active}
        colors={active ? ["#25c9c4", "#0a6469"] : stone}
        // replace, not push: moving between tabs shouldn't pile screens up behind the back button
        onPress={() => (pathname === it.path ? undefined : router.replace(it.path as never))}
      />
    );
  };

  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 128 + floor }}>
      <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: art.height, overflow: "hidden" }}>
        <Image source={require("../assets/reef-bed.png")} style={{ position: "absolute", left: (width - art.width) / 2, bottom: 0, ...art, opacity: t.dark ? 0.6 : 1 }} />
        {/* the top of the artwork fades into the page */}
        <LinearGradient colors={[t.background, `${t.background}00`]} style={{ position: "absolute", left: 0, right: 0, top: 0, height: art.height * 0.55 }} />
      </View>
      <Weed left="1%" height={108} color="#1f9e86" seconds={4} moving={moving} />
      <Weed left="24%" height={84} color="#2bc3a2" seconds={5.3} moving={moving} />
      <Weed left="72%" height={78} color="#ff7a8a" seconds={4.6} moving={moving} />
      <Weed left="92%" height={114} color="#1f9e86" seconds={5.8} moving={moving} />
      <View pointerEvents="box-none" style={{ position: "absolute", left: 8, right: 8, bottom: floor, flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 4 }}>
        {LEFT.map((it, i) => tab(it, SHAPES[i]!))}
        <Stone big shape={SHAPES[2]} label="Send" glyph="paper-plane-outline" colors={["#f58a5e", "#b8481f"]} onPress={() => router.push("/send" as never)} />
        {RIGHT.map((it, i) => tab(it, SHAPES[i + 3]!))}
      </View>
    </View>
  );
}
