import { useEffect, useRef } from "react";
import { Animated, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Spinner } from "./ui";
import { cardStyle, type WalletTheme } from "@/lib/wallet-theme";

/** The pieces the phone wallet's action screens (swap, cash out) are built from. */

/** Back button and the screen's name. */
export function ScreenHeader({ t, title }: { t: WalletTheme; title: string }) {
  const router = useRouter();
  return (
    <View style={{ height: 44, alignItems: "center", justifyContent: "center" }}>
      <Pressable onPress={() => router.back()} hitSlop={10} style={{ position: "absolute", left: 0, width: 44, height: 44, borderRadius: 22, backgroundColor: t.card, borderWidth: 1, borderColor: t.cardBorder, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name="arrow-back" size={20} color={t.ink} />
      </Pressable>
      <Text style={{ fontFamily: "Expose-Bold", fontSize: 17, color: t.ink }}>{title}</Text>
    </View>
  );
}

export function Panel({ t, children, gap = 14 }: { t: WalletTheme; children: React.ReactNode; gap?: number }) {
  return <View style={{ ...cardStyle(t), padding: 20, gap }}>{children}</View>;
}

/** The one button a step is about. */
export function Primary({ t, label, onPress, busy, disabled }: { t: WalletTheme; label: string; onPress: () => void; busy?: boolean; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} style={{ height: 56, borderRadius: 28, backgroundColor: t.accent, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 10, opacity: disabled || busy ? 0.55 : 1 }}>
      {busy ? <Spinner /> : null}
      <Text style={{ fontFamily: "Expose-Black", fontSize: 16, color: "#fff" }}>{label}</Text>
    </Pressable>
  );
}

export function Secondary({ t, label, onPress, disabled }: { t: WalletTheme; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={{ height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: t.cardBorder, opacity: disabled ? 0.55 : 1 }}>
      <Text style={{ fontFamily: "Expose-Bold", fontSize: 15, color: t.ink }}>{label}</Text>
    </Pressable>
  );
}

/** One line of a review: what it is on the left, the value on the right. */
export function Line({ t, label, children }: { t: WalletTheme; label: string; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.cardBorder }}>
      <Text style={{ fontSize: 14, color: t.soft }}>{label}</Text>
      <View style={{ flex: 1, alignItems: "flex-end" }}>{typeof children === "string" ? <Text style={{ fontFamily: "Expose-Bold", fontSize: 15, color: t.ink, textAlign: "right" }}>{children}</Text> : children}</View>
    </View>
  );
}

/** The green tick a finished action opens with. */
export function DoneMark() {
  // The tick arrives: it springs up from small, once.
  const grow = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    Animated.spring(grow, { toValue: 1, friction: 5, tension: 140, useNativeDriver: true }).start();
  }, [grow]);
  return (
    <Animated.View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: "#16c784", alignItems: "center", justifyContent: "center", transform: [{ scale: grow }] }}>
      <Ionicons name="checkmark" size={28} color="#fff" />
    </Animated.View>
  );
}
