/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useQuery } from "@tanstack/react-query";
import { claimLink } from "@umbra/core";
import { useDirectory } from "@/lib/apps";
import { appRelease } from "@/lib/app-release";
import { blockWord, type Design } from "@/lib/claim-art/poster";
import type { SignInStep } from "@/lib/passkey-sign-in";
import { TONE } from "@/lib/tones";
import { ClaimCard } from "./claim-card";
import { CashScreen, HomeScreen, KeyScreen, LandIcon, LendScreen, LinkScreen, Phone, RIDGES, SendScreen, type LAND_ICONS } from "./landing-phone";
import { PasskeySignIn } from "./passkey-sign-in";
import { ReefMark } from "./reef-mark";
import { Tear, useNear } from "./tear";

/**
 * The page people see before they have a wallet. It is made of the same things
 * as the wallet and the links people send: flat colour, one per job
 * (lib/tones.ts), words set as solid blocks, and posters that tear open.
 *
 * It keeps this one look whatever the app's theme is. Every claim on it has to
 * be true of the live app; the table near the end says what isn't live yet.
 */

const ANDROID = appRelease.android;
const PAPER = "#f6f5f1";
const INK = "#15151a";
const WIDE = "mx-auto w-full max-w-[1480px] px-4 md:px-10";
const BIG = "font-black leading-[0.92] tracking-[-0.045em] [text-wrap:balance]";
const LEAD = "text-[16.5px] font-medium leading-[1.42] md:text-[20px]";

/** What the dollars can do, one at a time: the word, the colour of the whole screen, and the wallet's own screen for it. */
const CAN: { word: string; tint: string; line: string; icon: keyof typeof LAND_ICONS; screen: ReactNode }[] = [
  { word: "SEND", tint: TONE.send, line: "To anyone on Sui. The network fee is $0.", icon: "send", screen: <SendScreen /> },
  { word: "CASH OUT", tint: TONE.cashout, line: "As naira, into your own bank account.", icon: "bank", screen: <CashScreen /> },
  { word: "GIFT", tint: TONE.link, line: "In a link, to someone with no wallet at all.", icon: "gift", screen: <LinkScreen /> },
  { word: "LEND", tint: TONE.earn, line: "For a rate that moves. Take them back when you like.", icon: "lend", screen: <LendScreen /> },
  { word: "HOLD", tint: TONE.home, line: "In a wallet only your fingerprint or face opens.", icon: "hold", screen: <HomeScreen /> },
];

/** What it says instead while someone is opening their wallet: the step they are on. */
const STEP: Record<Exclude<SignInStep["name"], "choose">, { lead: string; word: string; tint: string; line: string; screen: ReactNode }> = {
  made: { lead: "Your passkey is", word: "SAVED", tint: TONE.receive, line: "Now check it opens your wallet.", screen: <KeyScreen tint={TONE.receive} /> },
  picked: { lead: "Your passkey is", word: "FOUND", tint: TONE.home, line: "Your wallet is one tap away.", screen: <KeyScreen tint={TONE.home} /> },
};

/** One line of words as a solid block of type, always the same size whatever it says. */
function Block({ text, w = 1000, h = 420, children }: { text: string; w?: number; h?: number; children?: ReactNode }) {
  const d = useMemo(() => blockWord(text, w, h), [text, w, h]);
  return (
    <svg aria-hidden viewBox={`0 0 ${w} ${h}`} className="block h-auto w-full overflow-visible">
      <path d={d} fill="currentColor" />
      {children}
    </svg>
  );
}

/** Every "open my wallet" goes to the buttons at the top. If they are on the screen already, they answer. */
const nudge = () => document.getElementById("start")?.animate([{ transform: "none" }, { transform: "scale(1.045)" }, { transform: "none" }], { duration: 420, easing: "ease-out" });

const Cta = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <a href="#start" onClick={nudge} className={`inline-flex h-14 items-center gap-2.5 rounded-full bg-[#15151a] px-7 text-[16px] font-bold text-[#f6f5f1] transition-transform active:scale-95 ${className}`}>
    {children}
    <LandIcon name="go" className="h-[18px] w-[18px]" width={2.6} />
  </a>
);

function Hero() {
  const [at, setAt] = useState(0);
  const [still, setStill] = useState(false);
  useEffect(() => setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches), []);
  // It waits while someone is making a wallet in it, and while the tab or the page is elsewhere.
  const start = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<SignInStep["name"]>("choose");
  useEffect(() => {
    if (still || step !== "choose") return;
    const timer = setInterval(() => {
      if (document.hidden || window.scrollY > window.innerHeight * 0.8 || start.current?.contains(document.activeElement)) return;
      setAt((i) => (i + 1) % CAN.length);
    }, 4600);
    return () => clearInterval(timer);
  }, [still, step]);
  const now = step === "choose" ? { lead: "Dollars you can", ...CAN[at]! } : STEP[step];

  return (
    <header className="land-hero on-tint relative z-[20] overflow-hidden rounded-b-[38px] transition-[background-color] duration-700 md:rounded-b-[56px]" style={{ backgroundColor: now.tint }}>
      <nav id="reef-nav" aria-label="Main" className={`${WIDE} relative z-10 flex h-[72px] items-center justify-between md:h-[92px]`}>
        <a href="#reef-root" aria-label="ReeF, top of the page" className="flex items-center gap-2.5">
          <ReefMark size={34} tone="current" />
          <span className="text-[25px] font-black tracking-[-0.045em]">ReeF</span>
        </a>
        <span className="hidden items-center gap-8 text-[15.5px] font-bold lg:flex">
          <a href="#send">Send</a>
          <a href="#cashout">Cash out</a>
          <a href="#links">Money links</a>
          <a href="#business">Shops</a>
          <a href="#safe">Safety</a>
        </span>
        <a href="#start" onClick={nudge} className="flex h-11 items-center rounded-full bg-[#15151a] px-5 text-[14.5px] font-bold text-[#f6f5f1] transition-transform active:scale-95">
          Open my wallet
        </a>
      </nav>

      <div className={`${WIDE} grid lg:min-h-[calc(100svh-92px)] lg:grid-cols-[minmax(0,1.42fr)_minmax(0,1fr)] lg:gap-10`}>
        <div className="relative z-10 flex flex-col justify-center pt-2 md:pt-4 lg:pb-14 lg:pt-0">
          <h1 className="sr-only">Dollars you can send, cash out, gift, lend and hold</h1>
          <p aria-hidden className="mb-3 text-[31px] font-black leading-none tracking-[-0.04em] md:mb-5 md:text-[60px]">
            {now.lead}
          </p>
          <div aria-hidden key={now.word} className="land-word lg:max-w-[min(100%,112vh)]">
            <Block text={now.word} />
          </div>
          <p key={now.line} className="land-word mt-4 min-h-[2.4em] text-[18px] font-bold leading-[1.2] tracking-[-0.015em] md:mt-6 md:min-h-0 md:text-[27px]" style={{ animationDelay: "60ms" }}>
            {now.line}
          </p>
          <div ref={start} id="start" onClick={() => setStill(true)} className="mt-3 max-w-[560px] scroll-mt-[100vh] md:mt-7">
            <PasskeySignIn size="lg" look="open" onStep={setStep} />
          </div>
        </div>

        <div className="mt-7 flex flex-col items-center gap-5 md:mt-10 md:gap-8 lg:mt-0 lg:flex-row-reverse lg:justify-start lg:gap-7 lg:pb-8">
          <div role="group" aria-label="What dollars can do here" className={`relative z-10 flex items-center gap-1 rounded-full bg-[#15151a] p-1.5 text-[#f6f5f1] lg:flex-col ${step === "choose" ? "" : "invisible"}`}>
            {CAN.map((c, i) => (
              <button key={c.word} type="button" aria-label={c.word.toLowerCase()} aria-pressed={i === at} onClick={() => (setAt(i), setStill(true))} className={`grid h-11 w-11 place-items-center rounded-full transition-colors duration-300 ${i === at ? "text-[#15151a]" : "hover:bg-white/15"}`} style={i === at ? { background: c.tint } : undefined}>
                <LandIcon name={c.icon} />
              </button>
            ))}
            <button type="button" onClick={() => setStill((v) => !v)} aria-label={still ? "Play" : "Pause"} className="grid h-11 w-11 place-items-center rounded-full hover:bg-white/15">
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                {still ? <path d="M7 4.5v15l13-7.5z" /> : <path d="M6 4h4v16H6zM14 4h4v16h-4z" />}
              </svg>
            </button>
          </div>
          {/* On a phone the screen's own edge cuts it off; on a desktop it stands whole. */}
          <div className="relative h-[400px] md:h-[560px] lg:h-auto">
            <div aria-hidden className="apps-rings pointer-events-none absolute left-1/2 top-[230px] scale-[1.35] md:top-[330px] md:scale-[1.9] lg:top-1/2 lg:scale-[1.75]" />
            <Phone className="md:[zoom:1.2] lg:[zoom:1.1] 2xl:[zoom:1.26]">
              <div key={now.word} className="land-screen h-full">
                {now.screen}
              </div>
            </Phone>
          </div>
        </div>
      </div>
    </header>
  );
}

// ---- the four posters -------------------------------------------------------------

const POSTER: Record<"send" | "cashout" | "link" | "shop", Design> = {
  send: { wide: ["SEND", "MONEY"], tall: ["SEND", "MONEY"], sheet: "#0a84ff", words: PAPER, inside: TONE.send, ink: INK, edge: "cut", liner: "drops", tilt: -5 },
  cashout: { wide: ["CASH", "OUT"], tall: ["CASH", "OUT"], sheet: INK, words: "#ff8a5b", inside: TONE.cashout, ink: INK, edge: "torn", liner: "drops", tilt: 4 },
  link: { wide: ["MONEY", "IN A LINK"], tall: ["MONEY", "IN A", "LINK"], sheet: "#e8437f", words: PAPER, inside: TONE.link, ink: INK, edge: "zigzag", liner: "drops", tilt: -4 },
  shop: { wide: ["OPEN", "A SHOP"], tall: ["OPEN", "A SHOP"], sheet: "#0a3bb0", words: "#ffd166", inside: TONE.shop, ink: INK, edge: "holes", liner: "drops", tilt: 4 },
};

function SendPart() {
  return (
    <Tear id="send" design={POSTER.send} z={9}>
      <div className={`${WIDE} grid flex-1 content-center gap-x-14 gap-y-5 pb-[68px] pt-[60px] md:pt-[70px] lg:grid-cols-[1.12fr_1fr] lg:items-center lg:py-24`}>
        <div className="max-w-[360px] pb-4 md:max-w-[560px] md:pb-8 lg:max-w-none lg:pb-0">
          <Block text="$0" w={1000} h={760} />
        </div>
        <div>
          <h2 className={`${BIG} text-[44px] md:text-[84px]`}>
            <span className="sr-only">$0 </span>is the fee to send dollars.
          </h2>
          <p className={`${LEAD} mt-4 max-w-[540px] md:mt-7`}>USDC and USDSUI move free on Sui, so you never have to buy SUI first. Type a .sui name or an address, or scan a code. You see who gets it before you say yes, and it lands in seconds.</p>
          <div aria-hidden className="mt-5 max-w-[460px] rounded-[26px] bg-[#f6f5f1] p-4 md:mt-8 md:-rotate-2 md:p-6">
            <span className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-full bg-[#ff9d70] text-[18px] font-black">A</span>
              <span className="flex-1 text-[18px] font-black tracking-[-0.02em]">amaka.sui</span>
              <span className="text-[24px] font-black tracking-[-0.03em]">$20.00</span>
            </span>
            <span className="mt-3 flex justify-between border-t border-black/10 pt-3 text-[15px] font-bold">
              <span>Network fee</span>
              <span>$0.00</span>
            </span>
          </div>
          <Cta className="mt-6 md:mt-9">Start sending</Cta>
        </div>
      </div>
    </Tear>
  );
}

/** The banks and wallets whose logos we have. Many more can be paid; these are only pictures of some. */
const BANKS = ["058", "044", "100004", "057", "033", "090267", "011", "100033", "214", "090405", "070", "232", "035", "076", "039"];

function Banks({ some, back = false, className = "" }: { some: string[]; back?: boolean; className?: string }) {
  return (
    <div className={`land-slide flex w-max gap-3 pr-3 md:gap-5 md:pr-5 ${back ? "[animation-direction:reverse]" : ""} ${className}`} style={{ ["--for" as string]: "54s" }}>
      {[...some, ...some].map((b, i) => (
        <img key={i} src={`/banks/${b}.png`} alt="" width={116} height={116} loading="lazy" className="h-[78px] w-[78px] rounded-[22px] bg-white object-cover md:h-[108px] md:w-[108px] md:rounded-[30px]" />
      ))}
    </div>
  );
}

function CashPart() {
  const here = useRef<HTMLDivElement>(null);
  const near = useNear(here, "200% 0px");
  // The real number, or none: never one we made up.
  const rate = useQuery({
    queryKey: ["naira-today"],
    enabled: near,
    staleTime: 60_000,
    retry: 1,
    queryFn: async (): Promise<number | null> => {
      const res = await fetch("/api/cashout", { cache: "no-store" });
      const body = (await res.json()) as { available?: boolean; rate?: number | null };
      return res.ok && body.available && body.rate ? body.rate : null;
    },
  }).data;
  const figure = rate ? Math.round(rate).toLocaleString("en-US") : null;
  return (
    <Tear id="cashout" design={POSTER.cashout} z={8}>
      <div ref={here} className={`${WIDE} flex flex-1 flex-col justify-center pb-3 pt-[60px]`}>
        {figure ? (
          <p className="mb-3 flex items-center gap-2.5 text-[19px] font-black tracking-[-0.025em] md:mb-5 md:text-[30px]">
            <span aria-hidden className="relative grid h-3 w-3 place-items-center md:h-4 md:w-4">
              <span className="absolute h-full w-full animate-ping rounded-full bg-[#15151a] opacity-50 motion-reduce:hidden" />
              <span className="h-full w-full rounded-full bg-[#15151a]" />
            </span>
            <span>
              Right now $1 gets you<span className="sr-only"> ₦{figure}</span>
            </span>
          </p>
        ) : null}
        {/* The font's outlines have no naira sign, so it is an N with its two bars. */}
        <div className="md:hidden">
          <Naira text={figure ? `N${figure}` : "NAIRA"} bars={Boolean(figure)} h={470} />
        </div>
        <div className="max-md:hidden">
          <Naira text={figure ? `N${figure}` : "NAIRA"} bars={Boolean(figure)} h={226} />
        </div>
        {/* The comma hangs below the line: the words keep clear of it. */}
        <div className={`grid gap-x-14 gap-y-4 lg:grid-cols-[1.12fr_1fr] lg:items-end ${figure ? "mt-[13%] md:mt-[6.4%]" : "mt-6 md:mt-9"}`}>
          <h2 className={`${BIG} text-[44px] md:text-[84px]`}>Naira, in your own bank account.</h2>
          <div>
            <p className={`${LEAD} max-w-[540px]`}>Pick your bank and type the amount. You see the rate and what you will get before you say yes, and you can follow it until it lands. Need dollars instead? Add money from the same bank.</p>
            <Cta className="mt-5 md:mt-6">Open my wallet</Cta>
          </div>
        </div>
      </div>
      <div aria-hidden className="space-y-3 overflow-hidden pb-[64px] pt-6 md:pb-12">
        <Banks some={BANKS} />
        <Banks some={[...BANKS.slice(8), ...BANKS.slice(0, 8)]} back className="md:hidden" />
      </div>
    </Tear>
  );
}

function Naira({ text, bars, h }: { text: string; bars: boolean; h: number }) {
  const w = 1000;
  // How wide the N stands in this line, so its bars reach just past it on both sides.
  const n = useMemo(() => (bars ? firstLetter(text, w, h) : 0), [text, bars, h]);
  return (
    <Block text={text} w={w} h={h}>
      {bars ? <path d={`M0 ${h * 0.4}H${n * 1.07}M0 ${h * 0.6}H${n * 1.07}`} stroke="currentColor" strokeWidth={h * 0.055} /> : null}
    </Block>
  );
}
/** How far right the first letter of a line goes, read from the drawing itself. */
function firstLetter(text: string, w: number, h: number): number {
  const first = blockWord(text, w, h).split("Z")[0]!;
  return Math.max(...[...first.matchAll(/([\d.-]+)[ ,][\d.-]+/g)].map((m) => Number(m[1])));
}

/** Each card with an amount that suits it. The colour is the card's own inside, as on the page it opens. */
const GIFTS: { card: claimLink.CardSlug; amount: string; tint: string }[] = [
  { card: "birthday", amount: "$25.00", tint: TONE.link },
  { card: "cash", amount: "$20.00", tint: "#86f0d2" },
  { card: "love", amount: "$50.00", tint: "#a9c1ff" },
  { card: "party", amount: "$5.00 + 2 SUI", tint: "#a5e6b2" },
  { card: "thanks", amount: "$10.00", tint: "#e3c9a4" },
  { card: "food", amount: "$8.00", tint: "#74d3e6" },
  { card: "congrats", amount: "$100.00", tint: "#ffd166" },
  { card: "newyear", amount: "$30.00", tint: "#ff9d70" },
];

function LinkPart() {
  const [at, setAt] = useState(0);
  const now = GIFTS[at]!;
  return (
    <Tear id="links" design={POSTER.link} tint={now.tint} z={7}>
      <div className={`${WIDE} grid flex-1 content-center gap-x-14 gap-y-6 pb-[68px] pt-[60px] md:gap-y-12 md:pt-[70px] lg:grid-cols-[1fr_1.2fr] lg:items-center lg:pb-16 lg:pt-24`}>
        <div>
          <h2 className={`${BIG} text-[48px] md:text-[104px]`}>Put money in a link.</h2>
          <p className={`${LEAD} mt-4 max-w-[520px] md:mt-7`}>Pick a card, add dollars or SUI, and send it in any chat. They tap it and it&rsquo;s theirs, even if they have never had a wallet. Nobody opened it? Take it back.</p>
          <Cta className="mt-7 max-lg:hidden">Make one</Cta>
        </div>
        <div key={now.card} className="land-word mx-auto w-full max-w-[760px]">
          <div className="-rotate-3 drop-shadow-[0_26px_34px_rgba(21,21,26,.28)]">
            <ClaimCard look={{ card: now.card, surprise: false }} amount={now.amount} />
          </div>
        </div>
        <div className="lg:col-span-2">
          <div role="group" aria-label="Pick a card" className="grid grid-cols-4 gap-x-2 gap-y-2.5 md:gap-4 lg:grid-cols-8">
            {GIFTS.map((g, i) => (
              <button key={g.card} type="button" aria-pressed={i === at} aria-label={claimLink.cardFor(g.card).title} onClick={() => setAt(i)} className={`rounded-[13px] p-[3px] transition-transform duration-300 hover:-translate-y-1 active:scale-95 md:rounded-[20px] md:p-1 [&>span]:rounded-[10px] md:[&>span]:rounded-[16px] ${i === at ? "outline outline-[3px] outline-[#15151a]" : ""}`}>
                <ClaimCard look={{ card: g.card, surprise: false }} amount="" bare />
              </button>
            ))}
          </div>
          <p className="mt-4 text-[13.5px] font-medium leading-snug md:mt-5 md:text-[15px]">The first person to open a link gets what is in it, so send it to one person.</p>
          <Cta className="mt-6 lg:hidden">Make one</Cta>
        </div>
      </div>
    </Tear>
  );
}

/** The shop's counter: a code for an exact amount that turns to Paid. It goes round between the two. */
function Till() {
  const [paid, setPaid] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => !document.hidden && setPaid((p) => !p), 3200);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className={`w-[196px] shrink-0 rounded-[32px] p-4 text-center transition-colors duration-500 md:w-[330px] md:rounded-[44px] md:p-7 ${paid ? "bg-[#5fe08f]" : "bg-[#f6f5f1]"}`}>
      <div className="relative mx-auto grid aspect-square w-full place-items-center">
        <span className={`w-full transition-[transform,opacity] duration-500 [&>svg]:h-auto [&>svg]:w-full ${paid ? "scale-75 opacity-0" : ""}`}>
          <QRCodeSVG value="https://intodreef.xyz/wallet/pay" size={240} bgColor="transparent" fgColor={INK} level="M" />
        </span>
        <svg className={`absolute h-[74%] w-[74%] transition-[transform,opacity] duration-500 ${paid ? "" : "scale-50 opacity-0"}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4.2" aria-hidden>
          <path d="M3 12.5 9.5 19 21.5 5.5" />
        </svg>
      </div>
      <p className="mt-3 text-[34px] font-black leading-none tracking-[-0.045em] md:mt-5 md:text-[60px]">$29.00</p>
      <p className="mt-1.5 text-[13px] font-bold md:text-[17px]">{paid ? "Paid. It is in your wallet" : "Waiting for the customer"}</p>
    </div>
  );
}

function ShopPart() {
  const facts: [string, string][] = [
    ["Your prices on a page", "intodreef.xyz/shop/your-name"],
    ["Paid means paid", "Marked only once it is on Sui"],
    ["Refund from the list", "Back to whoever paid"],
    ["Naira when you want it", "Cash out what you took"],
  ];
  return (
    <Tear id="business" design={POSTER.shop} z={6}>
      <div className={`${WIDE} grid flex-1 content-center gap-x-12 gap-y-6 pb-[68px] pt-[60px] md:pt-[70px] lg:grid-cols-[1.1fr_1fr] lg:items-center lg:py-20`}>
        <div>
          <h2 className={`${BIG} text-[48px] md:text-[104px]`}>Your shop takes dollars.</h2>
          <p className={`${LEAD} mt-4 max-w-[560px] md:mt-7`}>Give customers a page with your prices, or a code for an exact amount. They pay from their ReeF wallet and it lands in yours. Nobody holds it in between.</p>
          <ul className="mt-6 hidden max-w-[620px] grid-cols-2 gap-x-8 gap-y-5 md:grid">
            {facts.map(([t, d]) => (
              <li key={t}>
                <span className="block text-[20px] font-black tracking-[-0.025em]">{t}</span>
                <span className="block text-[15px] font-medium">{d}</span>
              </li>
            ))}
          </ul>
          <Cta className="mt-6 md:mt-9">Open a shop</Cta>
        </div>
        <div aria-hidden className="relative mx-auto h-[404px] w-full max-w-[640px] md:h-[640px]">
          <div className="absolute left-0 top-1 w-[232px] -rotate-3 rounded-[32px] bg-[#15151a] p-5 text-[#f6f5f1] md:w-[372px] md:rounded-[44px] md:p-8">
            <p className="text-[27px] font-black leading-none tracking-[-0.04em] md:text-[44px]">Ada&rsquo;s Fashion</p>
            <p className="mt-1.5 text-[13.5px] md:text-[17px]">Dresses, made in Lagos</p>
            {[
              ["Blue dress", "$12.50", "2"],
              ["Scarf", "$4.00", "1"],
            ].map(([n, price, q]) => (
              <span key={n} className="mt-3.5 flex items-center justify-between border-t border-white/20 pt-3.5 md:mt-6 md:pt-6">
                <span>
                  <span className="block text-[17px] font-bold leading-tight md:text-[23px]">{n}</span>
                  <span className="text-[13.5px] md:text-[17px]">{price}</span>
                </span>
                <span className="grid h-9 w-9 place-items-center rounded-full bg-[#ffd166] text-[16px] font-black text-[#15151a] md:h-14 md:w-14 md:text-[24px]">{q}</span>
              </span>
            ))}
            <span className="mt-5 flex h-[46px] items-center rounded-full bg-[#f6f5f1] px-5 text-[15px] font-bold text-[#15151a] md:mt-8 md:h-[64px] md:px-7 md:text-[20px]">Pay $29.00</span>
          </div>
          <div className="absolute bottom-0 right-0 rotate-3">
            <Till />
          </div>
        </div>
      </div>
    </Tear>
  );
}

// ---- everything else --------------------------------------------------------------

function Tile({ title, line, tint, className = "", children }: { title: string; line: ReactNode; tint: string; className?: string; children?: ReactNode }) {
  return (
    <div className={`group relative flex min-h-[210px] flex-col overflow-hidden rounded-[28px] p-4 text-[#15151a] md:min-h-[290px] md:rounded-[34px] md:p-6 ${className}`} style={{ background: tint }}>
      <h3 className="relative z-10 text-[23px] font-black leading-[0.98] tracking-[-0.035em] md:text-[34px]">{title}</h3>
      <p className="relative z-10 mt-2 max-w-[330px] text-[13.5px] font-medium leading-snug md:text-[16px]">{line}</p>
      {children}
    </div>
  );
}

/** The biggest apps in the wallet's own directory, by their own icons. Plain tiles until they load, or if they don't. */
function SuiApps() {
  const here = useRef<HTMLSpanElement>(null);
  const near = useNear(here, "80% 0px");
  return (
    <span ref={here} aria-hidden className="absolute inset-0">
      <span className="absolute -bottom-4 left-4 grid grid-cols-3 gap-2 md:left-6 md:gap-3">{near ? <Icons /> : null}</span>
    </span>
  );
}
function Icons() {
  const { data = [] } = useDirectory();
  const some = data.filter((a) => a.iconUrl).slice(0, 6);
  return (
    <>
      {Array.from({ length: 6 }, (_, i) => some[i]).map((app, i) => (
        <span key={i} className="block h-[42px] w-[42px] overflow-hidden rounded-[13px] bg-black/10 transition-transform duration-500 group-hover:-translate-y-1 md:h-[62px] md:w-[62px] md:rounded-[19px]" style={{ transitionDelay: `${i * 30}ms` }}>
          {app ? <img src={app.iconUrl!} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.display = "none")} className="h-full w-full object-cover" /> : null}
        </span>
      ))}
    </>
  );
}

const coin = "rounded-full object-contain";
function More() {
  return (
    <section id="more" className={`${WIDE} relative z-[5] scroll-mt-10 pb-16 pt-[104px] md:pb-24 md:pt-[172px]`}>
      <h2 className={`${BIG} max-w-[1000px] text-[48px] md:text-[104px]`}>All in the same wallet.</h2>
      <div className="mt-7 grid grid-cols-2 gap-2.5 md:mt-12 md:gap-4 lg:grid-cols-4">
        <Tile title="Add money" line="Pay naira by bank transfer. Dollars land in your wallet." tint={TONE.add} className="col-span-2">
          <span aria-hidden className="absolute -bottom-7 right-3 flex items-end md:-bottom-10 md:right-6">
            {["058", "100004", "044"].map((b, i) => (
              <img key={b} src={`/banks/${b}.png`} alt="" loading="lazy" width={140} height={140} className="-mr-5 h-[92px] w-[92px] rounded-[26px] bg-white object-cover transition-transform duration-500 group-hover:-translate-y-2 md:-mr-7 md:h-[140px] md:w-[140px] md:rounded-[38px]" style={{ rotate: `${(i - 1) * 7}deg`, transitionDelay: `${i * 40}ms` }} />
            ))}
            <img src="/usdc.png" alt="" loading="lazy" width={150} height={150} className={`${coin} relative h-[108px] w-[108px] transition-transform duration-500 group-hover:-translate-y-3 md:h-[164px] md:w-[164px]`} />
          </span>
        </Tile>
        <Tile title="Swap" line="SUI to dollars and back." tint={TONE.swap}>
          <span aria-hidden className="absolute -bottom-6 left-4 flex md:-bottom-8 md:left-6">
            <span className="grid h-[104px] w-[104px] place-items-center rounded-full bg-white transition-transform duration-500 group-hover:-translate-x-1 md:h-[150px] md:w-[150px]">
              <img src="/sui.png" alt="" loading="lazy" width={90} height={90} className="h-[60%] w-[60%] object-contain" />
            </span>
            <img src="/usdc.png" alt="" loading="lazy" width={150} height={150} className={`${coin} -ml-9 h-[104px] w-[104px] transition-transform duration-500 group-hover:translate-x-2 md:-ml-14 md:h-[150px] md:w-[150px]`} />
          </span>
        </Tile>
        <Tile title="Scan to pay" line="Point, check, pay." tint={TONE.receive}>
          <span aria-hidden className="absolute -bottom-3 -right-3 w-[124px] md:-bottom-5 md:-right-5 md:w-[186px] [&>svg]:h-auto [&>svg]:w-full">
            <QRCodeSVG value="https://intodreef.xyz" size={200} bgColor="transparent" fgColor={INK} level="L" />
          </span>
        </Tile>
        <Tile title="Earn" line="Lend your dollars on NAVI for a rate that moves. ReeF adds no fee." tint={TONE.earn}>
          <svg aria-hidden viewBox="0 0 300 120" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[34%] w-full">
            <path d="M0 108C44 104 70 74 112 78s66-36 106-34S276 14 300 6v114H0z" fill="#15151a" />
          </svg>
        </Tile>
        <Tile title="Sui's apps" line="Swap, stake and borrow in other people's apps, found from one place." tint="#a9c1ff">
          <SuiApps />
        </Tile>
        <Tile title="A feed" line="Post, follow and like with the same account. A preview on Sui testnet: posts may be reset." tint="#e3c9a4" className="max-lg:col-span-2">
          <span aria-hidden className="absolute -bottom-4 left-4 right-4 block -rotate-3 rounded-[22px] bg-[#f6f5f1] p-3.5 pb-7 transition-transform duration-500 group-hover:-translate-y-2 md:left-6 md:right-6 md:rounded-[26px] md:p-4 md:pb-8">
            <span className="flex items-center gap-2.5 text-[14px] font-bold">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-[#c8b9ff] text-[14px] font-black">T</span>
              A sample post
              <svg className="ml-auto h-6 w-6 text-[#e8437f]" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 20.5C5 15.8 2.5 12.2 2.5 8.7 2.5 5.9 4.7 4 7.2 4c2 0 3.7 1.1 4.8 2.9C13.1 5.1 14.8 4 16.8 4c2.5 0 4.7 1.9 4.7 4.7 0 3.5-2.5 7.1-9.5 11.8z" />
              </svg>
            </span>
            <span className="mt-2 block text-[17px] font-black leading-tight tracking-[-0.025em]">Paid for lunch in dollars.</span>
          </span>
        </Tile>
        <Tile
          title="ReeF for Android"
          line={
            <>
              The same wallet, opened by the same passkey. It isn&rsquo;t in the Play Store yet, so it installs from a file{ANDROID ? ` (version ${ANDROID.version})` : ""}.
            </>
          }
          tint={TONE.shop}
          className="max-lg:col-span-2"
        >
          <span aria-hidden className="absolute -bottom-16 right-5 lg:max-xl:hidden h-[150px] w-[92px] rotate-6 rounded-[22px] bg-[#15151a] p-[5px] transition-transform duration-500 group-hover:-translate-y-2 md:-bottom-20 md:h-[210px] md:w-[122px] md:rounded-[28px] md:p-1.5">
            <span className="grid h-full place-items-start justify-center rounded-[17px] bg-[#74b8ff] pt-6 md:rounded-[22px] md:pt-9">
              <ReefMark size={44} tone="current" />
            </span>
          </span>
          {ANDROID ? (
            <a href={ANDROID.url} rel="noopener" className="relative z-10 mt-auto inline-flex h-12 w-fit items-center gap-2 rounded-full bg-[#15151a] px-5 text-[15px] font-bold text-[#f6f5f1] transition-transform active:scale-95">
              <LandIcon name="down" className="h-[18px] w-[18px]" width={2.6} />
              Download
            </a>
          ) : null}
        </Tile>
      </div>
    </section>
  );
}

function Fingerprint() {
  const here = useRef<SVGSVGElement>(null);
  const seen = useNear(here, "0px");
  return (
    <svg ref={here} aria-hidden viewBox="2 0 236 276" className={`mt-8 w-[196px] md:mt-14 md:w-[330px] ${seen ? "land-drawn" : ""}`} fill="none" stroke="currentColor" strokeWidth="12.5" strokeLinecap="round">
      {RIDGES.map((d, i) => (
        <path key={d} d={d} pathLength={1} className="land-ridge" style={{ animationDelay: `${0.25 + i * 0.11}s` }} />
      ))}
    </svg>
  );
}

const SAFE: [string, string][] = [
  ["A passkey, not a seed phrase", "Your fingerprint, face or screen lock opens the wallet. There is no password to steal and nothing to write down."],
  ["ReeF never holds your dollars", "The key lives in your passkey. We have no copy, so we can't move your money. We can't bring back a deleted passkey either, so keep your phone's password backup on."],
  ["Every payment shown first", "The amount, who gets it and the fee are on the screen before you say yes. Every receipt can be checked on Sui."],
];

function Safe() {
  return (
    <section id="safe" className="relative z-[5] scroll-mt-2 px-2 md:px-4">
      <div className="on-tint overflow-hidden rounded-[38px] md:rounded-[56px]" style={{ background: TONE.receive }}>
        <div className={`${WIDE} relative grid gap-x-12 gap-y-9 py-12 md:py-24 lg:grid-cols-[1.15fr_1fr]`}>
          <div>
            <h2 className={`${BIG} text-[54px] md:text-[128px]`}>Only you can move your money.</h2>
            <Fingerprint />
          </div>
          <ul className="space-y-8 self-end md:space-y-12">
            {SAFE.map(([t, d]) => (
              <li key={t}>
                <h3 className="text-[27px] font-black leading-[1] tracking-[-0.035em] md:text-[42px]">{t}</h3>
                <p className={`${LEAD} mt-2.5 max-w-[540px] md:mt-3.5`}>{d}</p>
              </li>
            ))}
            <li>
              <Cta>Create my wallet</Cta>
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}

const STATUS = {
  live: { tint: "#93e2a4", says: "Live" },
  preview: { tint: "#ffd166", says: "Preview" },
  planned: { tint: "#d9d3c6", says: "Planned" },
};
const PARTS: [string, string, keyof typeof STATUS][] = [
  ["Your account", "Passkey signatures (secp256r1)", "live"],
  ["Sending dollars", "Sui's free stablecoin transfers", "live"],
  ["Money links", "A key in the link, checked on Sui", "live"],
  ["Naira in and out", "Linq, by bank transfer", "live"],
  ["SUI to dollars", "DeepBook, Sui's own exchange", "live"],
  ["Earn", "NAVI lending", "live"],
  ["Shops", "Orders checked against the Sui transaction", "live"],
  ["Mini apps", "Open manifest and SDK, with ReeF as the wallet", "live"],
  ["Profiles, posts, follows", "Sui Move objects you own", "preview"],
  ["Photos", "Walrus", "preview"],
  ["Messages and tips", "Sui Messaging SDK and Seal", "planned"],
];

function HowItWorks() {
  return (
    <section id="arch" className={`${WIDE} relative z-[5] scroll-mt-6 py-16 md:py-32`}>
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[1fr_1.35fr]">
        <div className="self-start lg:sticky lg:top-24">
          <h2 className={`${BIG} text-[48px] md:text-[92px]`}>Look for yourself.</h2>
          <p className={`${LEAD} mt-4 max-w-[440px] md:mt-7`}>Your balance isn&rsquo;t a number in our database. Each part runs on Sui, where anyone can check it.</p>
          <p className="mt-4 max-w-[440px] text-[14px] leading-relaxed md:mt-6">Live runs on Sui mainnet with real money. Preview runs on Sui testnet and may be reset. Planned isn&rsquo;t built yet.</p>
        </div>
        <ul className="border-t-2 border-[#15151a]">
          {PARTS.map(([what, how, status]) => (
            <li key={what} className="flex items-center justify-between gap-4 border-b border-black/15 py-3.5 md:py-4">
              <span>
                <span className="block text-[19px] font-black leading-tight tracking-[-0.025em] md:text-[25px]">{what}</span>
                <span className="block text-[13.5px] md:text-[15.5px]">{how}</span>
              </span>
              <span className="shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-bold" style={{ background: STATUS[status].tint }}>
                {STATUS[status].says}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Foot() {
  return (
    <footer className="relative z-[5] overflow-hidden rounded-t-[38px] bg-[#07090d] text-[#f6f5f1] md:rounded-t-[56px]" style={{ backgroundImage: "linear-gradient(180deg,#07090d 0%,#0a1420 55%,#06202f 100%)" }}>
      <div className={`${WIDE} relative z-[3] pt-14 md:pt-28`}>
        <p className={`${BIG} max-w-[1200px] text-[62px] md:text-[168px]`}>A dollar wallet, in a minute.</p>
        <div className="mt-8 flex flex-wrap items-end justify-between gap-x-10 gap-y-10 md:mt-14">
          <a href="#start" onClick={nudge} className="inline-flex h-16 items-center gap-3 rounded-full bg-[#74b8ff] px-8 text-[18px] font-bold text-[#15151a] transition-transform active:scale-95">
            Create my wallet
            <LandIcon name="go" width={2.6} />
          </a>
          <div className="grid grid-cols-2 gap-x-12 gap-y-0.5 text-[18px] font-bold md:text-[21px] [&>a]:flex [&>a]:h-11 [&>a]:items-center">
            <a href="#send">Send</a>
            <a href="#safe">Safety</a>
            <a href="#cashout">Cash out</a>
            <a href="#arch">How it works</a>
            <a href="#links">Money links</a>
            <a href="/docs">Docs</a>
            <a href="#business">Shops</a>
            <a href="https://t.me/+hAmVJ0G74TA1MWVk" target="_blank" rel="noopener noreferrer" className="gap-2 text-[#74b8ff]">
              <LandIcon name="send" className="h-[18px] w-[18px]" />
              Telegram
            </a>
          </div>
        </div>
        <p className="mt-10 flex flex-wrap justify-between gap-x-6 gap-y-1 text-[13px] text-[#f6f5f1]/65 md:mt-16">
          <span>2026 © ReeF (ex ATLANTIS), built on Sui. Phones first, Lagos first.</span>
          <span>Screens on this page show example amounts.</span>
        </p>
      </div>
      <div className="relative mt-2 overflow-hidden md:mt-6">
        <img src="/reef-wordmark.webp" alt="" aria-hidden width={1536} height={1024} loading="lazy" className="-mb-[16%] -mt-[9%] block h-auto w-full mix-blend-screen [mask-image:linear-gradient(180deg,transparent_0,#000_22%,#000_100%)]" />
        <img src="/reef-bed.webp" alt="" aria-hidden loading="lazy" className="absolute inset-x-0 bottom-0 block w-full" />
      </div>
    </footer>
  );
}

export function Landing() {
  return (
    <div id="reef-root" className="relative overflow-x-clip bg-[#f6f5f1] text-[#15151a]">
      <Hero />
      <main>
        <SendPart />
        <CashPart />
        <LinkPart />
        <ShopPart />
        <More />
        <Safe />
        <HowItWorks />
      </main>
      <Foot />
    </div>
  );
}
