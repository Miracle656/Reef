"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { appRelease } from "@/lib/app-release";
import { PasskeySignIn } from "./passkey-sign-in";

/**
 * The page people see before they have a wallet.
 *
 * Every picture on it is one of the app's own screens, drawn here in HTML with
 * example amounts, so the page shows the product and never a stand-in for it.
 * The page keeps one light look whatever the app's theme is; only the sign-in
 * card follows the theme, because it is the app's own component.
 */

const MONO = "var(--font-space-mono), ui-monospace, monospace";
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
        {children}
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

// ── page furniture ───────────────────────────────────────────────────────────
function Ticks({ items, tone }: { items: string[]; tone: string }) {
  return (
    <ul className="mt-7 space-y-3">
      {items.map((t) => (
        <li key={t} className="flex items-start gap-3 text-[16px] leading-snug">
          <span className="mt-0.5 grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full text-white" style={{ background: tone }}><Icon name="check" size={12} width={3.2} /></span>
          {t}
        </li>
      ))}
    </ul>
  );
}

function Kicker({ children, tone }: { children: React.ReactNode; tone: string }) {
  return <p className="text-[15px] font-bold" style={{ color: tone }}>{children}</p>;
}

const H2 = "mt-3 text-[clamp(34px,4.6vw,62px)] font-black leading-[.98] tracking-[-.035em]";
const LEAD = "mt-5 max-w-[30em] text-[clamp(16px,1.35vw,18.5px)] leading-[1.5] text-[#4a4a54]";
const WRAP = "mx-auto w-full max-w-[1240px] px-[clamp(18px,4vw,48px)]";

/** One feature: a tinted panel holding the phone, and the words beside it. */
function Feature({ id, flip, panel, kicker, tone, title, lead, ticks, children }: {
  id: string; flip?: boolean; panel: string; kicker: string; tone: string; title: React.ReactNode; lead: string; ticks: string[]; children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20 py-[clamp(44px,7vh,80px)]">
      <div className={`${WRAP} grid items-center gap-[clamp(28px,5vw,80px)] lg:grid-cols-2`}>
        <div className={`rl-panel relative flex h-[clamp(440px,62vh,580px)] items-start justify-center overflow-hidden rounded-[40px] pt-12 ${flip ? "lg:order-2" : ""}`} style={{ background: panel }}>
          {children}
        </div>
        <div>
          <Kicker tone={tone}>{kicker}</Kicker>
          <h2 className={H2}>{title}</h2>
          <p className={LEAD}>{lead}</p>
          <Ticks items={ticks} tone={tone} />
        </div>
      </div>
    </section>
  );
}

const RUNS = [
  { cap: "Your account", prim: "Passkey signatures (secp256r1)", status: "Live" },
  { cap: "Sending dollars", prim: "Gasless stablecoin transfers", status: "Live" },
  { cap: "Naira cash-out", prim: "Linq offramp, paid to your bank", status: "Live" },
  { cap: "SUI to dollars", prim: "DeepBook v3 public pool", status: "Live" },
  { cap: "Earn", prim: "NAVI lending", status: "Live" },
  { cap: "Shops and payment links", prim: "Orders checked against the Sui transaction", status: "Live" },
  { cap: "Mini apps", prim: "Open manifest and SDK, ReeF as the wallet", status: "Live" },
  { cap: "Profiles, posts and follows", prim: "Sui Move objects you own, on testnet", status: "Preview" },
  { cap: "Messages and tips", prim: "Sui Messaging SDK and Seal", status: "Planned" },
];
const STATUS_TONE: Record<string, string> = { Live: "bg-[#16c784]/18 text-[#0b7a50]", Preview: "bg-[#FFD166]/45 text-[#7a5a00]", Planned: "bg-[#15151A]/8 text-[#62626c]" };

export function Landing() {
  // The bar turns solid once the page has moved, so it never sits see-through over a picture.
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    const on = () => setMoved(window.scrollY > 12);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  return (
    <div id="reef-root" className="relative min-h-screen overflow-x-clip bg-[#EAE7DF] text-[#15151A]" style={{ fontFamily: "var(--font-expose),sans-serif" }}>
      <style>{`
        @keyframes rlUp{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:none}}
        @keyframes rlPop{from{opacity:0;transform:translateY(14px) scale(.94)}to{opacity:1;transform:none}}
        @keyframes rlPulse{0%,100%{opacity:.45}50%{opacity:1}}
        .rl-in{animation:rlUp .9s cubic-bezier(.22,1,.36,1) both}
        .rl-pop{animation:rlPop .7s cubic-bezier(.22,1,.36,1) both}
        .rl-pulse{animation:rlPulse 1.6s ease-in-out infinite}
        #reef-root a{color:inherit;text-decoration:none}
        .rl-btn{transition:transform .2s cubic-bezier(.22,1,.36,1),box-shadow .2s,background .2s}
        .rl-btn:hover{transform:translateY(-2px)}
        .rl-btn:active{transform:translateY(0) scale(.98)}
        .rl-link{background:linear-gradient(currentColor,currentColor) 0 100%/0 1.5px no-repeat;transition:background-size .25s}
        .rl-link:hover{background-size:100% 1.5px}
        .rl-phone,.rl-card,.rl-tile{transition:transform .45s cubic-bezier(.22,1,.36,1)}
        .rl-panel:hover .rl-phone{transform:translateY(-8px)}
        .rl-tile:hover{transform:translateY(-3px)}
        @media (prefers-reduced-motion:reduce){.rl-in,.rl-pop,.rl-pulse{animation:none}.rl-phone,.rl-card,.rl-tile,.rl-btn{transition:none}}
      `}</style>

      {/* NAV */}
      <nav className={`fixed inset-x-0 top-0 z-50 transition-[background,box-shadow] duration-300 ${moved ? "bg-[#EAE7DF]/88 shadow-[0_1px_0_rgba(21,21,26,.1)] backdrop-blur-xl" : ""}`}>
        <div className={`${WRAP} flex h-[68px] items-center justify-between`}>
          <a href="#reef-root" aria-label="ReeF, top of the page">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/reef-logo.png" alt="ReeF" width={91} height={26} className="block h-[26px] w-auto" />
          </a>
          <div className="hidden items-center gap-1 rounded-full bg-[#F6F5F1] p-1 text-[14.5px] font-bold shadow-[0_8px_24px_-16px_rgba(21,21,26,.5)] md:flex">
            {[["#send", "Send"], ["#cash-out", "Cash out"], ["#business", "For business"], ["#how", "How it works"]].map(([href, label]) => (
              <a key={href} href={href} className="rounded-full px-4 py-2 transition-colors hover:bg-[#E4E0D6]">{label}</a>
            ))}
          </div>
          <a href="#start" className="rl-btn rounded-full bg-[#15151A] px-5 py-2.5 text-[14.5px] font-bold !text-white">Open my wallet</a>
        </div>
      </nav>

      {/* HERO */}
      <header className="relative pt-[68px]">
        <div className={`${WRAP} grid min-h-[calc(100svh-68px)] items-center gap-10 pb-10 pt-6 lg:grid-cols-[1.08fr_.92fr]`}>
          <div>
            <h1 className="text-[clamp(54px,8.4vw,128px)] font-black leading-[.88] tracking-[-.04em]">
              <span className="rl-in block" style={{ animationDelay: ".05s" }}>Your dollars,</span>
              <span className="rl-in block" style={{ animationDelay: ".15s" }}>on <span className="text-[#0A84FF]">Sui.</span></span>
            </h1>
            <p className="rl-in mt-7 max-w-[31em] text-[clamp(16px,1.4vw,19px)] leading-[1.5] text-[#3a3a42]" style={{ animationDelay: ".28s" }}>
              ReeF is a dollar wallet for your phone. Hold USDC and USDSUI, send them with a $0 network fee, and cash out to naira. It opens with your fingerprint, so there is no seed phrase to lose.
            </p>
            <div id="start" className="rl-in mt-8 max-w-[500px] scroll-mt-24 rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-[clamp(18px,2vw,24px)] text-ink shadow-[0_30px_60px_-34px_rgba(21,21,26,.45)]" style={{ animationDelay: ".4s" }}>
              <PasskeySignIn size="lg" />
            </div>
          </div>

          <div className="rl-panel relative mx-auto flex h-[430px] w-full max-w-[520px] sm:h-[clamp(520px,76vh,680px)] items-end justify-center overflow-hidden rounded-[44px] bg-[linear-gradient(160deg,#9BF3DE_0%,#3FCFD0_34%,#0A84FF_82%)] lg:mx-0 lg:ml-auto">
            <span aria-hidden className="absolute -right-24 -top-24 h-72 w-72 rounded-full border border-white/40" />
            <span aria-hidden className="absolute -right-10 -top-10 h-44 w-44 rounded-full border border-white/40" />
            <Phone className="rl-in -mb-[230px] sm:-mb-16">
              <HomeScreen />
            </Phone>
            <div aria-hidden className="rl-pop absolute left-4 top-[18%] flex items-center gap-2.5 rounded-full bg-[#F6F5F1] py-2 pl-2 pr-4 shadow-[0_18px_36px_-18px_rgba(21,21,26,.55)] sm:left-6" style={{ animationDelay: ".9s" }}>
              <span className="grid h-8 w-8 place-items-center rounded-full bg-[#16c784] text-white"><Icon name="down" size={15} width={2.6} /></span>
              <span className="text-[13px] leading-tight"><b className="block">+$20.00 USDC</b><span className="text-[#62626c]">from tunde.sui</span></span>
            </div>
            <div aria-hidden className="rl-pop absolute bottom-[16%] right-4 flex items-center gap-2.5 rounded-full bg-[#F6F5F1] py-2 pl-2 pr-4 shadow-[0_18px_36px_-18px_rgba(21,21,26,.55)] sm:right-6" style={{ animationDelay: "1.15s" }}>
              <span className="grid h-8 w-8 place-items-center rounded-full bg-[#FFD166]"><Icon name="bank" size={15} /></span>
              <span className="text-[13px] leading-tight"><b className="block">Cashed out</b><span className="text-[#62626c]">Naira, to your bank</span></span>
            </div>
          </div>
        </div>
      </header>

      {/* SEND */}
      <Feature
        id="send" panel="#CFEDE8" tone="#0E9E9E" kicker="Send"
        title={<>Send dollars with a $0 network fee.</>}
        lead="Type an address or a .sui name, or scan a code. You never need to buy SUI first just to move your money."
        ticks={["USDC and USDSUI both send with no network fee", "The amount and the receiver are shown before you confirm", "It arrives in seconds"]}
      >
        <Phone><SendScreen /></Phone>
      </Feature>

      {/* CASH OUT */}
      <Feature
        id="cash-out" flip panel="#F8DCCD" tone="#E2602B" kicker="Cash out"
        title={<>Turn dollars into naira in your bank account.</>}
        lead="Pick your Nigerian bank, type the amount, and the naira is paid to your account. You see the rate and what you will get before you confirm."
        ticks={["Paid straight to your own bank account", "The rate is shown before you confirm", "Each step is tracked until the money lands"]}
      >
        <Phone><CashScreen /></Phone>
      </Feature>

      {/* EARN AND SWAP */}
      <section id="earn" className="scroll-mt-20 py-[clamp(44px,7vh,80px)]">
        <div className={WRAP}>
          <Kicker tone="#0A84FF">Earn and swap</Kicker>
          <h2 className={`${H2} max-w-[15em]`}>Dollars that work, and SUI that turns into dollars.</h2>
          <div className="mt-10 grid gap-5 lg:grid-cols-2">
            <div className="rl-tile flex min-h-[380px] flex-col justify-between overflow-hidden rounded-[36px] bg-[#FFE9AE] p-[clamp(22px,3vw,38px)]">
              <div>
                <h3 className="text-[clamp(22px,2.2vw,30px)] font-black tracking-[-.025em]">Earn on dollars you aren&rsquo;t spending</h3>
                <p className="mt-2.5 max-w-[26em] text-[15.5px] leading-[1.5] text-[#4a4a54]">Lend them on NAVI for a rate that moves, and take them back whenever you like.</p>
              </div>
              <div aria-hidden className="mt-8 rounded-[24px] bg-[#F6F5F1] p-4">
                <div className="flex items-center gap-3">
                  <Coin src="/usdc.png" size={38} />
                  <div className="flex-1"><p className="text-[14px] font-bold">USD Coin, lent on NAVI</p><p className="text-[12px] text-[#62626c]">Earning now</p></div>
                  <p className="text-[20px] font-black tracking-[-.02em]">$120.00</p>
                </div>
                <div className="mt-3.5 grid grid-cols-2 gap-2 text-center text-[13px] font-bold">
                  <span className="rounded-full bg-[#15151A] py-2.5 text-white">Add dollars</span>
                  <span className="rounded-full bg-[#E4E0D6] py-2.5">Take them back</span>
                </div>
              </div>
            </div>
            <div className="rl-tile flex min-h-[380px] flex-col justify-between overflow-hidden rounded-[36px] bg-[#CFE4FF] p-[clamp(22px,3vw,38px)]">
              <div>
                <h3 className="text-[clamp(22px,2.2vw,30px)] font-black tracking-[-.025em]">Swap SUI to dollars in the wallet</h3>
                <p className="mt-2.5 max-w-[26em] text-[15.5px] leading-[1.5] text-[#4a4a54]">Paid in SUI? Swap it to USDC against DeepBook. ReeF adds no fee of its own.</p>
              </div>
              <div aria-hidden className="relative mt-8 space-y-2">
                <div className="flex items-center gap-3 rounded-[22px] bg-[#F6F5F1] p-4"><Coin src="/sui.png" size={38} /><div className="flex-1"><p className="text-[12px] text-[#62626c]">You pay</p><p className="text-[14px] font-bold">SUI</p></div><p className="text-[20px] font-black tracking-[-.02em]">25</p></div>
                <span className="absolute left-1/2 top-1/2 grid h-10 w-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[#18C2C2] text-[#15151A] ring-4 ring-[#CFE4FF]"><Icon name="swap" size={17} /></span>
                <div className="flex items-center gap-3 rounded-[22px] bg-[#F6F5F1] p-4"><Coin src="/usdc.png" size={38} /><div className="flex-1"><p className="text-[12px] text-[#62626c]">You get</p><p className="text-[14px] font-bold">USDC</p></div><p className="text-[13px] font-bold text-[#62626c]">shown before you confirm</p></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FOR BUSINESS */}
      <section id="business" className="scroll-mt-0 bg-[#0D0F14] py-[clamp(64px,10vh,120px)] text-[#EAE7DF]">
        <div className={`${WRAP} grid items-center gap-[clamp(32px,5vw,72px)] lg:grid-cols-[.9fr_1.1fr]`}>
          <div>
            <Kicker tone="#7CFCD8">For business</Kicker>
            <h2 className={H2}>Take dollar payments at your shop.</h2>
            <p className={`${LEAD} !text-[#B5B8C0]`}>
              Open a shop page with your prices, or ask for an exact amount with a link or a QR code. Customers pay from their ReeF wallet and the dollars land in yours, with nobody holding them in between.
            </p>
            <ul className="mt-8 grid gap-x-8 gap-y-5 sm:grid-cols-2">
              {[
                { i: "shop" as const, t: "A page for your shop", d: "Your prices at intodreef.xyz/shop/your-name." },
                { i: "check" as const, t: "Paid means paid", d: "A sale is marked Paid only once it is on Sui." },
                { i: "back" as const, t: "Refunds from the sales list", d: "Send a sale back to the customer who paid it." },
                { i: "bank" as const, t: "Naira when you want it", d: "Cash out your takings to your bank account." },
              ].map((f) => (
                <li key={f.t} className="flex gap-3.5">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#EAE7DF]/10 text-[#7CFCD8]"><Icon name={f.i} size={19} /></span>
                  <span><b className="block text-[16px]">{f.t}</b><span className="text-[14.5px] leading-snug text-[#B5B8C0]">{f.d}</span></span>
                </li>
              ))}
            </ul>
            <a href="#start" className="rl-btn mt-10 inline-flex items-center gap-2 rounded-full bg-[#7CFCD8] px-6 py-3.5 text-[15.5px] font-bold !text-[#0D0F14]">Open a shop <Icon name="arrow" size={17} /></a>
          </div>
          <div className="relative flex flex-wrap items-center justify-center gap-5 rounded-[40px] p-[clamp(20px,3vw,40px)] lg:flex-nowrap" style={{ background: "radial-gradient(120% 90% at 100% 0%,rgba(10,132,255,.55),transparent 60%),radial-gradient(90% 80% at 0% 100%,rgba(24,194,194,.36),transparent 62%),#161B26" }}>
            <div className="flex w-full max-w-[340px] flex-col gap-5">
              <ShopCard />
              <div className="hidden sm:block"><SalesCard /></div>
            </div>
            <Till />
          </div>
        </div>
      </section>

      {/* SECURITY */}
      <section id="safe" className="scroll-mt-20 py-[clamp(56px,9vh,110px)]">
        <div className={WRAP}>
          <Kicker tone="#0A84FF">Safety</Kicker>
          <h2 className={`${H2} max-w-[13em]`}>Only you can move your money.</h2>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {[
              { i: "lock" as const, bg: "#0A84FF", fg: "#fff", t: "A passkey, not a seed phrase", d: "Your fingerprint, face or screen lock opens the wallet. There is no password and nothing to write down." },
              { i: "key" as const, bg: "#18C2C2", fg: "#15151A", t: "ReeF never holds your dollars", d: "The key lives in your passkey. ReeF has no copy of it and cannot move your money." },
              { i: "eye" as const, bg: "#FF7A45", fg: "#15151A", t: "Every payment shown first", d: "The amount, the receiver and the fee are on screen before you confirm, and each receipt can be checked on Sui." },
            ].map((c) => (
              <div key={c.t} className="rl-tile rounded-[32px] bg-[#F6F5F1] p-[clamp(22px,2.4vw,32px)]">
                <span className="grid h-12 w-12 place-items-center rounded-2xl" style={{ background: c.bg, color: c.fg }}><Icon name={c.i} size={22} /></span>
                <h3 className="mt-6 text-[22px] font-black leading-tight tracking-[-.02em]">{c.t}</h3>
                <p className="mt-2.5 text-[15.5px] leading-[1.5] text-[#4a4a54]">{c.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* MORE IN REEF */}
      <section id="more" className="scroll-mt-20 pb-[clamp(56px,9vh,110px)]">
        <div className={`${WRAP} grid gap-5 lg:grid-cols-3`}>
          <div className="rl-tile rounded-[32px] bg-[#15151A] p-[clamp(22px,2.4vw,32px)] text-[#EAE7DF]">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#EAE7DF]/12"><Icon name="down" size={22} /></span>
            <h3 className="mt-6 text-[22px] font-black leading-tight tracking-[-.02em]">ReeF for Android{ANDROID ? ` ${ANDROID.version}` : ""}</h3>
            <p className="mt-2.5 text-[15.5px] leading-[1.5] text-[#B5B8C0]">The same wallet as an app, opened by the same passkey. It is not in the Play Store yet, so it installs from a file.</p>
            {ANDROID ? <a href={ANDROID.url} className="rl-btn mt-6 inline-flex items-center gap-2 rounded-full bg-[#EAE7DF] px-5 py-3 text-[14.5px] font-bold !text-[#15151A]"><Icon name="down" size={16} />Download for Android</a> : null}
          </div>
          <div className="rl-tile rounded-[32px] bg-[#F6F5F1] p-[clamp(22px,2.4vw,32px)]">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#FFD166]"><Icon name="apps" size={22} /></span>
            <h3 className="mt-6 text-[22px] font-black leading-tight tracking-[-.02em]">Sui apps open inside ReeF</h3>
            <p className="mt-2.5 text-[15.5px] leading-[1.5] text-[#4a4a54]">Mini apps use the wallet you already have. Anyone can build one: it is a web page and one small file.</p>
          </div>
          <div className="rl-tile rounded-[32px] bg-[#F6F5F1] p-[clamp(22px,2.4vw,32px)]">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#7CFCD8]"><Icon name="send" size={20} /></span>
            <h3 className="mt-6 text-[22px] font-black leading-tight tracking-[-.02em]">A feed with the same account</h3>
            <p className="mt-2.5 text-[15.5px] leading-[1.5] text-[#4a4a54]">Post, follow and like. It is a preview on Sui testnet: posts may be reset, and it never touches your money.</p>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how" className="scroll-mt-20 bg-[#F6F5F1] py-[clamp(56px,9vh,110px)]">
        <div className={`${WRAP} grid gap-[clamp(28px,5vw,72px)] lg:grid-cols-[.8fr_1.2fr]`}>
          <div>
            <Kicker tone="#0A84FF">How it works</Kicker>
            <h2 className={H2}>Each part runs on Sui.</h2>
            <p className={LEAD}>Your balance is not a number in our database. It is on Sui, where anyone can check it. Live parts use Sui mainnet and real money, and preview parts use testnet.</p>
          </div>
          <div className="self-center">
            {RUNS.map((r) => (
              <div key={r.cap} className="grid grid-cols-[1fr_auto] items-center gap-x-5 border-b border-[#15151A]/10 py-3.5 sm:grid-cols-[1fr_1.15fr_72px]">
                <span className="text-[16px] font-bold">{r.cap}</span>
                <span className="hidden text-[13px] text-[#62626c] sm:block" style={{ fontFamily: MONO }}>{r.prim}</span>
                <span className={`justify-self-end rounded-full px-2.5 py-1 text-[11.5px] font-bold ${STATUS_TONE[r.status]}`}>{r.status}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FOOTER: links on top, the wordmark cut off at the bottom, sinking into a coral seabed */}
      <footer className="relative overflow-hidden bg-[linear-gradient(180deg,#07090D_0%,#0A1420_55%,#06202F_100%)] text-[#EAE7DF]">
        <div className={`${WRAP} relative z-[3] pt-[clamp(56px,9vh,100px)]`}>
          <div className="flex flex-wrap items-start justify-between gap-10">
            <div className="max-w-[560px]">
              <p className="text-[clamp(34px,4.6vw,62px)] font-black leading-[.98] tracking-[-.035em]">Open a dollar wallet in a minute.</p>
              <a href="#start" className="rl-btn mt-7 inline-flex items-center gap-2 rounded-full bg-[#0A84FF] px-7 py-4 text-[16px] font-bold !text-white shadow-[0_12px_30px_-10px_rgba(10,132,255,.55)]">Create my wallet <Icon name="arrow" size={17} /></a>
            </div>
            <div className="flex flex-col gap-2 text-[clamp(17px,1.6vw,20px)] font-bold">
              <a className="rl-link w-max" href="#send">Send</a>
              <a className="rl-link w-max" href="#cash-out">Cash out</a>
              <a className="rl-link w-max" href="#business">For business</a>
              <a className="rl-link w-max" href="#how">How it works</a>
              <a className="rl-link flex w-max items-center gap-2 !text-[#4DA2FF]" href="https://t.me/+hAmVJ0G74TA1MWVk" target="_blank" rel="noopener noreferrer"><Icon name="send" size={17} />Telegram</a>
            </div>
          </div>
          <p className="mt-[clamp(30px,5vh,50px)] text-[12.5px] text-[#EAE7DF]/55">© 2026 ReeF, formerly ATLANTIS. Built on Sui. Screens on this page show example amounts.</p>
        </div>
        <div className="relative mt-[clamp(10px,3vh,36px)] overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/reef-wordmark.webp" alt="" aria-hidden loading="lazy" className="block w-full" style={{ marginTop: "-9%", marginBottom: "-16%", mixBlendMode: "screen", WebkitMaskImage: "linear-gradient(180deg,transparent 0,#000 22%,#000 100%)", maskImage: "linear-gradient(180deg,transparent 0,#000 22%,#000 100%)" }} />
          <div className="absolute inset-x-0 bottom-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/reef-bed.webp" alt="" aria-hidden loading="lazy" className="block w-full" />
          </div>
        </div>
      </footer>
    </div>
  );
}
