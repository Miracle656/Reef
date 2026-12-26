/* eslint-disable @next/next/no-img-element */
import type { ReactNode } from "react";
import { TONE } from "@/lib/tones";
import { ClaimCard } from "./claim-card";

/**
 * The wallet's own screens, drawn small for the landing page with example
 * amounts. They are pictures: nothing in them can be pressed, and a screen
 * reader skips them because the page says the same in words.
 */

export const LAND_ICONS = {
  down: "M12 5v14M6 13l6 6 6-6",
  send: "M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5 21 3z",
  bank: "M3 10 12 4l9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18",
  gift: "M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-2.5 0-4.5-1-4.5-2.7C7.5 3 8.5 2.5 9.5 2.5 11 2.5 12 5 12 7c0-2 1-4.5 2.5-4.5 1 0 2 .5 2 1.8C16.5 6 14.5 7 12 7z",
  lend: "M4 18l6-6 4 4 6-8M15 8h5v5",
  hold: "M7 11V8a5 5 0 0 1 10 0v3M6 11h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  back: "M19 12H5M11 18l-6-6 6-6",
  go: "M5 12h14M13 6l6 6-6 6",
  shop: "M4 9.5 5.5 4h13L20 9.5M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M5.5 12.5V20h13v-7.5M10 20v-4.5h4V20",
  scan: "M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M4 12h16",
} as const;

export function LandIcon({ name, className = "h-5 w-5", width = 2.2 }: { name: keyof typeof LAND_ICONS; className?: string; width?: number }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={LAND_ICONS[name]} />
    </svg>
  );
}

/** A phone with one of the screens on it. */
export function Phone({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div aria-hidden className={`relative w-[292px] shrink-0 rounded-[48px] bg-[#15151a] p-[9px] shadow-[0_44px_60px_-34px_rgba(21,21,26,.7)] ${className}`}>
      <div className="relative h-[592px] overflow-hidden rounded-[40px] bg-[#f6f5f1] text-[#15151a]">{children}</div>
      <span className="absolute left-1/2 top-[19px] h-[22px] w-[82px] -translate-x-1/2 rounded-full bg-[#15151a]" />
    </div>
  );
}

const Pill = ({ children, on = false }: { children: ReactNode; on?: boolean }) => <span className={`flex h-9 flex-1 items-center justify-center rounded-full text-[12.5px] font-bold ${on ? "bg-[#15151a] text-[#f6f5f1]" : "bg-black/10"}`}>{children}</span>;
const Go = ({ children }: { children: ReactNode }) => <span className="mt-auto flex h-[50px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#15151a] text-[14.5px] font-bold text-[#f6f5f1]">{children}</span>;
const Line = ({ name, children }: { name: string; children: ReactNode }) => (
  <span className="flex items-center justify-between border-b border-black/10 py-3 text-[13px]">
    <span>{name}</span>
    <b className="font-bold">{children}</b>
  </span>
);

/** The coloured top every screen has: what it is, and its number as large as it goes. */
function Screen({ tint, title, big, under, children }: { tint: string; title: string; big: ReactNode; under: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 rounded-b-[30px] px-4 pb-4 pt-[14px]" style={{ background: tint }}>
        <span className="block pl-2.5 text-[11.5px] font-bold">9:41</span>
        <span className="mt-5 flex items-center gap-2.5 text-[17px] font-black tracking-[-0.02em]">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-black/10">
            <LandIcon name="back" className="h-4 w-4" width={2.6} />
          </span>
          {title}
        </span>
        <span className="mt-2 block whitespace-nowrap font-black leading-[0.95] tracking-[-0.018em]">{big}</span>
        {under}
      </div>
      <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-3">{children}</div>
    </div>
  );
}

export function SendScreen() {
  return (
    <Screen
      tint={TONE.send}
      title="Send"
      big={<span className="text-[92px]">$20</span>}
      under={
        <span className="mt-3 flex gap-1.5">
          <Pill>$5</Pill>
          <Pill>$10</Pill>
          <Pill on>$20</Pill>
          <Pill>Max</Pill>
        </span>
      }
    >
      <span className="text-[13px] font-bold">To</span>
      <span className="mt-1.5 flex h-[52px] items-center gap-2.5 rounded-[18px] bg-black/[0.06] px-3">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-[#ff9d70] text-[13px] font-black">A</span>
        <span className="text-[15px] font-bold">amaka.sui</span>
        <LandIcon name="check" className="ml-auto h-5 w-5 text-[#0c8a4f]" width={3} />
      </span>
      <span className="mt-2 block">
        <Line name="Network fee">$0.00</Line>
        <Line name="Amaka gets">$20.00</Line>
      </span>
      <Go>
        <LandIcon name="send" className="h-4 w-4" />
        Send $20.00
      </Go>
    </Screen>
  );
}

export function CashScreen() {
  return (
    <Screen
      tint={TONE.cashout}
      title="Cash out"
      big={<span className="text-[60px]">₦73,000</span>}
      under={<span className="mt-1.5 block text-[14px] font-bold">for $50.00</span>}
    >
      <span className="text-[13px] font-bold">To</span>
      <span className="mt-1.5 flex h-[58px] items-center gap-3 rounded-[18px] bg-black/[0.06] px-3">
        <img src="/banks/058.png" alt="" width={36} height={36} loading="lazy" className="h-9 w-9 rounded-[11px] object-cover" />
        <span>
          <span className="block text-[14.5px] font-bold leading-tight">GTBank</span>
          <span className="block text-[12px]">Amaka O. ···4821</span>
        </span>
      </span>
      <span className="mt-3 block space-y-3">
        {["Dollars sent", "Changed to naira", "Paid to your bank"].map((s, i) => (
          <span key={s} className="flex items-center gap-3 text-[13.5px] font-bold">
            <span className={`grid h-6 w-6 place-items-center rounded-full ${i < 2 ? "bg-[#15151a] text-[#ff9d70]" : "border-[2.5px] border-[#15151a]"}`}>{i < 2 ? <LandIcon name="check" className="h-3.5 w-3.5" width={3.6} /> : null}</span>
            {s}
          </span>
        ))}
      </span>
      <Go>See the receipt</Go>
    </Screen>
  );
}

export function LinkScreen() {
  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 rounded-b-[30px] px-4 pb-5 pt-[14px]" style={{ background: TONE.link }}>
        <span className="block pl-2.5 text-[11.5px] font-bold">9:41</span>
        <span className="mt-5 flex items-center gap-2.5 text-[17px] font-black tracking-[-0.02em]">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-black/10">
            <LandIcon name="back" className="h-4 w-4" width={2.6} />
          </span>
          Money link
        </span>
        <span className="mt-4 block -rotate-3">
          <ClaimCard look={{ card: "birthday", surprise: false }} amount="$10.00" small />
        </span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-4">
        <span className="text-[30px] font-black leading-[0.98] tracking-[-0.04em]">Your link is ready</span>
        <span className="mt-2 text-[13.5px] leading-snug">$10.00 is inside. The first person to take it gets it.</span>
        <span className="mt-4 flex h-[50px] items-center justify-center rounded-full bg-black/[0.07] text-[14.5px] font-bold">Copy the link</span>
        <Go>Send it</Go>
      </div>
    </div>
  );
}

export function LendScreen() {
  return (
    <Screen
      tint={TONE.earn}
      title="Earn"
      big={<span className="text-[84px]">$120</span>}
      under={<span className="mt-1.5 block text-[14px] font-bold">lent out on NAVI</span>}
    >
      <span className="block">
        <Line name="In">USD Coin</Line>
        <Line name="Locked">No, take it any time</Line>
        <Line name="ReeF's fee">None</Line>
      </span>
      <svg viewBox="0 0 240 90" className="mt-4 w-full" aria-hidden>
        <path d="M0 80C38 76 58 58 92 60s56-26 86-24S222 12 240 8v82H0z" fill={TONE.earn} />
        <path d="M0 80C38 76 58 58 92 60s56-26 86-24S222 12 240 8" fill="none" stroke="#15151a" strokeWidth="4" strokeLinecap="round" />
      </svg>
      <span className="mt-auto flex gap-2">
        <Pill on>Add dollars</Pill>
        <Pill>Take back</Pill>
      </span>
    </Screen>
  );
}

const HOME_TILES: [string, string, string][] = [
  ["Cash out", "Naira, to your bank", TONE.cashout],
  ["Swap", "SUI to dollars", TONE.swap],
  ["Add money", "From your bank", TONE.add],
  ["Shop", "Get paid", TONE.shop],
];
export function HomeScreen() {
  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 rounded-b-[30px] px-4 pb-4 pt-[14px]" style={{ background: TONE.home }}>
        <span className="block pl-2.5 text-[11.5px] font-bold">9:41</span>
        <span className="mt-6 block text-[14px] font-bold">You have</span>
        <span className="block font-black leading-[0.95] tracking-[-0.018em]">
          <span className="text-[78px]">$248</span>
          <span className="text-[34px]">.50</span>
        </span>
        <span className="mt-4 grid grid-cols-2 gap-2 text-[14px] font-bold">
          <span className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-[#f6f5f1]">
            <LandIcon name="down" className="h-4 w-4" width={2.6} />
            Receive
          </span>
          <span className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-[#15151a] text-[#f6f5f1]">
            <LandIcon name="send" className="h-4 w-4" />
            Send
          </span>
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 px-3 pt-3">
        {HOME_TILES.map(([name, line, tint]) => (
          <span key={name} className="flex min-h-[84px] flex-col justify-between rounded-[20px] p-3" style={{ background: tint }}>
            <span className="text-[15.5px] font-black leading-none tracking-[-0.025em]">{name}</span>
            <span className="text-[11.5px] font-medium">{line}</span>
          </span>
        ))}
      </div>
      <div className="px-4 pt-4">
        {[
          ["/usdc.png", "USD Coin", "$200.00"],
          ["/sui.png", "Sui", "$48.50"],
        ].map(([src, name, v]) => (
          <span key={name} className="mb-2.5 flex items-center gap-3 text-[14px] font-bold">
            <img src={src} alt="" width={34} height={34} loading="lazy" className={`h-[34px] w-[34px] rounded-full object-contain ${name === "Sui" ? "bg-white p-1.5" : ""}`} />
            {name}
            <span className="ml-auto">{v}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * A fingerprint: arches round one centre, each with longer legs than the one
 * outside it, all leaning the same way so they never touch. `r` is the arch,
 * `l` and `right` how far down its two legs go, `gap` where its line is broken
 * (degrees; 270 is the top).
 */
export const RIDGES = [
  { r: 110, l: 152, right: 178, gap: [236, 250] },
  { r: 86, l: 198, right: 214 },
  { r: 62, l: 228, right: 238, gap: [306, 324] },
  { r: 38, l: 248, right: 256 },
  { r: 14, l: 260, right: 266 },
].flatMap(({ r, l, right, gap }) => {
  const [x, y] = [120, 118];
  const at = (deg: number) => `${(x + r * Math.cos((deg * Math.PI) / 180)).toFixed(1)} ${(y + r * Math.sin((deg * Math.PI) / 180)).toFixed(1)}`;
  const foot = (side: number, to: number) => `${(x + side * r - 0.0012 * (to - y) ** 2).toFixed(1)} ${to}`;
  const start = `M${foot(-1, l)}Q${x - r} ${(y + l) / 2} ${at(180)}`;
  const end = `Q${x + r} ${(y + right) / 2} ${foot(1, right)}`;
  const arc = (to: number, big = 0) => `A${r} ${r} 0 ${big} 1 ${at(to)}`;
  return gap ? [start + arc(gap[0]!), `M${at(gap[1]!)}${arc(360)}${end}`] : [start + arc(360) + end];
});

/** The moment of opening the wallet: the reader, waiting for a finger. */
export function KeyScreen({ tint }: { tint: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-7" style={{ background: tint }}>
      <svg viewBox="2 0 236 276" className="land-drawn w-[150px]" fill="none" stroke="currentColor" strokeWidth="12.5" strokeLinecap="round">
        {RIDGES.map((d, i) => (
          <path key={d} d={d} pathLength={1} className="land-ridge" style={{ animationDelay: `${0.3 + i * 0.1}s` }} />
        ))}
      </svg>
      <span className="text-[25px] font-black tracking-[-0.035em]">It&rsquo;s you</span>
    </div>
  );
}
