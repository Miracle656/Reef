import { Linking, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useRouter } from "expo-router";
import { cashout, wallet, type activity } from "@umbra/core";
import { TONE } from "@umbra/ui/tones";
import { T, Tap, useGround } from "@/components/kit";
import { useAuth } from "@/lib/auth";
import { walletConfig } from "@/lib/config";
import { mask, useHidden } from "@/lib/hidden";
import { useKeptReceipts } from "@/lib/kept-receipts";
import { dayOf, timeOf, when } from "@/lib/when";
import type { HistoryItem } from "@/lib/wallet-data";

/** Payments, each in the colour of its job, under the day it happened. The home, a coin's screen and Activity all use these. */

const TITLE: Record<activity.ActivityKind, string> = { in: "Received", out: "Sent", swap: "Swapped", fee: "Network fee", cashout: "Cashed out" };
const CHIP: Record<activity.ActivityKind, string> = { in: TONE.receive, out: TONE.send, swap: TONE.swap, fee: TONE.plain, cashout: TONE.cashout };
const PATH: Record<activity.ActivityKind, string> = {
  in: "M12 5v14M6 13l6 6 6-6",
  out: "M12 19V5M6 11l6-6 6 6",
  swap: "M7 4 3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7",
  fee: "M5 12h14",
  cashout: "M3 10 12 4l9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18",
};
/** A money link's lines say so, instead of "Sent to 0x…" for an address nobody recognises. */
const LINK_TITLE: Record<NonNullable<activity.ActivityItem["link"]>["role"], string> = { made: "Sent with a link", claimed: "Claimed from a link", returned: "Taken back from a link" };
const LINK_PATH = "M10 13.5a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10.5a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** Who was on the other side, in a few words; "" when there is nobody to name. */
function whoOf(item: HistoryItem): string {
  if (item.kind === "cashout") return "To your bank";
  // The address on the other side is the link's own, which nobody would recognise.
  if (item.link) return "";
  if (item.kind === "in" && item.counterparty !== null && item.counterparty === wallet.FEE_WALLETS?.inviters) return "From your invites";
  return item.counterparty ? `${item.kind === "in" ? "From" : "To"} ${short(item.counterparty)}` : "";
}

function amountText(c: HistoryItem["changes"][number], hidden: boolean): string {
  const amount = BigInt(c.amount);
  // small SUI amounts need more places than dollars do
  return `${amount < 0n ? "−" : "+"}${hidden ? "••••" : wallet.formatAmount(amount < 0n ? -amount : amount, c.decimals, c.symbol === "SUI" ? 4 : 2)} ${c.symbol}`;
}

/** The round sign at the start of a line, in its job's colour. */
export function Chip({ paint, d, size = 52 }: { paint: string; d: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: paint, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size * 0.46} height={size * 0.46} viewBox="0 0 24 24" fill="none">
        <Path d={d} stroke="#15151a" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

/** What it was, who with, when, and how much. A cash-out opens ReeF's own receipt; everything else opens the public explorer. */
export function Payment({ item, time }: { item: HistoryItem; time: string }) {
  const g = useGround();
  const router = useRouter();
  const hidden = useHidden();
  const { address } = useAuth();
  const receipts = useKeptReceipts(address);
  const [first, second] = item.changes;
  const to = item.kind === "cashout" ? item.counterparty : null;
  const receipt = to ? receipts[cashout.receiptKey(to)] : undefined;
  const paid = receipt ? cashout.receiptRow(receipt) : null;
  const title = paid ? paid.title : item.link ? LINK_TITLE[item.link.role] : TITLE[item.kind];
  const under = [paid ? paid.sub : whoOf(item), time].filter(Boolean).join(" · ");
  const spoken = paid ? mask(paid.naira, hidden) : first ? amountText(first, hidden) : "";
  const open = () => {
    if (to) router.push({ pathname: "/receipt", params: { to, digest: item.digest } } as never);
    else if (walletConfig) void Linking.openURL(wallet.explorerTxUrl(walletConfig.network, item.digest));
  };
  return (
    <Tap scale={0.98} onPress={open} accessibilityLabel={`${title}${spoken ? ` ${spoken}` : ""}${under ? `, ${under}` : ""}. Open the receipt`} style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10, paddingHorizontal: 4 }}>
      <Chip paint={item.link ? TONE.link : CHIP[item.kind]} d={item.link ? LINK_PATH : PATH[item.kind]} />
      <View style={{ flex: 1 }}>
        <T w="black" size={17} track={-0.02} lh={1.2} numberOfLines={1}>
          {title}
        </T>
        <T size={14} color="soft" numberOfLines={1}>
          {under}
        </T>
      </View>
      {paid ? (
        <View style={{ alignItems: "flex-end" }}>
          <T w="black" size={17} track={-0.025} lh={1.2}>
            {mask(paid.naira, hidden)}
          </T>
          <T size={14} color="soft">
            {mask(paid.dollars, hidden)}
          </T>
        </View>
      ) : (
        <View style={{ alignItems: "flex-end" }}>
          {first ? (
            <T w="black" size={17} track={-0.025} lh={1.2} color={BigInt(first.amount) > 0n ? (g.paint === "#000000" ? "#2bd48f" : "#0b7a45") : "ink"}>
              {amountText(first, hidden)}
            </T>
          ) : null}
          {second ? (
            <T size={14} color="soft">
              {amountText(second, hidden)}
            </T>
          ) : null}
        </View>
      )}
    </Tap>
  );
}

/** Payments grouped under the day they happened, in the order they came. */
export function Payments({ items }: { items: HistoryItem[] }) {
  const days: { day: string; items: HistoryItem[] }[] = [];
  for (const item of items) {
    const day = dayOf(item.at);
    const last = days[days.length - 1];
    if (last && last.day === day) last.items.push(item);
    else days.push({ day, items: [item] });
  }
  return (
    <>
      {days.map((group) => (
        <View key={group.day}>
          <T w="bold" size={15} color="soft" style={{ paddingTop: 12, paddingBottom: 2, paddingHorizontal: 4 }}>
            {group.day}
          </T>
          {group.items.map((item) => (
            <Payment key={item.digest} item={item} time={group.day === "Today" ? when(item.at) : timeOf(item.at)} />
          ))}
        </View>
      ))}
    </>
  );
}
