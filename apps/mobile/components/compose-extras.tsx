import { useState } from "react";
import { View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { PAIRS } from "@/lib/deepbook";
import { listMarkets, toUsd } from "@/lib/predict";
import { Pill, T } from "./kit";

/** Name a trading pair or a prediction market in a post, and it gets a card. Only once Trade is open again: lib/config.ts, SOCIAL_EXTRAS. */
export function ComposeExtras({ add }: { add: (ref: string) => void }) {
  const [what, setWhat] = useState<"pair" | "market" | null>(null);
  const markets = useQuery({ queryKey: ["compose-markets"], queryFn: () => listMarkets(12), enabled: what === "market" });
  const put = (ref: string) => {
    add(ref);
    setWhat(null);
  };
  return (
    <View style={{ marginTop: 14, gap: 8 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Pill label="Trading pair" on={what === "pair"} onPress={() => setWhat(what === "pair" ? null : "pair")} />
        <Pill label="Prediction market" on={what === "market"} onPress={() => setWhat(what === "market" ? null : "market")} />
      </View>
      {what ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {what === "pair" ? PAIRS.map((p) => <Pill key={p.key} label={`${p.base}/${p.quote}`} onPress={() => put(`${p.base}/${p.quote}`)} />) : null}
          {what === "market" ? markets.data?.map((m) => <Pill key={m.oracle_id} label={`${m.underlying_asset} by ${new Date(m.expiry).toLocaleDateString()}, from $${toUsd(m.min_strike).toLocaleString(undefined, { maximumFractionDigits: 0 })}`} onPress={() => put(`/m/${m.oracle_id}`)} />) : null}
          {what === "market" && !markets.data?.length ? <T size={15}>{markets.isPending ? "Loading markets…" : markets.isError ? "The markets can't be loaded right now." : "No active markets"}</T> : null}
        </View>
      ) : null}
    </View>
  );
}
