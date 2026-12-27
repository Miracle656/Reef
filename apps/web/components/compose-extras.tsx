"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PAIRS } from "@/lib/deepbook";
import { listMarkets, toUsd } from "@/lib/predict";
import { Pill } from "./job";

/** Name a trading pair or a prediction market in a post, and it gets a card (components/post-extras.tsx). Only once Trade is open again: lib/mode.ts, SOCIAL_EXTRAS. */
export function ComposeExtras({ add }: { add: (ref: string) => void }) {
  const [what, setWhat] = useState<"pair" | "market" | null>(null);
  const markets = useQuery({ queryKey: ["compose-markets"], queryFn: () => listMarkets(12), enabled: what === "market" });
  const put = (ref: string) => {
    add(ref);
    setWhat(null);
  };
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <Pill className="px-4" on={what === "pair"} aria-expanded={what === "pair"} onClick={() => setWhat(what === "pair" ? null : "pair")}>
        Trading pair
      </Pill>
      <Pill className="px-4" on={what === "market"} aria-expanded={what === "market"} onClick={() => setWhat(what === "market" ? null : "market")}>
        Prediction market
      </Pill>
      {what ? <span className="basis-full" /> : null}
      {what === "pair"
        ? PAIRS.map((p) => (
            <Pill key={p.key} className="px-4" onClick={() => put(`${p.base}/${p.quote}`)}>
              {p.base}/{p.quote}
            </Pill>
          ))
        : null}
      {what === "market" && markets.isPending ? <p className="text-[15px] font-medium">Loading markets…</p> : null}
      {what === "market" && markets.data?.length === 0 ? <p className="text-[15px] font-medium">No active markets</p> : null}
      {what === "market"
        ? markets.data?.map((m) => (
            <Pill key={m.oracle_id} className="px-4" onClick={() => put(`/m/${m.oracle_id}`)}>
              {m.underlying_asset} by {new Date(m.expiry).toLocaleDateString()}, from ${toUsd(m.min_strike).toLocaleString(undefined, { maximumFractionDigits: 0 })}
            </Pill>
          ))
        : null}
    </div>
  );
}
