import { Linking, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { wallet, type activity } from "@umbra/core";
import { walletConfig } from "@/lib/config";
import type { HistoryItem } from "@/lib/wallet-data";
import type { WalletTheme } from "@/lib/wallet-theme";
import { MONO } from "./ui";

const TITLE: Record<activity.ActivityKind, string> = { in: "Received", out: "Sent", swap: "Swapped", fee: "Network fee", cashout: "Cashed out" };
const TINT: Record<activity.ActivityKind, string> = { in: "#16c784", out: "#ff8a5b", swap: "#18c2c2", fee: "#9a9aa6", cashout: "#ffd166" };
const GLYPH: Record<activity.ActivityKind, keyof typeof Ionicons.glyphMap> = { in: "arrow-down", out: "arrow-up", swap: "swap-horizontal", fee: "remove", cashout: "business" };

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** The day a payment belongs under: Today, Yesterday, or its date. */
export function dayOf(at: number | null): string {
  if (at === null) return "Earlier";
  const d = new Date(at);
  const now = new Date();
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "long", ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
}

const amountText = (c: HistoryItem["changes"][number]) => {
  const amount = BigInt(c.amount);
  return `${amount < 0n ? "−" : "+"}${wallet.formatAmount(amount < 0n ? -amount : amount, c.decimals, c.symbol === "SUI" ? 4 : 2)} ${c.symbol}`;
};

/**
 * One line of history: what happened, who with, and how much. Tapping it opens
 * its receipt on the public explorer. `detail` is what goes under the title
 * beside the counterparty: a date on the home screen, a time of day on the
 * history page (where the day is the heading).
 */
export function ActivityRow({ t, item, detail }: { t: WalletTheme; item: HistoryItem; detail: string }) {
  const [first, second] = item.changes;
  const who = item.kind === "cashout" ? "To your bank" : item.counterparty ? `${item.kind === "in" ? "From" : "To"} ${short(item.counterparty)}` : "";
  return (
    <Pressable
      onPress={() => walletConfig && void Linking.openURL(wallet.explorerTxUrl(walletConfig.network, item.digest))}
      style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 11 }}
    >
      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: TINT[item.kind], alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={GLYPH[item.kind]} size={20} color="#15151a" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: "Expose-Bold", fontSize: 16, color: t.ink }}>{TITLE[item.kind]}</Text>
        <Text numberOfLines={1} style={{ fontSize: 12, color: t.faint }}>
          {[who, detail].filter(Boolean).join(" · ")}
        </Text>
      </View>
      <View style={{ alignItems: "flex-end" }}>
        {first ? <Text style={{ fontFamily: "Expose-Bold", fontSize: 15, color: BigInt(first.amount) > 0n ? "#16c784" : t.ink }}>{amountText(first)}</Text> : null}
        {second ? <Text style={{ fontFamily: MONO, fontSize: 11.5, color: t.faint }}>{amountText(second)}</Text> : null}
      </View>
    </Pressable>
  );
}
