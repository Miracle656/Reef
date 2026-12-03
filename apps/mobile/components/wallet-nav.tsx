import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FEED } from "@/lib/config";
import { useWalletTheme } from "@/lib/wallet-theme";

/** Room to leave at the bottom of a screen's content so the bar never covers it. */
export const NAV_SPACE = 96;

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

/**
 * The phone wallet's bottom bar: its four places, with the thing people come
 * to do in the middle. The same bar as the web wallet's. It sits on the
 * wallet's main screens (home, feed, apps, profile) and under the feed's; an action screen has a back
 * button and no bar.
 */
export function WalletNav() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const t = useWalletTheme();
  const bar = t.dark ? "#1c1c20" : "#15151a";

  const tab = (it: Tab) => {
    const active = pathname === it.path || (it.path === "/feed" && FEED_PLACES.test(pathname));
    return (
      <Pressable
        key={it.path}
        accessibilityRole="button"
        accessibilityLabel={it.label}
        accessibilityState={{ selected: active }}
        // replace, not push: moving between tabs shouldn't pile screens up behind the back button
        onPress={() => (pathname === it.path ? undefined : router.replace(it.path as never))}
        style={{ width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", backgroundColor: active ? (t.dark ? "#000" : "#f6f5f1") : "transparent" }}
      >
        <Ionicons name={active ? it.on : it.glyph} size={21} color={active ? (t.dark ? "#f3f3f5" : "#15151a") : "rgba(255,255,255,0.72)"} />
      </Pressable>
    );
  };

  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: Math.max(insets.bottom, 10) + 6, alignItems: "center" }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          padding: 8,
          borderRadius: 999,
          backgroundColor: bar,
          borderWidth: t.dark ? 1 : 0,
          borderColor: "rgba(255,255,255,0.10)",
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 14 },
          shadowOpacity: 0.35,
          shadowRadius: 22,
          elevation: 12,
        }}
      >
        {LEFT.map(tab)}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send"
          onPress={() => router.push("/send" as never)}
          style={{ height: 46, paddingHorizontal: 22, borderRadius: 23, backgroundColor: t.accent, flexDirection: "row", alignItems: "center", gap: 8 }}
        >
          <Ionicons name="paper-plane-outline" size={17} color="#fff" />
          <Text style={{ fontFamily: "Expose-Black", fontSize: 15, color: "#fff" }}>Send</Text>
        </Pressable>
        {RIGHT.map(tab)}
      </View>
    </View>
  );
}
