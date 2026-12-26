/* eslint-disable @next/next/no-img-element */
"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import type { ReactNode } from "react";
import { QRCodeSVG } from "qrcode.react";
import { TONE, type Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";
import { CoinIcon } from "./coin-icon";
import { Big, GLYPH, Glyph } from "./job";
import { Spark } from "./wallet-home";

/**
 * What else the wallet does, under its balance: a tile for each, in the colour
 * of the page it opens (lib/tones.ts), showing the real thing: today's rate,
 * today's price, the card a link opens on.
 */

// The card's drawing brings ReeF's lettering with it: after the page, not before.
const ClaimCard = dynamic(() => import("./claim-card").then((m) => m.ClaimCard), { ssr: false });

type Go = { href: string } | { onClick: () => void; disabled?: boolean };

function Tile({ tone, name, aside, line, go, className = "", children }: { tone: Tone; name: string; aside?: ReactNode; line?: ReactNode; go: Go; className?: string; children?: ReactNode }) {
  const look = cn("on-tint group relative flex w-full flex-col overflow-hidden rounded-[28px] p-4 text-left transition-transform duration-200 active:scale-[0.98] disabled:opacity-60 @3xl:p-5", className);
  const inner = (
    <>
      <span className="relative z-10 flex items-start justify-between gap-2">
        <span className="text-[24px] font-black leading-none tracking-[-0.04em] @3xl:text-[28px]">{name}</span>
        {aside ?? <Glyph d={GLYPH.go} className="h-6 w-6 shrink-0 transition-transform duration-300 group-hover:translate-x-1" width={2.6} />}
      </span>
      {line ? <span className="relative z-10 mt-2 block text-[14.5px] font-medium leading-[1.25] @3xl:text-[15.5px]">{line}</span> : null}
      {children}
    </>
  );
  return "href" in go ? (
    <Link href={go.href} className={look} style={{ background: TONE[tone] }}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={go.onClick} disabled={go.disabled} className={look} style={{ background: TONE[tone] }}>
      {inner}
    </button>
  );
}

const BANKS = ["058", "100004", "090405", "090267", "044"];

/** Cash out, with what a dollar is in naira right now. */
export function CashoutTile({ go, rate, line, className }: { go: Go; /** "₦1,462" */ rate: string | null; line: string; className?: string }) {
  return (
    <Tile
      tone="cashout"
      name="Cash out"
      go={go}
      className={className}
      aside={
        <span aria-hidden className="-mr-1 -mt-1 flex -space-x-2.5">
          {BANKS.map((code) => (
            <img key={code} src={`/banks/${code}.png`} alt="" width={40} height={40} className="h-10 w-10 rounded-full bg-white object-cover ring-[3px] ring-[#ff9d70]" />
          ))}
        </span>
      }
    >
      <span className="mt-auto block pt-7">
        <Big text={rate ?? "Naira"} max={170} />
      </span>
      <span className="mt-3 flex items-end justify-between gap-3">
        <span className="text-[16px] font-bold leading-tight">{line}</span>
        <Glyph d={GLYPH.go} className="h-6 w-6 shrink-0 transition-transform duration-300 group-hover:translate-x-1" width={2.6} />
      </span>
    </Tile>
  );
}

/** Swap, with SUI's price today and how it got there. */
export function SwapTile({ go, price, move, day, className }: { go: Go; /** "$3.4512" */ price: string | null; move: number | null; day: [number, number][] | undefined; className?: string }) {
  return (
    <Tile tone="swap" name="Swap" go={go} className={className} line="SUI to dollars, and back">
      <span className="relative z-10 mt-auto block pb-[72px] pt-5">
        <Big text={price ?? "SUI"} max={104} />
        <span className="mt-0.5 block text-[14.5px] font-bold">
          {price ? "SUI today" : "Swap to USDC"}
          {move !== null ? ` ${move >= 0 ? "+" : "−"}${Math.abs(move).toFixed(2)}%` : ""}
        </span>
      </span>
      {day ? (
        <Spark points={day} area className="absolute inset-x-0 bottom-0 h-[78px] w-full" />
      ) : (
        <span aria-hidden className="absolute bottom-4 left-4 flex -space-x-3">
          <CoinIcon symbol="SUI" size={52} />
          <CoinIcon symbol="USDC" size={52} />
        </span>
      )}
    </Tile>
  );
}

/** Money links, with the card one opens on. */
export function LinkTile({ go, className }: { go: Go; className?: string }) {
  return (
    <Tile tone="link" name="Money links" go={go} className={className} line="Send money to anyone, in a chat. They don't need a wallet.">
      <span aria-hidden className="mt-auto block h-[104px] @3xl:h-[128px]">
        <span className="absolute -bottom-7 -right-6 block w-[238px] rotate-[-9deg] transition-transform duration-500 group-hover:-translate-y-2 group-hover:rotate-[-5deg] @3xl:w-[290px]">
          <ClaimCard look={{ card: "birthday", surprise: false }} amount="" bare />
        </span>
      </span>
    </Tile>
  );
}

/** Add money, from a bank to dollars. */
export function AddTile({ go, className }: { go: Go; className?: string }) {
  return (
    <Tile tone="add" name="Add money" go={go} className={className} line="Pay naira by bank transfer. Dollars land in this wallet.">
      <span aria-hidden className="mt-auto flex items-center gap-2 pt-6">
        <img src="/banks/090405.png" alt="" width={60} height={60} className="h-[60px] w-[60px] rounded-full bg-white object-cover" />
        <Glyph d={GLYPH.go} className="h-6 w-6 shrink-0" width={2.6} />
        <CoinIcon symbol="USDC" size={60} />
      </span>
    </Tile>
  );
}

/** Earn: dollars lent out, larger as they go. */
export function EarnTile({ go, className }: { go: Go; className?: string }) {
  return (
    <Tile tone="earn" name="Earn" go={go} className={className} line="Lend your dollars on NAVI for a rate that moves.">
      <span aria-hidden className="mt-auto flex items-end gap-1.5 pt-6">
        {[34, 48, 68].map((size) => (
          <CoinIcon key={size} symbol="USDC" size={size} />
        ))}
      </span>
    </Tile>
  );
}

/** Shop, with the sign for its counter. */
export function ShopTile({ go, className }: { go: Go; className?: string }) {
  return (
    <Tile tone="shop" name="Shop" go={go} className={cn("min-h-[176px]", className)} aside={<span />}>
      <span className="relative z-10 mt-2 block max-w-[56%] text-[14.5px] font-medium leading-[1.25] @3xl:text-[15.5px]">
        Sell and get paid in dollars. A page with your prices, a code for the counter, and every sale in one list.
      </span>
      <Glyph d={GLYPH.go} className="relative z-10 mt-auto h-6 w-6 shrink-0 transition-transform duration-300 group-hover:translate-x-1" width={2.6} />
      <span aria-hidden className="absolute -bottom-9 right-4 block w-[128px] rotate-[7deg] rounded-[20px] bg-[#fffdf8] p-3 text-center text-[#15151a] transition-transform duration-500 group-hover:-translate-y-2 group-hover:rotate-[4deg] @3xl:right-6 @3xl:w-[150px]">
        <span className="block text-[14px] font-black tracking-[-0.02em]">Pay here</span>
        <QRCodeSVG value="https://intodreef.xyz" size={160} level="M" bgColor="#fffdf8" fgColor="#15151a" className="mt-2 block h-auto w-full" />
      </span>
    </Tile>
  );
}
