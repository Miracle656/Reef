"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { appRelease } from "@/lib/app-release";
import { PasskeySignIn } from "./passkey-sign-in";

const useIso = typeof window !== "undefined" ? useLayoutEffect : useEffect;

const MONO = "var(--font-space-mono), ui-monospace, monospace";
const INK = "#15151A";
const FAINT = "#9A9AA6";

// ── content ──────────────────────────────────────────────────────────────────
// Things that are true of the app today. No prices: a number on this page would look like a quote.
const TICKERS = [
  "No network fee on USDC",
  "Naira to your bank account",
  "No seed phrase",
  "Opens with your fingerprint",
  "Swap SUI to dollars",
  "Earn on your dollars",
  "Scan a code to pay",
  "Only you hold the key",
  "Sui apps open inside ReeF",
];

const PILLARS = [
  { n: "01", tag: "Account", t: "A passkey, not a seed phrase", color: "#0A84FF", d: "Your fingerprint, face or screen lock opens the wallet. No password, nothing to write down, nothing to install." },
  { n: "02", tag: "Fees", t: "No fee to send dollars", color: "#FF7A45", d: "USDC and USDSUI move with no network fee, so you never need to buy SUI first just to send money." },
  { n: "03", tag: "Custody", t: "Only you hold it", color: "#18C2C2", d: "The key lives in your passkey. ReeF never holds your money and can't move it, and every transfer is shown to you before you confirm." },
];

// Sample posts for the picture of the feed. Not quotes from anyone.
const POSTS = [
  { name: "Amaka O.", handle: "amaka", time: "2m", av: "linear-gradient(135deg,#FF8A5B,#FFD166)", replies: "8", reposts: "14", likes: "120", text: "first post from the reef. hello lagos." },
  { name: "Tunde A.", handle: "tunde", time: "14m", av: "linear-gradient(135deg,#0A84FF,#18C2C2)", replies: "5", reposts: "9", likes: "84", text: "posting here costs nothing, and the post is mine, not a row in somebody's database." },
  { name: "Zainab", handle: "zainab", time: "31m", av: "linear-gradient(135deg,#18C2C2,#7CFCD8)", replies: "3", reposts: "6", likes: "42", text: "same fingerprint for my wallet and my profile. one account for both." },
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
  { cap: "Profiles · posts · follows", prim: "Sui Move objects you own", status: "preview" },
  { cap: "Likes · reposts · bookmarks", prim: "Signed off-chain, counted by the indexer", status: "preview" },
  { cap: "Photos", prim: "Walrus", status: "preview" },
  { cap: "Mini apps", prim: "Open manifest + SDK, ReeF as the wallet", status: "live" },
  { cap: "Messages", prim: "Sui Messaging SDK + Seal", status: "planned" },
  { cap: "Tips and trading", prim: "USDC + DeepBook", status: "planned" },
];

type IconName = "receive" | "send" | "bank" | "swap" | "earn" | "feed" | "apps";
const ICONS: Record<IconName, string[]> = {
  receive: ["M12 5v14", "M6 13l6 6 6-6"],
  send: ["M21 3 10.5 13.5", "M21 3l-6.5 18-4-7.5L3 9.5 21 3z"],
  bank: ["M3 10 12 4l9 6", "M5 10v8M9.5 10v8M14.5 10v8M19 10v8", "M3 20h18"],
  swap: ["M7 4 3 8l4 4", "M3 8h14", "m17 12 4 4-4 4", "M21 16H7"],
  earn: ["M4 18l6-6 4 4 6-8", "M15 8h5v5"],
  apps: ["M5.5 3.5h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2z", "M15.5 3.5h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2z", "M5.5 13.5h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2z", "M15.5 13.5h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2z"],
  feed: ["M5.5 4h13A2.5 2.5 0 0 1 21 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-11A2.5 2.5 0 0 1 5.5 4z", "M7.5 9h9M7.5 12.5h9M7.5 16h5"],
};
function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {ICONS[name].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}
const FEATURES: { icon: IconName; bg: string; t: string; d: string }[] = [
  { icon: "receive", bg: "rgba(10,132,255,.12)", t: "Get paid", d: "Share your address or let someone scan your QR code. Dollars arrive in seconds, from anywhere." },
  { icon: "send", bg: "rgba(24,194,194,.16)", t: "Send for free", d: "Type an address or a .sui name, or scan a code. Sending USDC or USDSUI has no network fee." },
  { icon: "bank", bg: "rgba(255,122,69,.16)", t: "Cash out to naira", d: "Turn dollars into naira in your Nigerian bank account. You see the rate and the amount before you confirm." },
  { icon: "swap", bg: "rgba(124,252,216,.3)", t: "Swap SUI to dollars", d: "Paid in SUI? Swap it to USDC inside the wallet, straight against DeepBook, with no ReeF fee." },
  { icon: "apps", bg: "rgba(255,209,102,.3)", t: "Mini apps", d: "Other Sui apps open inside ReeF with the account you already have. Anyone can build one: it is a web page and one small file." },
  { icon: "feed", bg: "rgba(21,21,26,.08)", t: "The feed", d: "Post, follow and like with the same account. A preview on Sui testnet for now: posts may be reset, and it never touches your money." },
];
const STATUSES = [
  { label: "Working", color: "#18C2C2", text: "The wallet, on the web and Android: receive, send, swap SUI to USDC, earn, and cash out to a Nigerian bank account." },
    { label: "Working", color: "#18C2C2", text: "Mini apps: an open protocol for Sui apps to run inside ReeF, with a sample app and a guide for builders." },
  { label: "Preview", color: "#FFD166", text: "The feed: profiles, posts, follows and likes, on Sui testnet beside the wallet." },
  { label: "Later", color: "#9A9AA6", text: "A backup passkey, messages, tips, an iPhone app." },
];

const ANDROID = appRelease.android;

// ── small UI bits ─────────────────────────────────────────────────────────────
function Eyebrow({ n, children, light }: { n: string; children: React.ReactNode; light?: boolean }) {
  const c = light ? "#9A9AA6" : "#565660";
  const line = light ? "rgba(234,231,223,.22)" : "rgba(21,21,26,.18)";
  return (
    <div data-reveal style={{ fontFamily: MONO, fontSize: 12, letterSpacing: ".14em", textTransform: "uppercase", color: c, display: "flex", gap: 14, alignItems: "center", marginBottom: "clamp(30px,5vh,54px)" }}>
      <span>({n})</span>
      <span style={{ flex: 1, height: 1, background: line, maxWidth: 90 }} />
      <span>{children}</span>
    </div>
  );
}

export function Landing() {
  const root = useRef<HTMLDivElement>(null);
  const tickerLoop = [...TICKERS, ...TICKERS];

  useIso(() => {
    if (!root.current) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(pointer:fine)").matches;
    const ctx = gsap.context(() => {
      gsap.registerPlugin(ScrollTrigger);

      if (!reduce) {
        root.current!.querySelectorAll<HTMLElement>("[data-reveal]").forEach((el) => {
          gsap.from(el, { y: 46, opacity: 0, duration: 1.05, ease: "power3.out", scrollTrigger: { trigger: el, start: "top 88%" } });
        });
        const blob = root.current!.querySelector<HTMLElement>("#reef-blob");
        if (blob) gsap.to(blob, { yPercent: 30, ease: "none", scrollTrigger: { trigger: root.current, start: "top top", end: "60% top", scrub: 0.6 } });
      }

      // Flip the fixed navbar to dark glass while it floats over a dark
      // section — the cream glass reads as muddy grey on them.
      root.current!.querySelectorAll<HTMLElement>("[data-navdark]").forEach((el) => {
        ScrollTrigger.create({ trigger: el, start: "top 40", end: "bottom 40", toggleClass: { targets: "#reef-nav", className: "nav-dark" } });
      });

      const cursor = root.current!.querySelector<HTMLElement>("#reef-cursor");
      if (cursor && fine && !reduce) {
        const xt = gsap.quickTo(cursor, "x", { duration: 0.4, ease: "power3" });
        const yt = gsap.quickTo(cursor, "y", { duration: 0.4, ease: "power3" });
        const move = (e: MouseEvent) => { cursor.style.opacity = "1"; xt(e.clientX); yt(e.clientY); };
        window.addEventListener("mousemove", move);
        root.current!.querySelectorAll<HTMLElement>("a,button,[data-cursor]").forEach((el) => {
          el.addEventListener("mouseenter", () => { cursor.style.width = "46px"; cursor.style.height = "46px"; cursor.style.background = "rgba(10,132,255,.18)"; });
          el.addEventListener("mouseleave", () => { cursor.style.width = "11px"; cursor.style.height = "11px"; cursor.style.background = "#0A84FF"; });
        });
      }

      if (fine && !reduce) {
        root.current!.querySelectorAll<HTMLElement>("[data-magnetic]").forEach((el) => {
          el.addEventListener("mousemove", (e) => {
            const r = el.getBoundingClientRect();
            gsap.to(el, { x: (e.clientX - r.left - r.width / 2) * 0.4, y: (e.clientY - r.top - r.height / 2) * 0.5, duration: 0.5, ease: "power3.out" });
          });
          el.addEventListener("mouseleave", () => gsap.to(el, { x: 0, y: 0, duration: 0.6, ease: "elastic.out(1,0.4)" }));
        });
      }
    }, root);
    return () => ctx.revert();
  }, []);

  return (
    <div ref={root} id="reef-root" style={{ position: "relative", minHeight: "100vh", background: "#EAE7DF", color: INK, fontFamily: "var(--font-expose),sans-serif", overflow: "hidden" }}>
      <style>{`
        @keyframes reefRise{from{transform:translateY(112%)}to{transform:translateY(0)}}
        @keyframes reefFade{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}
        @keyframes reefMq{from{transform:translateX(0)}to{transform:translateX(-50%)}}
        @keyframes reefPulse{0%,100%{opacity:.5}50%{opacity:1}}
        .rl-inner{display:block;animation:reefRise 1.05s cubic-bezier(.22,1,.36,1) both}
        @media (max-width:760px){.rl-hide-sm{display:none!important}}
        @media (max-width:980px){.rl-grid-prod{grid-template-columns:1fr!important}}
        #reef-root a{color:inherit;text-decoration:none}
        #reef-nav{transition:background .35s,border-color .35s}
        #reef-nav.nav-dark{background:rgba(9,14,21,.62)!important;border-bottom-color:rgba(234,231,223,.1)!important}
        #reef-nav.nav-dark .rl-navlinks{color:#A9AEB8!important}
        #reef-nav.nav-dark .rl-navbtn{background:#EAE7DF!important;color:#15151A!important}
        #reef-root a.rl-navbtn,#reef-root a.rl-onink{color:#fff}
        @media (max-width:900px){.rl-hero-row{flex-direction:column;align-items:stretch!important}.rl-start{max-width:none!important}}
      `}</style>

      {/* noise */}
      <div style={{ position: "fixed", inset: 0, zIndex: 1, pointerEvents: "none", opacity: 0.5, mixBlendMode: "multiply", backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.32'/%3E%3C/svg%3E\")" }} />

      {/* custom cursor */}
      <div id="reef-cursor" className="rl-hide-sm" style={{ position: "fixed", top: 0, left: 0, width: 11, height: 11, borderRadius: "50%", background: "#0A84FF", zIndex: 9999, pointerEvents: "none", transform: "translate(-50%,-50%)", mixBlendMode: "multiply", transition: "width .25s cubic-bezier(.22,1,.36,1),height .25s cubic-bezier(.22,1,.36,1),background .25s", opacity: 0 }} />

      {/* NAV */}
      <nav id="reef-nav" style={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 200, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "18px clamp(18px,4vw,52px)", backdropFilter: "blur(14px)", background: "rgba(234,231,223,.62)", borderBottom: "1px solid rgba(21,21,26,.1)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/reef-logo.png" alt="ReeF" style={{ height: 26, display: "block" }} />
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#FF7A45", display: "inline-block" }} />
        </div>
        <div className="rl-hide-sm rl-navlinks" style={{ display: "flex", gap: 30, fontFamily: MONO, fontSize: 11.5, letterSpacing: ".08em", textTransform: "uppercase", color: "#565660", transition: "color .35s" }}>
          <a href="#build">Why ReeF</a><a href="#features">What it does</a><a href="#arch">How it works</a><a href="#status">Status</a>
        </div>
        <a data-magnetic href="#start" className="rl-navbtn" style={{ display: "flex", alignItems: "center", background: INK, fontWeight: 700, fontSize: 14, padding: "11px 20px", borderRadius: 100, transition: "background .35s,color .35s" }}>
          Open my wallet
        </a>
      </nav>

      {/* HERO */}
      <header style={{ position: "relative", zIndex: 2, minHeight: "100vh", display: "flex", flexDirection: "column", justifyContent: "flex-end", padding: "110px clamp(18px,4vw,52px) clamp(28px,4vh,52px)", maxWidth: 1480, margin: "0 auto" }}>
        <div id="reef-blob" style={{ position: "absolute", top: "13%", right: "-6%", width: "min(46vw,560px)", height: "min(46vw,560px)", borderRadius: "50%", background: "radial-gradient(circle at 30% 30%,#7CFCD8,#18C2C2 38%,#0A84FF 78%,#0850b0)", filter: "blur(8px)", opacity: 0.92, zIndex: -1 }} />
        <div className="rl-hide-sm" style={{ position: "absolute", top: "14%", right: "-2%", width: "min(40vw,470px)", height: "min(40vw,470px)", borderRadius: "50%", border: "1px solid rgba(21,21,26,.16)", zIndex: -1 }} />

        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: "clamp(20px,4vh,40px)", fontFamily: MONO, fontSize: 11.5, letterSpacing: ".16em", textTransform: "uppercase", color: "#565660", animation: "reefFade 1s .2s both" }}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#0A84FF", animation: "reefPulse 2.4s infinite" }} />
          Wallet · mini apps · feed
        </div>

        <h1 style={{ margin: 0, fontWeight: 900, fontSize: "clamp(54px,10.5vw,176px)", lineHeight: 0.86, letterSpacing: "-.035em" }}>
          <span style={{ display: "block", overflow: "hidden" }}><span className="rl-inner" style={{ animationDelay: ".2s" }}>Your dollars,</span></span>
          <span style={{ display: "block", overflow: "hidden" }}><span className="rl-inner" style={{ animationDelay: ".32s" }}>on <span style={{ color: "#0A84FF" }}>Sui.</span></span></span>
        </h1>

        <div className="rl-hero-row" style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 32, marginTop: "clamp(26px,5vh,52px)" }}>
          <div style={{ animation: "reefFade 1s .55s both" }}>
            <p style={{ margin: 0, maxWidth: 470, fontSize: "clamp(16px,1.5vw,19px)", lineHeight: 1.5, color: "#3a3a42" }}>
              Hold USDC and USDSUI, send them with no network fee, and cash out to naira. Nothing to install and no seed phrase: your wallet opens with your fingerprint, face or screen lock.
            </p>
            <a href="#build" style={{ display: "inline-block", marginTop: 22, fontFamily: MONO, fontSize: 12, letterSpacing: ".08em", textTransform: "uppercase", color: INK, borderBottom: "1px solid rgba(21,21,26,.3)", paddingBottom: 3 }}>See what it does</a>
          </div>
          {/* The way in. It keeps the app's own colours, so it follows light and dark. */}
          <div id="start" className="rl-start border border-[color:var(--glass-border)] bg-surface text-ink" style={{ flexShrink: 0, width: "100%", maxWidth: 480, borderRadius: 28, padding: "clamp(20px,2vw,28px)", boxShadow: "0 30px 60px -30px rgba(21,21,26,.45)", scrollMarginTop: 96, animation: "reefFade 1s .7s both" }}>
            <p className="text-ink-faint" style={{ margin: "0 0 14px", fontFamily: MONO, fontSize: 11, letterSpacing: ".14em", textTransform: "uppercase" }}>Start here</p>
            <PasskeySignIn size="lg" />
          </div>
        </div>
      </header>

      {/* TICKER */}
      <section data-navdark style={{ position: "relative", zIndex: 2, borderTop: "1px solid rgba(21,21,26,.14)", borderBottom: "1px solid rgba(21,21,26,.14)", background: INK, color: "#EAE7DF", overflow: "hidden", padding: "15px 0" }}>
        <div style={{ display: "flex", width: "max-content", animation: "reefMq 32s linear infinite" }}>
          <div style={{ display: "flex" }}>
            {tickerLoop.map((t, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 14, padding: "0 30px", borderRight: "1px solid rgba(234,231,223,.14)", fontFamily: MONO, fontSize: 13, letterSpacing: ".06em", textTransform: "uppercase", whiteSpace: "nowrap" }}>
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: i % 2 ? "#FF8A5B" : "#7CFCD8" }} />
                <span style={{ fontWeight: 700 }}>{t}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* MANIFESTO + PILLARS */}
      <section id="build" style={{ position: "relative", zIndex: 2, padding: "clamp(70px,12vh,150px) clamp(18px,4vw,52px)", maxWidth: 1480, margin: "0 auto" }}>
        <Eyebrow n="01">Why ReeF</Eyebrow>
        <h2 data-reveal style={{ margin: 0, fontWeight: 700, fontSize: "clamp(28px,4.4vw,64px)", lineHeight: 1.04, letterSpacing: "-.025em", maxWidth: 1100 }}>
          Dollars you can hold, send and turn into naira, in a wallet that opens with <span style={{ color: "#0A84FF" }}>your fingerprint</span>. Built for phones first. <span style={{ color: FAINT }}>Lagos first.</span>
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 1, marginTop: "clamp(50px,8vh,96px)", background: "rgba(21,21,26,.14)", border: "1px solid rgba(21,21,26,.14)", borderRadius: 4, overflow: "hidden" }}>
          {PILLARS.map((p) => (
            <div key={p.n} data-reveal style={{ background: "#EAE7DF", padding: "clamp(28px,3vw,42px)", display: "flex", flexDirection: "column", gap: 18, minHeight: 360 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontWeight: 900, fontSize: "clamp(40px,4vw,58px)", letterSpacing: "-.03em", color: p.color }}>{p.n}</span>
                <span style={{ fontFamily: MONO, fontSize: 10.5, letterSpacing: ".14em", textTransform: "uppercase", color: "#565660", border: "1px solid rgba(21,21,26,.2)", padding: "5px 9px", borderRadius: 100 }}>{p.tag}</span>
              </div>
              <h3 style={{ margin: "auto 0 0", fontWeight: 700, fontSize: "clamp(22px,2vw,28px)", letterSpacing: "-.02em" }}>{p.t}</h3>
              <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55, color: "#3a3a42" }}>{p.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* PRODUCT PREVIEW */}
      <section style={{ position: "relative", zIndex: 2, padding: "clamp(40px,7vh,90px) clamp(18px,4vw,52px) clamp(70px,12vh,150px)", maxWidth: 1480, margin: "0 auto" }}>
        <Eyebrow n="02">On the web and on Android</Eyebrow>
        <div className="rl-grid-prod" style={{ display: "grid", gridTemplateColumns: "1.55fr 1fr", gap: "clamp(20px,2.5vw,34px)", alignItems: "start" }}>
          {/* web feed card */}
          <div data-reveal style={{ background: "#F6F5F1", border: "1px solid rgba(21,21,26,.12)", borderRadius: 22, overflow: "hidden", boxShadow: "0 30px 60px -34px rgba(21,21,26,.4)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "14px 18px", borderBottom: "1px solid rgba(21,21,26,.09)" }}>
              {["#FF7A45", "#FFD166", "#18C2C2"].map((c) => <span key={c} style={{ width: 11, height: 11, borderRadius: "50%", background: c }} />)}
              <span style={{ marginLeft: 14, fontFamily: MONO, fontSize: 11, color: FAINT }}>intodreef.xyz / feed · preview</span>
            </div>
            <div style={{ display: "flex" }}>
              <div className="rl-hide-sm" style={{ width: 62, borderRight: "1px solid rgba(21,21,26,.09)", padding: "18px 0", display: "flex", flexDirection: "column", alignItems: "center", gap: 22 }}>
                <span style={{ fontWeight: 900, fontSize: 18 }}>R</span>
                {["#0A84FF", "rgba(21,21,26,.14)", "rgba(21,21,26,.14)", "#FF7A45", "rgba(21,21,26,.14)"].map((bg, i) => <span key={i} style={{ width: 22, height: 22, borderRadius: 7, background: bg, display: "block" }} />)}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", gap: 24, padding: "16px 22px", borderBottom: "1px solid rgba(21,21,26,.09)", fontFamily: MONO, fontSize: 12, letterSpacing: ".04em" }}>
                  <span style={{ fontWeight: 700, borderBottom: "2px solid #0A84FF", paddingBottom: 14, marginBottom: -17 }}>For you</span>
                  <span style={{ color: FAINT }}>Following</span>
                </div>
                {POSTS.map((post) => (
                  <div key={post.handle} style={{ padding: "18px 22px", borderBottom: "1px solid rgba(21,21,26,.07)", display: "flex", gap: 13 }}>
                    <span style={{ width: 42, height: 42, borderRadius: "50%", background: post.av, flexShrink: 0 }} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 14.5 }}>
                        <span style={{ fontWeight: 700 }}>{post.name}</span>
                        <span style={{ color: FAINT, fontFamily: MONO, fontSize: 12 }}>@{post.handle}</span>
                        <span style={{ color: FAINT, fontFamily: MONO, fontSize: 12 }}>· {post.time}</span>
                      </div>
                      <p style={{ margin: "5px 0 11px", fontSize: 14.5, lineHeight: 1.5, color: "#26262c" }}>{post.text}</p>
                      <div style={{ display: "flex", gap: 22, fontFamily: MONO, fontSize: 11.5, color: FAINT }}>
                        <span>{post.replies} replies</span><span>{post.reposts} reposts</span><span style={{ color: "#0A84FF" }}>{post.likes} likes</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* phone */}
          <div data-reveal style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            <div style={{ alignSelf: "center", width: "min(78%,300px)", aspectRatio: "9/19", background: INK, borderRadius: 40, padding: 9, boxShadow: "0 40px 70px -30px rgba(21,21,26,.55)" }}>
              <div style={{ width: "100%", height: "100%", borderRadius: 32, overflow: "hidden", background: "linear-gradient(180deg,#7CFCD8 0%,#18C2C2 26%,#0A84FF 60%,#0a3f86 100%)", position: "relative", display: "flex", flexDirection: "column" }}>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "14px 20px 0", fontFamily: MONO, fontSize: 11, color: "#fff" }}><span>9:41</span><span>reef</span></div>
                <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 6, color: "#fff", padding: "0 20px" }}>
                  <span style={{ fontFamily: MONO, fontSize: 9.5, letterSpacing: ".18em", opacity: 0.85 }}>AVAILABLE TO SPEND</span>
                  <span style={{ fontWeight: 900, fontSize: 50, letterSpacing: "-.04em", lineHeight: 1, textShadow: "0 6px 24px rgba(0,0,0,.2)" }}>$248<span style={{ fontSize: 22, opacity: 0.9 }}>.50</span></span>
                  <span style={{ fontFamily: MONO, fontSize: 9.5, letterSpacing: ".1em", opacity: 0.8 }}>AN EXAMPLE BALANCE</span>
                </div>
                <div style={{ margin: "0 16px 16px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <span style={{ background: "#fff", color: INK, fontWeight: 900, fontSize: 13, borderRadius: 100, padding: "12px 0", textAlign: "center" }}>Receive</span>
                  <span style={{ background: INK, color: "#fff", fontWeight: 900, fontSize: 13, borderRadius: 100, padding: "12px 0", textAlign: "center" }}>Send</span>
                </div>
                <div style={{ height: 5, width: "38%", background: "rgba(255,255,255,.6)", borderRadius: 100, margin: "0 auto 9px" }} />
              </div>
            </div>
            <div style={{ border: "1px solid rgba(21,21,26,.14)", borderRadius: 18, padding: "20px 22px", background: "#F6F5F1" }}>
              <div style={{ fontFamily: MONO, fontSize: 11, letterSpacing: ".1em", textTransform: "uppercase", color: "#565660", marginBottom: 12 }}>ReeF for Android{ANDROID ? ` · ${ANDROID.version}` : ""}</div>
              <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.55, color: "#3a3a42" }}>The same wallet in an app, opened by the same passkey. It isn&rsquo;t in the Play Store yet, so it installs from a file.</p>
              {ANDROID ? (
                <a data-magnetic className="rl-onink" href={ANDROID.url} style={{ display: "inline-flex", alignItems: "center", gap: 9, marginTop: 16, background: INK, fontWeight: 700, fontSize: 14, padding: "11px 18px", borderRadius: 100 }}>
                  <Icon name="receive" size={17} /> Download for Android
                </a>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* ARCHITECTURE */}
      <section id="arch" data-navdark style={{ position: "relative", zIndex: 2, background: INK, color: "#EAE7DF", padding: "clamp(70px,12vh,150px) clamp(18px,4vw,52px)" }}>
        <div style={{ maxWidth: 1480, margin: "0 auto" }}>
          <Eyebrow n="03" light>How it works</Eyebrow>
          <h2 data-reveal style={{ margin: "0 0 clamp(40px,6vh,72px)", fontWeight: 700, fontSize: "clamp(28px,4.2vw,60px)", lineHeight: 1.04, letterSpacing: "-.025em", maxWidth: 1000 }}>
            Nothing here is a balance in our database. <span style={{ color: "#7CFCD8" }}>Each part runs on Sui</span>, where anyone can check it.
          </h2>
          <div data-reveal style={{ borderTop: "1px solid rgba(234,231,223,.22)" }}>
            <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1.4fr .6fr", gap: 20, padding: "14px 4px", fontFamily: MONO, fontSize: 10.5, letterSpacing: ".12em", textTransform: "uppercase", color: FAINT, borderBottom: "1px solid rgba(234,231,223,.22)" }}>
              <span>What you do</span><span className="rl-hide-sm">What runs it</span><span style={{ textAlign: "right" }}>Status</span>
            </div>
            {PRIMITIVES.map((row) => {
              const sc: { color: string; border: string } = STATUS_COLORS[row.status] ?? { color: "#9A9AA6", border: "rgba(154,154,166,.45)" };
              return (
                <div key={row.cap} style={{ display: "grid", gridTemplateColumns: "1.4fr 1.4fr .6fr", gap: 20, padding: "18px 4px", borderBottom: "1px solid rgba(234,231,223,.12)", alignItems: "center" }}>
                  <span style={{ fontSize: "clamp(15px,1.5vw,19px)", fontWeight: 500 }}>{row.cap}</span>
                  <span className="rl-hide-sm" style={{ fontFamily: MONO, fontSize: 13, color: FAINT }}>{row.prim}</span>
                  <span style={{ textAlign: "right" }}>
                    <span style={{ fontFamily: MONO, fontSize: 11, letterSpacing: ".06em", textTransform: "uppercase", color: sc.color, border: `1px solid ${sc.border}`, padding: "4px 10px", borderRadius: 100, display: "inline-block" }}>{row.status}</span>
                  </span>
                </div>
              );
            })}
          </div>
          <p data-reveal style={{ margin: "clamp(24px,4vh,40px) 0 0", fontFamily: MONO, fontSize: 12, lineHeight: 1.7, color: FAINT, maxWidth: 640 }}>
            Live runs on Sui mainnet with real money. Preview runs on Sui testnet and may be reset. Planned isn&rsquo;t built yet.
          </p>
        </div>
      </section>

      {/* WHAT YOU CAN DO */}
      <section id="features" style={{ position: "relative", zIndex: 2, padding: "clamp(70px,12vh,150px) clamp(18px,4vw,52px)", maxWidth: 1480, margin: "0 auto" }}>
        <Eyebrow n="04">What you can do</Eyebrow>
        <h2 data-reveal style={{ margin: "0 0 clamp(40px,6vh,68px)", fontWeight: 700, fontSize: "clamp(28px,4.2vw,60px)", lineHeight: 1.04, letterSpacing: "-.025em", maxWidth: 1000 }}>
          Get <span style={{ color: "#0A84FF" }}>paid</span>, <span style={{ color: "#18C2C2" }}>send</span> and <span style={{ color: "#FF7A45" }}>cash out</span>, from one wallet.
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 1, background: "rgba(21,21,26,.14)", border: "1px solid rgba(21,21,26,.14)", borderRadius: 6, overflow: "hidden" }}>
          {FEATURES.map((f) => (
            <div key={f.t} data-reveal style={{ background: "#EAE7DF", padding: "clamp(26px,2.6vw,36px)", display: "flex", flexDirection: "column", gap: 14, minHeight: 220 }}>
              <span style={{ width: 44, height: 44, borderRadius: 13, background: f.bg, display: "flex", alignItems: "center", justifyContent: "center", color: INK }}><Icon name={f.icon} /></span>
              <h3 style={{ margin: "6px 0 0", fontWeight: 700, fontSize: "clamp(19px,1.6vw,23px)", letterSpacing: "-.02em" }}>{f.t}</h3>
              <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.55, color: "#3a3a42" }}>{f.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* STATUS */}
      <section id="status" style={{ position: "relative", zIndex: 2, padding: "0 clamp(18px,4vw,52px) clamp(70px,12vh,140px)", maxWidth: 1480, margin: "0 auto" }}>
        <Eyebrow n="05">Where it stands</Eyebrow>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(250px,1fr))", gap: 1, background: "rgba(21,21,26,.14)", border: "1px solid rgba(21,21,26,.14)", borderRadius: 6, overflow: "hidden" }}>
          {STATUSES.map((s, i) => (
            <div key={i} data-reveal style={{ background: "#EAE7DF", padding: 26, display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                <span style={{ width: 9, height: 9, borderRadius: "50%", background: s.color }} />
                <span style={{ fontFamily: MONO, fontSize: 11, letterSpacing: ".1em", textTransform: "uppercase", color: "#565660" }}>{s.label}</span>
              </div>
              <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.5, color: "#26262c" }}>{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FOOTER — links on top, giant wordmark cut off at the bottom (DeepBook
          style), sinking into a coral seabed */}
      <footer data-navdark style={{ position: "relative", zIndex: 2, background: "linear-gradient(180deg,#07090D 0%,#0A1420 55%,#06202F 100%)", color: "#EAE7DF", overflow: "hidden" }}>
        <div style={{ position: "relative", zIndex: 3, maxWidth: 1480, margin: "0 auto", padding: "clamp(50px,8vh,90px) clamp(18px,4vw,52px) 0" }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 30 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 18, maxWidth: 380 }}>
              <a data-magnetic className="rl-onink" href="#start" style={{ alignSelf: "flex-start", background: "#0A84FF", fontWeight: 700, fontSize: 16, padding: "15px 26px", borderRadius: 100, boxShadow: "0 12px 30px -10px rgba(10,132,255,.55)" }}>
                Create my wallet
              </a>
              <span style={{ fontFamily: MONO, fontSize: 11.5, letterSpacing: ".06em", lineHeight: 1.7, color: "rgba(234,231,223,.6)" }}>ReeF, formerly ATLANTIS: your dollars and your Sui apps in one place. No seed phrase, no network fee on dollars, and only you hold the key.</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, fontWeight: 700, fontSize: "clamp(17px,1.6vw,21px)", letterSpacing: "-.01em" }}>
              <a href="#reef-root">Home</a>
              <a href="#build">Why ReeF</a>
              <a href="#features">What it does</a>
              <a href="#arch">How it works</a>
              <a href="#status">Status</a>
              <a href="https://t.me/+hAmVJ0G74TA1MWVk" target="_blank" rel="noopener noreferrer" style={{ display: "flex", alignItems: "center", gap: 9, color: "#4DA2FF" }}>
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M22 2 11 13" />
                  <path d="M22 2 15 22l-4-9-9-4Z" />
                </svg>
                Telegram
              </a>
            </div>
          </div>
          <div style={{ marginTop: "clamp(30px,5vh,50px)", display: "flex", flexWrap: "wrap", gap: 18, justifyContent: "space-between", fontFamily: MONO, fontSize: 11, letterSpacing: ".08em", textTransform: "uppercase", color: "rgba(234,231,223,.55)" }}>
            <span>2026 © ReeF (ex ATLANTIS) · built on Sui</span>
          </div>
        </div>

        {/* The wordmark art carries its own dark background — screen-blend melts
            it into ours, the mask fades its top edge, and the negative bottom
            margin crops the letters at the page edge, behind the seabed. */}
        <div style={{ position: "relative", overflow: "hidden", marginTop: "clamp(10px,3vh,36px)" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/reef-wordmark.webp"
            alt="REEF"
            style={{ display: "block", width: "100%", marginTop: "-9%", marginBottom: "-16%", mixBlendMode: "screen", WebkitMaskImage: "linear-gradient(180deg,transparent 0,#000 22%,#000 100%)", maskImage: "linear-gradient(180deg,transparent 0,#000 22%,#000 100%)" }}
          />
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/reef-bed.webp" alt="" aria-hidden style={{ display: "block", width: "100%" }} />
          </div>
        </div>
      </footer>
    </div>
  );
}
