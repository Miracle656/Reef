"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { QRCodeSVG } from "qrcode.react";
import { appRelease } from "@/lib/app-release";
import { PasskeySignIn } from "./passkey-sign-in";

/**
 * The page people see before they have a wallet.
 *
 * Big type on cream, the wallet itself in the hero, and the app's own screens drawn in
 * HTML with example amounts. Three things move with the page: the statement
 * that inks in word by word, the phone that changes screen as you scroll, and
 * the shop cards that drift. Everything rests under reduced motion.
 * The page keeps one light look whatever the app's theme is; only the sign-in
 * card follows the theme, because it is the app's own component.
 */

const useIso = typeof window !== "undefined" ? useLayoutEffect : useEffect;

const MONO = "var(--font-space-mono), ui-monospace, monospace";
const INK = "#15151A";
const FAINT = "#9A9AA6";
const ANDROID = appRelease.android;

// ── icons ────────────────────────────────────────────────────────────────────
const ICONS = {
  down: ["M12 5v14", "M6 13l6 6 6-6"],
  up: ["M12 19V5", "M6 11l6-6 6 6"],
  send: ["M21 3 10.5 13.5", "M21 3l-6.5 18-4-7.5L3 9.5 21 3z"],
  bank: ["M3 10 12 4l9 6", "M5 10v8M9.5 10v8M14.5 10v8M19 10v8", "M3 20h18"],
  swap: ["M7 4 3 8l4 4", "M3 8h14", "m17 12 4 4-4 4", "M21 16H7"],
  earn: ["M4 18l6-6 4 4 6-8", "M15 8h5v5"],
  check: ["M5 12.5l4.5 4.5L19 7.5"],
  lock: ["M7 11V8a5 5 0 0 1 10 0v3", "M6 11h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z"],
  key: ["M4 12a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0", "M11 12h10", "M17.5 12v3", "M21 12v2.5"],
  eye: ["M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z", "M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"],
  shop: ["M4 9.5 5.5 4h13L20 9.5", "M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0", "M5.5 12.5V20h13v-7.5", "M10 20v-4h4v4"],
  apps: ["M4 4h6v6H4z", "M14 4h6v6h-6z", "M4 14h6v6H4z", "M14 14h6v6h-6z"],
  arrow: ["M5 12h14", "m13 6 6 6-6 6"],
  back: ["M19 12H5", "m11 6-6 6 6 6"],
} as const;
type IconName = keyof typeof ICONS;

function Icon({ name, size = 20, width = 2 }: { name: IconName; size?: number; width?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {ICONS[name].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

// ── the phone and its screens ────────────────────────────────────────────────
/** A phone showing one of the app's screens. A picture: nothing in it can be pressed. */
function Phone({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div aria-hidden className={`rl-phone relative w-[292px] shrink-0 rounded-[46px] bg-[#15151A] p-[9px] shadow-[0_50px_80px_-40px_rgba(21,21,26,.6)] ${className}`}>
      <div className="relative flex h-[590px] flex-col overflow-hidden rounded-[38px] bg-[#EAE7DF] text-[#15151A]">
        <div className="flex items-center justify-between px-6 pt-3 text-[11px] font-bold">
          <span>9:41</span>
          <span className="absolute left-1/2 top-2.5 h-[22px] w-[84px] -translate-x-1/2 rounded-full bg-[#15151A]" />
          <span className="flex items-center gap-1">
            <span className="h-2 w-3.5 rounded-[2px] border border-[#15151A]/70"><span className="block h-full w-2/3 bg-[#15151A]" /></span>
          </span>
        </div>
        <div className="relative flex flex-1 flex-col">{children}</div>
      </div>
    </div>
  );
}

function ScreenTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center px-4 pt-5">
      <span className="grid h-9 w-9 place-items-center rounded-full bg-[#F6F5F1] shadow-sm"><Icon name="back" size={16} /></span>
      <span className="flex-1 pr-9 text-center text-[15px] font-bold">{children}</span>
    </div>
  );
}

function Coin({ src, size = 34 }: { src: string; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" width={size} height={size} loading="lazy" className="shrink-0 rounded-full" style={{ width: size, height: size }} />;
}

function HomeScreen() {
  return (
    <div className="flex flex-1 flex-col gap-2.5 px-2.5 pb-3 pt-4">
      <div className="relative overflow-hidden rounded-[26px] bg-[linear-gradient(170deg,#2A93FF_0%,#0A6CF0_55%,#0859D6_100%)] p-4 text-white">
        <svg aria-hidden viewBox="0 0 300 60" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-14 w-full opacity-40">
          <path d="M0 30 C60 5 110 50 170 28 S260 8 300 26 V60 H0Z" fill="#7CFCD8" />
        </svg>
        <p className="relative text-[8.5px] tracking-[.2em]" style={{ fontFamily: MONO }}>AVAILABLE TO SPEND</p>
        <p className="relative mt-1 text-[54px] font-black leading-none tracking-[-.04em]"><span className="align-top text-[22px]">$</span>248<span className="align-top text-[20px]">.50</span></p>
        <div className="relative mt-5 grid grid-cols-2 gap-2 text-[12.5px] font-bold">
          <span className="flex items-center justify-center gap-1.5 rounded-full bg-white py-2.5 text-[#15151A]"><Icon name="down" size={14} />Receive</span>
          <span className="flex items-center justify-center gap-1.5 rounded-full bg-[#0B0B0F] py-2.5"><Icon name="send" size={13} />Send</span>
        </div>
      </div>
      <div className="flex items-center justify-between rounded-[22px] bg-[#F6F5F1] px-4 py-3.5">
        <div>
          <p className="text-[8.5px] tracking-[.18em] text-[#8a8a94]" style={{ fontFamily: MONO }}>EARN</p>
          <p className="mt-0.5 text-[14px] font-bold">Put your dollars to work</p>
        </div>
        <span className="grid h-8 w-8 place-items-center rounded-full bg-[#16c784]"><Icon name="arrow" size={15} /></span>
      </div>
      <div className="flex-1 rounded-[22px] bg-[#F6F5F1] px-4 py-3.5">
        <p className="text-[8.5px] tracking-[.18em] text-[#8a8a94]" style={{ fontFamily: MONO }}>YOUR COINS</p>
        {[
          { src: "/usdc.png", name: "USD Coin", hint: "No fee to send", v: "$200.00" },
          { src: "/usdc.png", name: "Sui Dollar", hint: "No fee to send", v: "$48.50" },
          { src: "/sui.png", name: "Sui", hint: "Swap to dollars", v: "$0.00" },
        ].map((c) => (
          <div key={c.name} className="mt-3 flex items-center gap-3">
            <Coin src={c.src} />
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-bold leading-tight">{c.name}</p>
              <p className="text-[10.5px] text-[#8a8a94]">{c.hint}</p>
            </div>
            <span className="text-[13.5px] font-bold">{c.v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SendScreen() {
  return (
    <div className="flex flex-1 flex-col px-3 pb-4">
      <ScreenTitle>Send</ScreenTitle>
      <div className="mt-4 rounded-[24px] bg-[#F6F5F1] p-4">
        <p className="text-[10px] font-bold uppercase tracking-wide text-[#8a8a94]">To</p>
        <div className="mt-1.5 flex items-center gap-2.5 rounded-2xl bg-white px-3 py-2.5">
          <span className="h-7 w-7 rounded-full bg-[linear-gradient(135deg,#FF8A5B,#FFD166)]" />
          <span className="text-[13.5px] font-bold">amaka.sui</span>
          <span className="ml-auto text-[#16c784]"><Icon name="check" size={16} width={2.6} /></span>
        </div>
        <p className="mt-6 text-center text-[52px] font-black leading-none tracking-[-.04em]"><span className="align-top text-[22px]">$</span>20<span className="align-top text-[20px]">.00</span></p>
        <div className="mx-auto mt-3 flex w-max items-center gap-1.5 rounded-full bg-[#E4E0D6] py-1 pl-1 pr-3 text-[11.5px] font-bold">
          <Coin src="/usdc.png" size={20} />USDC
        </div>
      </div>
      <div className="mt-2.5 rounded-[22px] bg-[#F6F5F1] px-4 py-1 text-[12.5px]">
        <div className="flex justify-between border-b border-[#15151A]/8 py-3"><span className="text-[#62626c]">Network fee</span><span className="font-bold text-[#0f9d68]">$0.00</span></div>
        <div className="flex justify-between py-3"><span className="text-[#62626c]">Amaka gets</span><span className="font-bold">$20.00</span></div>
      </div>
      <span className="mt-auto flex items-center justify-center gap-2 rounded-full bg-[#0A84FF] py-3.5 text-[14px] font-bold text-white"><Icon name="send" size={15} />Send $20.00</span>
    </div>
  );
}

function CashScreen() {
  return (
    <div className="flex flex-1 flex-col px-3 pb-4">
      <ScreenTitle>Cash out</ScreenTitle>
      <div className="mt-4 rounded-[24px] bg-[#F6F5F1] p-4">
        <p className="text-[10px] font-bold uppercase tracking-wide text-[#8a8a94]">You cash out</p>
        <p className="mt-2 text-[46px] font-black leading-none tracking-[-.04em]"><span className="align-top text-[20px]">$</span>50<span className="align-top text-[18px]">.00</span></p>
        <p className="mt-4 text-[10px] font-bold uppercase tracking-wide text-[#8a8a94]">To</p>
        <div className="mt-1.5 flex items-center gap-2.5 rounded-2xl bg-white px-3 py-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/banks/058.png" alt="" width={30} height={30} loading="lazy" className="h-[30px] w-[30px] rounded-full object-cover" />
          <div>
            <p className="text-[13px] font-bold leading-tight">GTBank</p>
            <p className="text-[10.5px] text-[#8a8a94]">Amaka O. · ending 4821</p>
          </div>
        </div>
      </div>
      <div className="mt-2.5 rounded-[22px] bg-[#F6F5F1] px-4 py-3.5">
        {[
          { t: "Dollars sent", done: true },
          { t: "Changed to naira", done: true },
          { t: "Paid to your bank", done: false },
        ].map((s, i) => (
          <div key={s.t} className="flex items-center gap-3 py-1.5 text-[12.5px]">
            <span className={`grid h-5 w-5 place-items-center rounded-full ${s.done ? "bg-[#16c784] text-white" : "rl-pulse border-2 border-[#FF7A45]"}`}>
              {s.done ? <Icon name="check" size={11} width={3.4} /> : null}
            </span>
            <span className={s.done ? "font-bold" : "text-[#62626c]"}>{s.t}</span>
            {i === 2 ? <span className="ml-auto text-[10.5px] text-[#8a8a94]">on its way</span> : null}
          </div>
        ))}
      </div>
      <div className="mt-auto flex items-center justify-center gap-2 pb-1">
        {["058", "044", "033", "057", "011"].map((b) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={b} src={`/banks/${b}.png`} alt="" width={26} height={26} loading="lazy" className="h-[26px] w-[26px] rounded-full bg-white object-cover" />
        ))}
      </div>
    </div>
  );
}

/** The shop's counter: a code for an exact amount that turns to Paid. It loops between the two. */
function Till() {
  const [paid, setPaid] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => setPaid((p) => !p), 3200);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div aria-hidden className="rl-card relative w-[250px] shrink-0 rounded-[28px] bg-[#F6F5F1] p-5 text-center text-[#15151A] shadow-[0_40px_70px_-36px_rgba(0,0,0,.7)]">
      <div className="mx-auto grid h-[158px] w-[158px] place-items-center rounded-2xl bg-white">
        <div className={`transition-all duration-500 ${paid ? "scale-75 opacity-0" : "opacity-100"}`}>
          <QRCodeSVG value="https://intodreef.xyz/wallet/pay" size={132} bgColor="#ffffff" fgColor="#0b0b0f" level="M" />
        </div>
        <span className={`absolute grid h-16 w-16 place-items-center rounded-full bg-[#16c784] text-white transition-all duration-500 ${paid ? "scale-100 opacity-100" : "scale-50 opacity-0"}`}>
          <Icon name="check" size={32} width={3} />
        </span>
      </div>
      <p className="mt-4 text-[19px] font-black tracking-[-.02em]">{paid ? "Paid $29.00" : "$29.00"}</p>
      <p className="mt-0.5 text-[12px] text-[#62626c]">{paid ? "It is in your wallet." : "Waiting for the customer"}</p>
    </div>
  );
}

function ShopCard() {
  return (
    <div aria-hidden className="rl-card w-full max-w-[340px] rounded-[28px] bg-[#F6F5F1] p-5 text-[#15151A] shadow-[0_40px_70px_-36px_rgba(0,0,0,.7)]">
      <p className="text-[9px] tracking-[.2em] text-[#8a8a94]" style={{ fontFamily: MONO }}>SHOP</p>
      <p className="mt-1 text-[22px] font-black tracking-[-.02em]">Ada&rsquo;s Fashion</p>
      <p className="text-[12.5px] text-[#62626c]">Dresses, made in Lagos</p>
      {[
        { n: "Blue dress", p: "$12.50", q: 2 },
        { n: "Scarf", p: "$4.00", q: 1 },
      ].map((it) => (
        <div key={it.n} className="mt-3.5 flex items-center justify-between border-b border-[#15151A]/10 pb-3.5">
          <div>
            <p className="text-[13.5px] font-bold">{it.n}</p>
            <p className="text-[12px] text-[#62626c]">{it.p}</p>
          </div>
          <span className="flex items-center gap-3 rounded-full bg-[#E4E0D6] p-1 text-[12.5px] font-bold">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-[#F6F5F1]">−</span>{it.q}<span className="grid h-6 w-6 place-items-center rounded-full bg-[#F6F5F1]">+</span>
          </span>
        </div>
      ))}
      <span className="mt-4 block rounded-full bg-[#0A84FF] py-3 text-center text-[13.5px] font-bold text-white">Pay $29.00</span>
    </div>
  );
}

function SalesCard() {
  const rows = [
    { t: "2 Blue dress, 1 Scarf", v: "$29.00", s: "Paid" },
    { t: "Counter sale", v: "$8.00", s: "Paid" },
    { t: "1 Scarf", v: "$4.00", s: "Refunded" },
  ];
  return (
    <div aria-hidden className="rl-card w-full max-w-[340px] rounded-[28px] bg-[#F6F5F1] p-5 text-[#15151A] shadow-[0_40px_70px_-36px_rgba(0,0,0,.7)]">
      <div className="rounded-2xl bg-[#E4E0D6] px-4 py-3">
        <p className="text-[9px] font-bold uppercase tracking-wide text-[#62626c]">Today</p>
        <p className="text-[24px] font-black tracking-[-.03em]">$37.00</p>
      </div>
      {rows.map((r) => (
        <div key={r.t} className="mt-3 flex items-center gap-3 text-[12.5px]">
          <span className="min-w-0 flex-1 truncate font-bold">{r.t}</span>
          <span className={r.s === "Paid" ? "font-bold" : "text-[#8a8a94] line-through"}>{r.v}</span>
          <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${r.s === "Paid" ? "bg-[#16c784]/18 text-[#0b7a50]" : "bg-[#15151A]/8 text-[#62626c]"}`}>{r.s}</span>
        </div>
      ))}
    </div>
  );
}

function EarnScreen() {
  return (
    <div className="flex flex-1 flex-col px-3 pb-4">
      <ScreenTitle>Earn</ScreenTitle>
      <div className="relative mt-4 overflow-hidden rounded-[24px] bg-[#15151A] p-4 text-white">
        <svg aria-hidden viewBox="0 0 260 70" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-16 w-full">
          <path d="M0 58 C40 54 62 40 96 42 S150 22 186 24 232 8 260 6 V70 H0Z" fill="#16c784" opacity=".28" />
          <path d="M0 58 C40 54 62 40 96 42 S150 22 186 24 232 8 260 6" fill="none" stroke="#16c784" strokeWidth="2.5" />
        </svg>
        <p className="relative text-[8.5px] tracking-[.2em] text-white/70" style={{ fontFamily: MONO }}>LENT ON NAVI</p>
        <p className="relative mt-1 text-[46px] font-black leading-none tracking-[-.04em]"><span className="align-top text-[20px]">$</span>120<span className="align-top text-[18px]">.00</span></p>
        <p className="relative mt-2 pb-10 text-[11.5px] text-[#7CFCD8]">Earning now</p>
      </div>
      <div className="mt-2.5 rounded-[22px] bg-[#F6F5F1] px-4 py-1 text-[12.5px]">
        <div className="flex items-center gap-3 border-b border-[#15151A]/8 py-3"><Coin src="/usdc.png" size={28} /><span className="flex-1 font-bold">USD Coin</span><span className="font-bold">$120.00</span></div>
        <div className="flex justify-between py-3"><span className="text-[#62626c]">Take it back</span><span className="font-bold">Whenever you like</span></div>
      </div>
      <div className="mt-auto grid grid-cols-2 gap-2 text-center text-[13px] font-bold">
        <span className="rounded-full bg-[#15151A] py-3 text-white">Add dollars</span>
        <span className="rounded-full bg-[#E4E0D6] py-3">Take back</span>
      </div>
    </div>
  );
}

// ── content ──────────────────────────────────────────────────────────────────
const TICKERS = [
  "No network fee on USDC",
  "Naira to your bank account",
  "No seed phrase",
  "Opens with your fingerprint",
  "Shops paid in dollars",
  "Swap SUI to dollars",
  "Earn on your dollars",
  "Scan a code to pay",
  "Only you hold the key",
];

// The statement that inks in as the page moves. `c` colours a word.
const STATEMENT: { w: string; c?: string }[] = [
  ..."Dollars you can hold, send and turn into naira, in a wallet that opens with".split(" ").map((w) => ({ w })),
  { w: "your", c: "#0A84FF" },
  { w: "fingerprint.", c: "#0A84FF" },
  ..."Built for phones first.".split(" ").map((w) => ({ w })),
  { w: "Lagos", c: "#FF7A45" },
  { w: "first.", c: "#FF7A45" },
];

const CHAPTERS = [
  {
    key: "Hold", bg: "#EAE7DF", tone: "#0A84FF",
    title: "Dollars, held by you.",
    lead: "USDC and USDSUI sit in a wallet only your passkey can open. ReeF never holds them and cannot move them.",
    facts: ["No seed phrase to write down", "Opens with your fingerprint or face", "Hide your balance with one tap"],
  },
  {
    key: "Send", bg: "#D3EEE8", tone: "#0E9E9E",
    title: "Send with a $0 network fee.",
    lead: "Type an address or a .sui name, or scan a code. You never need to buy SUI first just to move your money.",
    facts: ["USDC and USDSUI both send free", "The receiver is shown before you confirm", "It arrives in seconds"],
  },
  {
    key: "Cash out", bg: "#F7DDCF", tone: "#E2602B",
    title: "Naira, in your bank account.",
    lead: "Pick your Nigerian bank and type the amount. You see the rate and what you will get before you confirm.",
    facts: ["Paid straight to your own account", "The rate is shown first", "Tracked until the money lands"],
  },
  {
    key: "Earn", bg: "#F6E9BD", tone: "#B07A00",
    title: "Dollars that keep working.",
    lead: "Lend the dollars you are not spending on NAVI for a rate that moves, and take them back whenever you like.",
    facts: ["No lock-up", "Swap SUI to dollars in the same wallet", "ReeF adds no fee of its own"],
  },
];

const PILLARS: { icon: IconName; color: string; fg: string; tag: string; t: string; d: string }[] = [
  { icon: "lock", color: "#0A84FF", fg: "#fff", tag: "Account", t: "A passkey, not a seed phrase", d: "Your fingerprint, face or screen lock opens the wallet. There is no password and nothing to write down." },
  { icon: "key", color: "#18C2C2", fg: INK, tag: "Custody", t: "ReeF never holds your dollars", d: "The key lives in your passkey. ReeF has no copy of it and cannot move your money." },
  { icon: "eye", color: "#FF7A45", fg: INK, tag: "Receipts", t: "Every payment shown first", d: "The amount, the receiver and the fee are on screen before you confirm, and each receipt can be checked on Sui." },
];

const STATUS_COLORS: Record<string, { color: string; border: string }> = {
  live: { color: "#7CFCD8", border: "rgba(24,194,194,.55)" },
  preview: { color: "#FFD166", border: "rgba(255,209,102,.5)" },
  planned: { color: "#9A9AA6", border: "rgba(154,154,166,.45)" },
};
const PRIMITIVES = [
  { cap: "Your account", prim: "Passkey signatures (secp256r1)", status: "live" },
  { cap: "Sending dollars", prim: "Gasless stablecoin transfers", status: "live" },
  { cap: "Naira cash-out", prim: "Linq offramp, paid to your bank", status: "live" },
  { cap: "SUI to dollars", prim: "DeepBook v3 public pool", status: "live" },
  { cap: "Earn", prim: "NAVI lending", status: "live" },
  { cap: "Shops and payment links", prim: "Orders checked against the Sui transaction", status: "live" },
  { cap: "Mini apps", prim: "Open manifest + SDK, ReeF as the wallet", status: "live" },
  { cap: "Profiles · posts · follows", prim: "Sui Move objects you own", status: "preview" },
  { cap: "Photos", prim: "Walrus", status: "preview" },
  { cap: "Messages and tips", prim: "Sui Messaging SDK + Seal", status: "planned" },
];

// Sample posts for the picture of the feed. Not quotes from anyone.
const POSTS = [
  { name: "Amaka O.", handle: "amaka", time: "2m", av: "linear-gradient(135deg,#FF8A5B,#FFD166)", replies: "8", reposts: "14", likes: "120", text: "first post from the reef. hello lagos." },
  { name: "Tunde A.", handle: "tunde", time: "14m", av: "linear-gradient(135deg,#0A84FF,#18C2C2)", replies: "5", reposts: "9", likes: "84", text: "posting here costs nothing, and the post is mine, not a row in somebody's database." },
  { name: "Zainab", handle: "zainab", time: "31m", av: "linear-gradient(135deg,#18C2C2,#7CFCD8)", replies: "3", reposts: "6", likes: "42", text: "same fingerprint for my wallet and my profile. one account for both." },
];

const PAD = "clamp(18px,4vw,52px)";

function Eyebrow({ n, children, light }: { n: string; children: React.ReactNode; light?: boolean }) {
  const c = light ? "#9A9AA6" : "#565660";
  const line = light ? "rgba(234,231,223,.22)" : "rgba(21,21,26,.18)";
  return (
    <div style={{ fontFamily: MONO, fontSize: 12, letterSpacing: ".14em", textTransform: "uppercase", color: c, display: "flex", gap: 14, alignItems: "center", marginBottom: "clamp(26px,4.5vh,50px)" }}>
      <span>({n})</span>
      <span style={{ flex: 1, height: 1, background: line, maxWidth: 90 }} />
      <span>{children}</span>
    </div>
  );
}

// ── the wallet, a screen per stretch of scroll ───────────────────────────────
/**
 * The phone stays put while the page moves under it; each quarter of the way
 * shows the next screen, with its words beside it. `sticky` holds it, so there
 * is nothing to un-pin, and a reader who scrolls fast just lands on a later screen.
 */
function Stage() {
  const box = useRef<HTMLElement>(null);
  const [at, setAt] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const on = () => {
      const r = el.getBoundingClientRect();
      const span = r.height - window.innerHeight;
      const p = span > 0 ? Math.min(0.999, Math.max(0, -r.top / span)) : 0;
      setAt(Math.floor(p * CHAPTERS.length));
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
    };
  }, []);
  const go = (i: number) => {
    const el = box.current;
    if (!el) return;
    const span = el.offsetHeight - window.innerHeight;
    window.scrollTo({ top: el.offsetTop + (span * (i + 0.5)) / CHAPTERS.length, behavior: "smooth" });
  };
  const now = CHAPTERS[at]!;
  const screens = [<HomeScreen key="h" />, <SendScreen key="s" />, <CashScreen key="c" />, <EarnScreen key="e" />];

  return (
    <section ref={box} id="wallet" style={{ position: "relative", zIndex: 2, height: `${CHAPTERS.length * 100}vh` }}>
      <div className="rl-stage" style={{ position: "sticky", top: 0, height: "100vh", overflow: "hidden", background: now.bg, transition: "background .7s ease" }}>
        {/* the chapter's name, very large, cut off by the bottom edge */}
        <div aria-hidden className="rl-glyphs">
          {CHAPTERS.map((c, i) => (
            <span key={c.key} style={{ color: c.tone, opacity: i === at ? 0.15 : 0, transform: `translate(-50%,${i === at ? 0 : 14}%)` }}>{c.key}</span>
          ))}
        </div>

        <div className="rl-stage-grid" style={{ maxWidth: 1480, margin: "0 auto", height: "100%", padding: `84px ${PAD} 28px` }}>
          <div className="rl-stage-text">
            <Eyebrow n="02">The wallet</Eyebrow>
            <div style={{ display: "grid" }}>
              {CHAPTERS.map((c, i) => (
                <div key={c.key} aria-hidden={i !== at} className="rl-chap" style={{ gridArea: "1/1", opacity: i === at ? 1 : 0, transform: `translateY(${i === at ? 0 : i < at ? -26 : 26}px)`, pointerEvents: i === at ? "auto" : "none" }}>
                  <p style={{ margin: 0, fontFamily: MONO, fontSize: 12.5, letterSpacing: ".12em", textTransform: "uppercase", color: c.tone, fontWeight: 700 }}>0{i + 1} / 0{CHAPTERS.length} · {c.key}</p>
                  <h2 style={{ margin: "14px 0 0", fontWeight: 900, fontSize: "clamp(34px,5.2vw,84px)", lineHeight: 0.94, letterSpacing: "-.035em" }}>{c.title}</h2>
                  <p className="rl-chap-lead" style={{ margin: "clamp(14px,2.4vh,26px) 0 0", maxWidth: 440, fontSize: "clamp(15px,1.35vw,18.5px)", lineHeight: 1.5, color: "#3a3a42" }}>{c.lead}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rl-stage-phone">
            <Phone>
              {screens.map((s, i) => (
                <div key={i} className="rl-screen" style={{ opacity: i === at ? 1 : 0, transform: `translateY(${i === at ? 0 : i < at ? -5 : 7}%) scale(${i === at ? 1 : 0.97})` }}>
                  {s}
                </div>
              ))}
            </Phone>
          </div>

          <div className="rl-stage-side">
            <div style={{ display: "grid" }}>
              {CHAPTERS.map((c, i) => (
                <ul key={c.key} aria-hidden={i !== at} className="rl-chap" style={{ gridArea: "1/1", listStyle: "none", margin: 0, padding: 0, opacity: i === at ? 1 : 0, transform: `translateY(${i === at ? 0 : i < at ? -18 : 18}px)` }}>
                  {c.facts.map((f) => (
                    <li key={f} style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "13px 0", borderTop: "1px solid rgba(21,21,26,.16)", fontSize: 16, lineHeight: 1.35, fontWeight: 500 }}>
                      <span style={{ marginTop: 1, width: 20, height: 20, borderRadius: "50%", background: c.tone, color: "#fff", display: "grid", placeItems: "center", flexShrink: 0 }}><Icon name="check" size={11} width={3.4} /></span>
                      {f}
                    </li>
                  ))}
                </ul>
              ))}
            </div>
            <div role="tablist" aria-label="Wallet screens" style={{ display: "flex", gap: 8, marginTop: 26 }}>
              {CHAPTERS.map((c, i) => (
                <button key={c.key} type="button" role="tab" aria-selected={i === at} aria-label={c.key} onClick={() => go(i)} className="rl-dot" style={{ background: i === at ? INK : "rgba(21,21,26,.2)", width: i === at ? 44 : 22 }} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Landing() {
  const root = useRef<HTMLDivElement>(null);
  const tickerLoop = [...TICKERS, ...TICKERS];

  useIso(() => {
    if (!root.current) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(pointer:fine)").matches;
    const el = root.current;
    const ctx = gsap.context(() => {
      gsap.registerPlugin(ScrollTrigger);

      if (!reduce) {
        // headings rise once, as they come into view
        el.querySelectorAll<HTMLElement>("[data-reveal]").forEach((n) => {
          gsap.from(n, { y: 46, opacity: 0, duration: 1.05, ease: "power3.out", scrollTrigger: { trigger: n, start: "top 88%" } });
        });
        // the hero's phone leaves a little slower than the page
        gsap.to(".rl-hero-phone", { yPercent: 14, ease: "none", scrollTrigger: { trigger: el, start: "top top", end: "900 top", scrub: 0.6 } });
        // the statement inks in, a word at a time
        const words = el.querySelectorAll<HTMLElement>(".rl-word");
        if (words.length) {
          gsap.fromTo(words, { opacity: 0.13 }, { opacity: 1, stagger: 0.12, ease: "none", scrollTrigger: { trigger: "#why", start: "top 62%", end: "bottom 78%", scrub: 0.4 } });
        }
        // the shop's cards drift at their own pace
        el.querySelectorAll<HTMLElement>("[data-drift]").forEach((n) => {
          const d = Number(n.dataset.drift);
          gsap.fromTo(n, { y: d }, { y: -d, ease: "none", scrollTrigger: { trigger: "#business", start: "top bottom", end: "bottom top", scrub: 0.8 } });
        });
      }

      // Flip the fixed navbar to dark glass while it floats over a dark section.
      el.querySelectorAll<HTMLElement>("[data-navdark]").forEach((n) => {
        ScrollTrigger.create({ trigger: n, start: "top 40", end: "bottom 40", toggleClass: { targets: "#reef-nav", className: "nav-dark" } });
      });

      const cursor = el.querySelector<HTMLElement>("#reef-cursor");
      if (cursor && fine && !reduce) {
        const xt = gsap.quickTo(cursor, "x", { duration: 0.4, ease: "power3" });
        const yt = gsap.quickTo(cursor, "y", { duration: 0.4, ease: "power3" });
        const move = (e: MouseEvent) => { cursor.style.opacity = "1"; xt(e.clientX); yt(e.clientY); };
        window.addEventListener("mousemove", move);
        el.querySelectorAll<HTMLElement>("a,button,[data-cursor]").forEach((n) => {
          n.addEventListener("mouseenter", () => { cursor.style.width = "46px"; cursor.style.height = "46px"; cursor.style.background = "rgba(10,132,255,.18)"; });
          n.addEventListener("mouseleave", () => { cursor.style.width = "11px"; cursor.style.height = "11px"; cursor.style.background = "#0A84FF"; });
        });
      }

      if (fine && !reduce) {
        el.querySelectorAll<HTMLElement>("[data-magnetic]").forEach((n) => {
          n.addEventListener("mousemove", (e) => {
            const r = n.getBoundingClientRect();
            gsap.to(n, { x: (e.clientX - r.left - r.width / 2) * 0.4, y: (e.clientY - r.top - r.height / 2) * 0.5, duration: 0.5, ease: "power3.out" });
          });
          n.addEventListener("mouseleave", () => gsap.to(n, { x: 0, y: 0, duration: 0.6, ease: "elastic.out(1,0.4)" }));
        });
      }
    }, root);
    return () => ctx.revert();
  }, []);

  return (
    <div ref={root} id="reef-root" style={{ position: "relative", minHeight: "100vh", background: "#EAE7DF", color: INK, fontFamily: "var(--font-expose),sans-serif", overflowX: "clip" }}>
      <style>{`
        @keyframes reefRise{from{transform:translateY(112%)}to{transform:translateY(0)}}
        @keyframes reefFade{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}
        @keyframes reefMq{from{transform:translateX(0)}to{transform:translateX(-50%)}}
        @keyframes reefPulse{0%,100%{opacity:.5}50%{opacity:1}}
        @keyframes reefBob{0%,100%{transform:translateY(0) rotate(var(--tilt,0deg))}50%{transform:translateY(-16px) rotate(calc(var(--tilt,0deg) + 5deg))}}
        @keyframes reefLift{from{opacity:0;transform:translateY(90px)}to{opacity:1;transform:translateY(0)}}
        @keyframes reefPop{from{opacity:0;transform:scale(.4)}to{opacity:1;transform:scale(1)}}
        .rl-inner{display:block;animation:reefRise 1.05s cubic-bezier(.22,1,.36,1) both}
        .rl-pulse{animation:reefPulse 1.6s ease-in-out infinite}
        .rl-coin{position:absolute;border-radius:50%;display:grid;place-items:center;box-shadow:0 18px 34px -14px rgba(8,40,90,.6),inset 0 0 0 3px rgba(255,255,255,.75);animation:reefPop .8s cubic-bezier(.22,1,.36,1) both}
        .rl-coin>*{animation:reefBob 6s ease-in-out infinite}
        .rl-note{position:absolute;display:flex;align-items:center;gap:10px;white-space:nowrap;background:#F6F5F1;border-radius:99px;padding:8px 18px 8px 8px;font-size:13.5px;line-height:1.2;box-shadow:0 20px 40px -18px rgba(21,21,26,.55);animation:reefPop .8s cubic-bezier(.22,1,.36,1) both}
        .rl-hero-phone{margin:0 clamp(40px,7vw,120px) -70px 0}
        .rl-hero-phone .rl-phone{zoom:1.16}
        @media (max-height:820px){.rl-hero-phone .rl-phone{zoom:1}}
        @media (max-width:1020px){
          .rl-hero-grid{grid-template-columns:1fr!important;align-items:start!important}
          .rl-hero-phone{justify-self:center;margin:0 0 -250px!important}
          .rl-hero-phone .rl-phone{zoom:1}
          .rl-hero-phone .rl-coin{left:auto!important;right:-9%!important;top:16%!important;zoom:.8}
          .rl-hero-phone .rl-coin:first-of-type{right:auto!important;left:-9%!important;top:5%!important}
          .rl-start{max-width:none!important}
        }
        @media (max-width:760px){.rl-hide-sm{display:none!important}}
        @media (max-width:980px){.rl-grid-prod{grid-template-columns:1fr!important}}
        #reef-root a{color:inherit;text-decoration:none}
        #reef-nav{transition:background .35s,border-color .35s}
        #reef-nav.nav-dark{background:rgba(9,14,21,.62)!important;border-bottom-color:rgba(234,231,223,.1)!important}
        #reef-nav.nav-dark .rl-navlinks{color:#A9AEB8!important}
        #reef-nav.nav-dark .rl-navbtn{background:#EAE7DF!important;color:#15151A!important}
        #reef-nav.nav-dark .rl-logo{filter:brightness(1.15)}
        #reef-root a.rl-navbtn,#reef-root a.rl-onink{color:#fff}
        #reef-root a.rl-onmint{color:#0D0F14}
        .rl-navlinks a{position:relative;padding:4px 0}
        .rl-navlinks a::after{content:"";position:absolute;left:0;right:0;bottom:0;height:1px;background:currentColor;transform:scaleX(0);transform-origin:left;transition:transform .3s cubic-bezier(.22,1,.36,1)}
        .rl-navlinks a:hover::after{transform:scaleX(1)}
        
        /* the wallet stage */
        .rl-stage-grid{display:grid;grid-template-columns:minmax(0,1.15fr) auto minmax(0,.85fr);align-items:center;gap:clamp(20px,4vw,64px)}
        .rl-stage-phone{position:relative;display:grid;place-items:center}
        .rl-screen{position:absolute;inset:0;display:flex;flex-direction:column;transition:opacity .5s ease,transform .7s cubic-bezier(.22,1,.36,1)}
        .rl-chap{transition:opacity .45s ease,transform .7s cubic-bezier(.22,1,.36,1)}
        .rl-glyphs span{position:absolute;left:50%;bottom:-.17em;white-space:nowrap;font-weight:900;font-size:min(27vw,46vh);line-height:.8;letter-spacing:-.05em;transition:opacity .6s ease,transform 1s cubic-bezier(.22,1,.36,1);pointer-events:none;user-select:none}
        .rl-dot{height:6px;border:0;border-radius:99px;padding:0;cursor:pointer;transition:width .4s cubic-bezier(.22,1,.36,1),background .3s;position:relative}
        .rl-dot::before{content:"";position:absolute;inset:-14px -3px}
        @media (max-height:780px){.rl-stage-phone .rl-phone{zoom:.84}}
        @media (max-height:660px){.rl-stage-phone .rl-phone{zoom:.7}}
        @media (max-width:1020px){
          .rl-stage-grid{grid-template-columns:1fr;grid-template-rows:auto 1fr;align-items:start;gap:18px;padding-bottom:0!important}
          .rl-stage-side{position:absolute;left:0;right:0;bottom:18px;display:flex;justify-content:center;z-index:5}
          .rl-stage-side>div:first-child{display:none!important}
          .rl-stage-side [role=tablist]{margin:0!important;background:rgba(234,231,223,.85);padding:10px 14px;border-radius:99px;backdrop-filter:blur(8px)}
          .rl-stage-phone{align-self:start}
          .rl-stage-phone .rl-phone{zoom:.86}
          .rl-chap-lead{max-width:none!important}
        }
        @media (max-width:1020px) and (max-height:760px){.rl-chap-lead{display:none}}

        .rl-tile{transition:transform .45s cubic-bezier(.22,1,.36,1)}
        .rl-tile:hover{transform:translateY(-4px)}
        .rl-pillar{transition:background .35s}
        .rl-pillar:hover{background:#F3F1EB!important}
        .rl-row{transition:background .25s,padding .35s cubic-bezier(.22,1,.36,1)}
        .rl-row:hover{background:rgba(234,231,223,.05);padding-left:14px!important}
        @media (prefers-reduced-motion:reduce){
          .rl-inner,.rl-coin,.rl-coin>*,.rl-pulse,.rl-note,.rl-hero-phone{animation:none!important}
          .rl-screen,.rl-chap,.rl-glyphs span,.rl-tile{transition:none!important}
        }
      `}</style>

      {/* noise */}
      <div style={{ position: "fixed", inset: 0, zIndex: 1, pointerEvents: "none", opacity: 0.5, mixBlendMode: "multiply", backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.32'/%3E%3C/svg%3E\")" }} />

      {/* custom cursor */}
      <div id="reef-cursor" className="rl-hide-sm" style={{ position: "fixed", top: 0, left: 0, width: 11, height: 11, borderRadius: "50%", background: "#0A84FF", zIndex: 9999, pointerEvents: "none", transform: "translate(-50%,-50%)", mixBlendMode: "multiply", transition: "width .25s cubic-bezier(.22,1,.36,1),height .25s cubic-bezier(.22,1,.36,1),background .25s", opacity: 0 }} />

      {/* NAV */}
      <nav id="reef-nav" style={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 200, display: "flex", alignItems: "center", justifyContent: "space-between", padding: `16px ${PAD}`, backdropFilter: "blur(14px)", background: "rgba(234,231,223,.62)", borderBottom: "1px solid rgba(21,21,26,.1)" }}>
        <a href="#reef-root" aria-label="ReeF, top of the page" style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="rl-logo" src="/reef-logo.png" alt="ReeF" width={91} height={26} style={{ height: 26, width: "auto", display: "block" }} />
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#FF7A45", display: "inline-block" }} />
        </a>
        <div className="rl-hide-sm rl-navlinks" style={{ display: "flex", gap: 30, fontFamily: MONO, fontSize: 11.5, letterSpacing: ".08em", textTransform: "uppercase", color: "#565660", transition: "color .35s" }}>
          <a href="#why">Why ReeF</a><a href="#wallet">The wallet</a><a href="#business">For business</a><a href="#arch">How it works</a>
        </div>
        <a data-magnetic href="#start" className="rl-navbtn" style={{ display: "flex", alignItems: "center", background: INK, fontWeight: 700, fontSize: 14, padding: "11px 20px", borderRadius: 100, transition: "background .35s,color .35s" }}>
          Open my wallet
        </a>
      </nav>

      {/* HERO: the headline and the way in on the left, the wallet itself on the right */}
      <header className="rl-hero" style={{ position: "relative", zIndex: 2, minHeight: "100vh", overflow: "hidden" }}>
        <div className="rl-hero-grid" style={{ maxWidth: 1480, margin: "0 auto", minHeight: "100vh", padding: `104px ${PAD} 0`, display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: "clamp(20px,4vw,70px)", alignItems: "end" }}>
          <div style={{ paddingBottom: "clamp(28px,5vh,56px)", alignSelf: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: "clamp(18px,3.4vh,34px)", fontFamily: MONO, fontSize: 11.5, letterSpacing: ".16em", textTransform: "uppercase", color: "#565660", animation: "reefFade 1s .2s both" }}>
              <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#0A84FF", animation: "reefPulse 2.4s infinite" }} />
              Wallet · shops · mini apps
            </div>
            <h1 style={{ margin: 0, fontWeight: 900, fontSize: "clamp(54px,min(9.6vw,19vh),168px)", lineHeight: 0.86, letterSpacing: "-.035em" }}>
              <span style={{ display: "block", overflow: "hidden", paddingBottom: ".07em" }}><span className="rl-inner" style={{ animationDelay: ".2s" }}>Your dollars,</span></span>
              <span style={{ display: "block", overflow: "hidden", paddingBottom: ".07em", marginTop: "-.07em" }}><span className="rl-inner" style={{ animationDelay: ".32s" }}>on <span style={{ color: "#0A84FF" }}>Sui.</span></span></span>
            </h1>
            <p style={{ margin: "clamp(16px,3vh,30px) 0 0", maxWidth: 500, fontSize: "clamp(16px,1.4vw,19px)", lineHeight: 1.5, color: "#3a3a42", animation: "reefFade 1s .55s both" }}>
              ReeF is a dollar wallet for your phone. Hold USDC and USDSUI, send them with a $0 network fee, and cash out to naira. It opens with your fingerprint, so there is no seed phrase to lose.
            </p>
            {/* The way in. It keeps the app's own colours, so it follows light and dark. */}
            <div id="start" className="rl-start border border-[color:var(--glass-border)] bg-surface text-ink" style={{ marginTop: "clamp(18px,3.2vh,32px)", maxWidth: 500, borderRadius: 28, padding: "clamp(18px,2vw,26px)", boxShadow: "0 30px 60px -30px rgba(21,21,26,.45)", scrollMarginTop: 96, animation: "reefFade 1s .7s both" }}>
              <p className="text-ink-faint" style={{ margin: "0 0 12px", fontFamily: MONO, fontSize: 11, letterSpacing: ".14em", textTransform: "uppercase" }}>Start here</p>
              <PasskeySignIn size="lg" />
            </div>
          </div>

          <div className="rl-hero-phone" style={{ position: "relative", alignSelf: "end", animation: "reefLift 1.3s .35s cubic-bezier(.22,1,.36,1) both" }}>
            <Phone><HomeScreen /></Phone>
            {/* what the wallet holds, and what it just did */}
            <span aria-hidden className="rl-coin" style={{ left: "-21%", top: "7%", width: 84, height: 84, background: "#fff", animationDelay: "1s" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/usdc.png" alt="" style={{ width: "100%", height: "100%", borderRadius: "50%", ["--tilt" as string]: "-8deg" }} />
            </span>
            <span aria-hidden className="rl-coin" style={{ right: "-17%", top: "30%", width: 66, height: 66, background: "#16c784", animationDelay: "1.15s" }}>
              <b style={{ color: "#04240f", fontSize: 30, fontWeight: 900, animationDelay: "-2s", ["--tilt" as string]: "8deg" }}>₦</b>
            </span>
            <span aria-hidden className="rl-coin rl-hide-sm" style={{ left: "-13%", bottom: "24%", width: 54, height: 54, background: "#fff", animationDelay: "1.3s" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/sui.png" alt="" style={{ width: "100%", height: "100%", borderRadius: "50%", animationDelay: "-4s", ["--tilt" as string]: "10deg" }} />
            </span>
            <div aria-hidden className="rl-note rl-hide-sm" style={{ left: "-44%", top: "40%", animationDelay: "1.5s" }}>
              <span style={{ width: 34, height: 34, borderRadius: "50%", background: "#16c784", color: "#fff", display: "grid", placeItems: "center" }}><Icon name="down" size={16} width={2.6} /></span>
              <span><b style={{ display: "block" }}>+$20.00 USDC</b><span style={{ color: "#62626c" }}>from tunde.sui</span></span>
            </div>
          </div>
        </div>
      </header>

      {/* TICKER */}
      <section data-navdark aria-label="What ReeF does" style={{ position: "relative", zIndex: 2, background: INK, color: "#EAE7DF", overflow: "hidden", padding: "15px 0" }}>
        <div style={{ display: "flex", width: "max-content", animation: "reefMq 36s linear infinite" }}>
          {tickerLoop.map((t, i) => (
            <div key={i} aria-hidden={i >= TICKERS.length} style={{ display: "flex", alignItems: "center", gap: 14, padding: "0 30px", borderRight: "1px solid rgba(234,231,223,.14)", fontFamily: MONO, fontSize: 13, letterSpacing: ".06em", textTransform: "uppercase", whiteSpace: "nowrap" }}>
              <span style={{ width: 6, height: 6, borderRadius: "50%", background: i % 2 ? "#FF8A5B" : "#7CFCD8" }} />
              <span style={{ fontWeight: 700 }}>{t}</span>
            </div>
          ))}
        </div>
      </section>

      {/* THE STATEMENT */}
      <section id="why" style={{ position: "relative", zIndex: 2, minHeight: "92vh", display: "flex", flexDirection: "column", justifyContent: "center", padding: `clamp(80px,13vh,150px) ${PAD}`, maxWidth: 1480, margin: "0 auto", scrollMarginTop: 40 }}>
        <Eyebrow n="01">Why ReeF</Eyebrow>
        <h2 style={{ margin: 0, fontWeight: 700, fontSize: "clamp(34px,6.2vw,104px)", lineHeight: 1, letterSpacing: "-.03em", maxWidth: 1380 }}>
          {STATEMENT.map((s, i) => (
            <span key={i} className="rl-word" style={{ color: s.c }}>{s.w} </span>
          ))}
        </h2>
      </section>

      <Stage />

      {/* FOR BUSINESS */}
      <section id="business" data-navdark style={{ position: "relative", zIndex: 2, background: "#0B0D12", color: "#EAE7DF", overflow: "hidden" }}>
        <div aria-hidden style={{ position: "absolute", inset: 0, background: "radial-gradient(60% 70% at 88% 18%,rgba(10,132,255,.42),transparent 62%),radial-gradient(46% 60% at 58% 104%,rgba(24,194,194,.3),transparent 64%)" }} />
        <div className="rl-grid-prod" style={{ position: "relative", maxWidth: 1480, margin: "0 auto", padding: `clamp(80px,13vh,150px) ${PAD}`, display: "grid", gridTemplateColumns: "1fr 1.05fr", gap: "clamp(34px,5vw,80px)", alignItems: "center" }}>
          <div>
            <Eyebrow n="03" light>For business</Eyebrow>
            <h2 data-reveal style={{ margin: 0, fontWeight: 900, fontSize: "clamp(40px,6.4vw,104px)", lineHeight: 0.9, letterSpacing: "-.035em" }}>
              Your shop takes <span style={{ color: "#7CFCD8" }}>dollars.</span>
            </h2>
            <p style={{ margin: "clamp(20px,3.4vh,34px) 0 0", maxWidth: 520, fontSize: "clamp(16px,1.4vw,19px)", lineHeight: 1.5, color: "#B5B8C0" }}>
              Open a shop page with your prices, or ask for an exact amount with a link or a QR code. Customers pay from their ReeF wallet and the dollars land in yours, with nobody holding them in between.
            </p>
            <div style={{ marginTop: "clamp(26px,4.4vh,46px)", borderTop: "1px solid rgba(234,231,223,.2)" }}>
              {[
                ["A page for your shop", "intodreef.xyz/shop/your-name"],
                ["Paid means paid", "Marked only once it is on Sui"],
                ["Refunds", "From your sales list, to the payer"],
                ["Naira when you want it", "Cash out your takings to your bank"],
              ].map(([t, d]) => (
                <div key={t} className="rl-row" style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "4px 20px", padding: "15px 4px", borderBottom: "1px solid rgba(234,231,223,.12)" }}>
                  <span style={{ fontSize: "clamp(16px,1.5vw,20px)", fontWeight: 700 }}>{t}</span>
                  <span style={{ fontFamily: MONO, fontSize: 12.5, color: FAINT, alignSelf: "center" }}>{d}</span>
                </div>
              ))}
            </div>
            <a data-magnetic className="rl-onmint" href="#start" style={{ display: "inline-flex", alignItems: "center", gap: 10, marginTop: "clamp(26px,4.4vh,44px)", background: "#7CFCD8", fontWeight: 700, fontSize: 16, padding: "15px 26px", borderRadius: 100, boxShadow: "0 14px 34px -12px rgba(124,252,216,.5)" }}>
              Open a shop <Icon name="arrow" size={17} />
            </a>
          </div>
          <div className="rl-shop">
            <div data-drift="46" style={{ gridArea: "a" }}><ShopCard /></div>
            <div data-drift="-34" style={{ gridArea: "b", justifySelf: "end" }}><Till /></div>
            <div data-drift="18" className="rl-hide-sm" style={{ gridArea: "c" }}><SalesCard /></div>
          </div>
        </div>
        <style>{`
          .rl-shop{display:grid;grid-template-columns:minmax(0,340px) 250px;grid-template-areas:"a b" "c b";gap:22px;align-items:center;justify-content:center}
          @media (max-width:760px){.rl-shop{grid-template-columns:1fr;grid-template-areas:"a" "b";justify-items:center}.rl-shop>div{justify-self:center!important}}
        `}</style>
      </section>

      {/* SAFETY */}
      <section id="safe" style={{ position: "relative", zIndex: 2, padding: `clamp(80px,13vh,150px) ${PAD}`, maxWidth: 1480, margin: "0 auto" }}>
        <Eyebrow n="04">Safety</Eyebrow>
        <h2 data-reveal style={{ margin: 0, fontWeight: 900, fontSize: "clamp(40px,6.4vw,104px)", lineHeight: 0.9, letterSpacing: "-.035em", maxWidth: 1100 }}>
          Only you can move <span style={{ color: FAINT }}>your money.</span>
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 1, marginTop: "clamp(44px,7vh,84px)", background: "rgba(21,21,26,.14)", border: "1px solid rgba(21,21,26,.14)", borderRadius: 4, overflow: "hidden" }}>
          {PILLARS.map((p) => (
            <div key={p.t} className="rl-pillar" style={{ background: "#EAE7DF", padding: "clamp(28px,3vw,42px)", display: "flex", flexDirection: "column", gap: 18, minHeight: 340 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ width: 62, height: 62, borderRadius: "50%", background: p.color, color: p.fg, display: "grid", placeItems: "center" }}><Icon name={p.icon} size={26} /></span>
                <span style={{ fontFamily: MONO, fontSize: 10.5, letterSpacing: ".14em", textTransform: "uppercase", color: "#565660", border: "1px solid rgba(21,21,26,.2)", padding: "5px 9px", borderRadius: 100 }}>{p.tag}</span>
              </div>
              <h3 style={{ margin: "auto 0 0", fontWeight: 700, fontSize: "clamp(22px,2vw,28px)", letterSpacing: "-.02em" }}>{p.t}</h3>
              <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55, color: "#3a3a42" }}>{p.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ARCHITECTURE */}
      <section id="arch" data-navdark style={{ position: "relative", zIndex: 2, background: INK, color: "#EAE7DF", padding: `clamp(80px,13vh,150px) ${PAD}` }}>
        <div style={{ maxWidth: 1480, margin: "0 auto" }}>
          <Eyebrow n="05" light>How it works</Eyebrow>
          <h2 data-reveal style={{ margin: "0 0 clamp(40px,6vh,72px)", fontWeight: 700, fontSize: "clamp(28px,4.2vw,60px)", lineHeight: 1.04, letterSpacing: "-.025em", maxWidth: 1000 }}>
            Your balance is not a number in our database. <span style={{ color: "#7CFCD8" }}>Each part runs on Sui</span>, where anyone can check it.
          </h2>
          <div style={{ borderTop: "1px solid rgba(234,231,223,.22)" }}>
            <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1.4fr .6fr", gap: 20, padding: "14px 4px", fontFamily: MONO, fontSize: 10.5, letterSpacing: ".12em", textTransform: "uppercase", color: FAINT, borderBottom: "1px solid rgba(234,231,223,.22)" }}>
              <span>What you do</span><span className="rl-hide-sm">What runs it</span><span style={{ textAlign: "right" }}>Status</span>
            </div>
            {PRIMITIVES.map((row) => {
              const sc: { color: string; border: string } = STATUS_COLORS[row.status] ?? { color: "#9A9AA6", border: "rgba(154,154,166,.45)" };
              return (
                <div key={row.cap} className="rl-row" style={{ display: "grid", gridTemplateColumns: "1.4fr 1.4fr .6fr", gap: 20, padding: "18px 4px", borderBottom: "1px solid rgba(234,231,223,.12)", alignItems: "center" }}>
                  <span style={{ fontSize: "clamp(15px,1.5vw,19px)", fontWeight: 500 }}>{row.cap}</span>
                  <span className="rl-hide-sm" style={{ fontFamily: MONO, fontSize: 13, color: FAINT }}>{row.prim}</span>
                  <span style={{ textAlign: "right" }}>
                    <span style={{ fontFamily: MONO, fontSize: 11, letterSpacing: ".06em", textTransform: "uppercase", color: sc.color, border: `1px solid ${sc.border}`, padding: "4px 10px", borderRadius: 100, display: "inline-block" }}>{row.status}</span>
                  </span>
                </div>
              );
            })}
          </div>
          <p style={{ margin: "clamp(24px,4vh,40px) 0 0", fontFamily: MONO, fontSize: 12, lineHeight: 1.7, color: FAINT, maxWidth: 640 }}>
            Live runs on Sui mainnet with real money. Preview runs on Sui testnet and may be reset. Planned isn&rsquo;t built yet.
          </p>
        </div>
      </section>

      {/* ALSO IN REEF */}
      <section id="more" style={{ position: "relative", zIndex: 2, padding: `clamp(80px,13vh,150px) ${PAD}`, maxWidth: 1480, margin: "0 auto" }}>
        <Eyebrow n="06">Also in ReeF</Eyebrow>
        <div className="rl-grid-prod" style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: "clamp(18px,2.2vw,30px)", alignItems: "stretch" }}>
          {/* the feed, as it looks on the web */}
          <div className="rl-tile" style={{ background: "#F6F5F1", border: "1px solid rgba(21,21,26,.12)", borderRadius: 22, overflow: "hidden", boxShadow: "0 30px 60px -34px rgba(21,21,26,.4)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "14px 18px", borderBottom: "1px solid rgba(21,21,26,.09)" }}>
              {["#FF7A45", "#FFD166", "#18C2C2"].map((c) => <span key={c} style={{ width: 11, height: 11, borderRadius: "50%", background: c }} />)}
              <span style={{ marginLeft: 14, fontFamily: MONO, fontSize: 11, color: "#77777f" }}>intodreef.xyz / feed · preview</span>
            </div>
            <div style={{ padding: "22px 22px 6px" }}>
              <h3 style={{ margin: 0, fontWeight: 900, fontSize: "clamp(24px,2.6vw,38px)", letterSpacing: "-.03em", lineHeight: 1 }}>A feed with the same account</h3>
              <p style={{ margin: "10px 0 0", maxWidth: 520, fontSize: 15, lineHeight: 1.55, color: "#3a3a42" }}>Post, follow and like. It is a preview on Sui testnet: posts may be reset, and it never touches your money.</p>
            </div>
            <div aria-hidden>
              {POSTS.map((post) => (
                <div key={post.handle} style={{ padding: "16px 22px", borderTop: "1px solid rgba(21,21,26,.07)", display: "flex", gap: 13 }}>
                  <span style={{ width: 42, height: 42, borderRadius: "50%", background: post.av, flexShrink: 0 }} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 14.5 }}>
                      <span style={{ fontWeight: 700 }}>{post.name}</span>
                      <span style={{ color: "#77777f", fontFamily: MONO, fontSize: 12 }}>@{post.handle} · {post.time}</span>
                    </div>
                    <p style={{ margin: "5px 0 9px", fontSize: 14.5, lineHeight: 1.5, color: "#26262c" }}>{post.text}</p>
                    <div style={{ display: "flex", gap: 22, fontFamily: MONO, fontSize: 11.5, color: "#77777f" }}>
                      <span>{post.replies} replies</span><span>{post.reposts} reposts</span><span style={{ color: "#0A84FF" }}>{post.likes} likes</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: "grid", gap: "clamp(18px,2.2vw,30px)" }}>
            <div className="rl-tile" style={{ borderRadius: 22, padding: "clamp(22px,2.4vw,32px)", background: "#FFD166", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 26 }}>
              <span style={{ width: 52, height: 52, borderRadius: 16, background: INK, color: "#FFD166", display: "grid", placeItems: "center" }}><Icon name="apps" size={23} /></span>
              <div>
                <h3 style={{ margin: 0, fontWeight: 900, fontSize: "clamp(22px,2.2vw,30px)", letterSpacing: "-.025em", lineHeight: 1.02 }}>Sui apps open inside ReeF</h3>
                <p style={{ margin: "10px 0 0", fontSize: 15, lineHeight: 1.55, color: "#3a3320" }}>Mini apps use the wallet you already have. Anyone can build one: it is a web page and one small file.</p>
              </div>
            </div>
            <div className="rl-tile" style={{ borderRadius: 22, padding: "clamp(22px,2.4vw,32px)", background: INK, color: "#EAE7DF", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 26 }}>
              <div style={{ fontFamily: MONO, fontSize: 11, letterSpacing: ".1em", textTransform: "uppercase", color: FAINT }}>ReeF for Android{ANDROID ? ` · ${ANDROID.version}` : ""}</div>
              <div>
                <h3 style={{ margin: 0, fontWeight: 900, fontSize: "clamp(22px,2.2vw,30px)", letterSpacing: "-.025em", lineHeight: 1.02 }}>The same wallet, as an app</h3>
                <p style={{ margin: "10px 0 0", fontSize: 15, lineHeight: 1.55, color: "#B5B8C0" }}>Opened by the same passkey. It isn&rsquo;t in the Play Store yet, so it installs from a file.</p>
                {ANDROID ? (
                  <a data-magnetic className="rl-onmint" href={ANDROID.url} style={{ display: "inline-flex", alignItems: "center", gap: 9, marginTop: 18, background: "#EAE7DF", fontWeight: 700, fontSize: 14, padding: "12px 19px", borderRadius: 100 }}>
                    <Icon name="down" size={16} /> Download for Android
                  </a>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FOOTER: the way in again, then the wordmark cut off at the bottom, sinking into a coral seabed */}
      <footer data-navdark style={{ position: "relative", zIndex: 2, background: "linear-gradient(180deg,#07090D 0%,#0A1420 55%,#06202F 100%)", color: "#EAE7DF", overflow: "hidden" }}>
        <div style={{ position: "relative", zIndex: 3, maxWidth: 1480, margin: "0 auto", padding: `clamp(70px,11vh,130px) ${PAD} 0` }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: 40 }}>
            <div style={{ maxWidth: 900 }}>
              <p data-reveal style={{ margin: 0, fontWeight: 900, fontSize: "clamp(44px,8vw,132px)", lineHeight: 0.88, letterSpacing: "-.035em" }}>
                A dollar wallet, <span style={{ color: "#4DA2FF" }}>in a minute.</span>
              </p>
              <a data-magnetic className="rl-onink" href="#start" style={{ display: "inline-flex", alignItems: "center", gap: 10, marginTop: "clamp(26px,4.4vh,44px)", background: "#0A84FF", fontWeight: 700, fontSize: 17, padding: "17px 30px", borderRadius: 100, boxShadow: "0 12px 30px -10px rgba(10,132,255,.55)" }}>
                Create my wallet <Icon name="arrow" size={18} />
              </a>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, fontWeight: 700, fontSize: "clamp(17px,1.6vw,21px)", letterSpacing: "-.01em" }}>
              <a href="#why">Why ReeF</a>
              <a href="#wallet">The wallet</a>
              <a href="#business">For business</a>
              <a href="#arch">How it works</a>
              <a href="https://t.me/+hAmVJ0G74TA1MWVk" target="_blank" rel="noopener noreferrer" style={{ display: "flex", alignItems: "center", gap: 9, color: "#4DA2FF" }}>
                <Icon name="send" size={18} />
                Telegram
              </a>
            </div>
          </div>
          <div style={{ marginTop: "clamp(34px,6vh,60px)", display: "flex", flexWrap: "wrap", gap: 18, justifyContent: "space-between", fontFamily: MONO, fontSize: 11, letterSpacing: ".08em", textTransform: "uppercase", color: "rgba(234,231,223,.55)" }}>
            <span>2026 © ReeF (ex ATLANTIS) · built on Sui</span>
            <span>Screens on this page show example amounts</span>
          </div>
        </div>
        <div style={{ position: "relative", overflow: "hidden", marginTop: "clamp(10px,3vh,36px)" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/reef-wordmark.webp" alt="" aria-hidden width={1536} height={1024} style={{ display: "block", width: "100%", height: "auto", marginTop: "-9%", marginBottom: "-16%", mixBlendMode: "screen", WebkitMaskImage: "linear-gradient(180deg,transparent 0,#000 22%,#000 100%)", maskImage: "linear-gradient(180deg,transparent 0,#000 22%,#000 100%)" }} />
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/reef-bed.webp" alt="" aria-hidden style={{ display: "block", width: "100%" }} />
          </div>
        </div>
      </footer>
    </div>
  );
}
