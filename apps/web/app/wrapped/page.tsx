"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { wrapped } from "@umbra/core";
import { useSignedInAddress } from "@/lib/account";
import { ReefMark } from "@/components/reef-mark";
import { Creature, PERSONAS } from "./creatures";

/**
 * Sui Wrapped (intodreef.xyz/wrapped): any Sui address's year on mainnet, as a
 * story you tap through. It reads public chain history through /api/wrapped,
 * counts it with `wrapped.summarise` (unit-tested in core), signs nothing and
 * shows no balance. `?a=0x…` or `?a=alice.sui` opens a wallet's story directly.
 */

const YEAR = wrapped.WRAPPED_YEAR;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const short = (a: string) => (a.startsWith("0x") && a.length > 20 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);
const num = (n: number) => n.toLocaleString("en-US");
const sui = (mist: number) => {
  const v = mist / 1e9;
  if (v === 0) return "0";
  return v >= 100 ? v.toFixed(0) : v >= 1 ? v.toFixed(2) : v.toFixed(v >= 0.01 ? 3 : 4);
};

type Theme = "sky" | "deep" | "coral" | "kelp" | "violet";

const CSS = `
.sw{--ink:#06131f;position:fixed;inset:0;z-index:40;background:radial-gradient(90vw 70vh at 50% 0%,#0b3f7a 0%,#06213b 45%,#030a12 100%);font-family:var(--font-expose),system-ui,sans-serif;display:flex;align-items:center;justify-content:center;overflow:hidden}
.sw *{box-sizing:border-box}
.sw-stage{position:relative;width:min(100vw,calc(100dvh*.5625),520px);height:min(100dvh,calc(520px/.5625));container-type:size;overflow:hidden;user-select:none;-webkit-user-select:none}
@media (min-width:560px){.sw-stage{border-radius:28px;box-shadow:0 30px 90px rgba(0,0,0,.6);height:min(calc(100dvh - 24px),calc(520px/.5625));width:min(100vw,calc((100dvh - 24px)*.5625),520px)}}
@media (max-aspect-ratio:9/17){.sw-stage{width:100vw;height:100dvh}}
.sw-slide{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:clamp(58px,9.5cqh,84px) clamp(18px,6cqw,28px) clamp(92px,13.5cqh,118px);text-align:center;color:var(--fg);background:var(--bg);animation:sw-in .45s cubic-bezier(.2,.8,.2,1)}
.sw-sky{--bg:linear-gradient(180deg,#d8f1ff 0%,#8dd6ff 45%,#3fb5ff 100%);--fg:#06131f;--soft:rgba(6,19,31,.7);--chip:rgba(255,255,255,.7)}
.sw-deep{--bg:radial-gradient(120% 70% at 60% -10%,#1470c8 0%,#0b3f7a 36%,#082440 64%,#06131f 100%);--fg:#fff;--soft:rgba(255,255,255,.74);--chip:rgba(255,255,255,.1)}
.sw-coral{--bg:linear-gradient(180deg,#ffd2bd 0%,#ff9a6e 45%,#ff5d7a 100%);--fg:#06131f;--soft:rgba(6,19,31,.72);--chip:rgba(255,255,255,.62)}
.sw-kelp{--bg:linear-gradient(180deg,#d7fff3 0%,#7cfcd8 40%,#18c2c2 100%);--fg:#06131f;--soft:rgba(6,19,31,.7);--chip:rgba(255,255,255,.66)}
.sw-violet{--bg:radial-gradient(120% 70% at 30% -10%,#b9a2ff 0%,#7a5cf0 40%,#3a2596 78%,#1c1250 100%);--fg:#fff;--soft:rgba(255,255,255,.78);--chip:rgba(255,255,255,.13)}
@keyframes sw-in{from{opacity:0;transform:scale(1.03)}to{opacity:1;transform:none}}
@keyframes sw-up{from{opacity:0;transform:translateY(26px)}to{opacity:1;transform:none}}
@keyframes sw-pop{0%{opacity:0;transform:scale(.6)}70%{transform:scale(1.06)}100%{opacity:1;transform:none}}
@keyframes sw-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-12px)}}
@keyframes sw-rise{from{transform:translateY(0);opacity:0}15%{opacity:.8}to{transform:translateY(-110vh);opacity:0}}
.sw-a{animation:sw-up .55s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i,0)*90ms + 120ms)}
.sw-p{animation:sw-pop .6s cubic-bezier(.2,.9,.3,1.2) both;animation-delay:calc(var(--i,0)*90ms + 150ms)}
.sw-f{animation:sw-float 5s ease-in-out infinite}
.sw-bars{position:absolute;top:14px;left:14px;right:14px;z-index:5;display:flex;gap:4px}
.sw-bars i{flex:1;height:3px;border-radius:2px;background:rgba(255,255,255,.38)}
.sw-bars i.on{background:#fff}
.sw-dark-bars i{background:rgba(6,19,31,.22)}.sw-dark-bars i.on{background:#06131f}
.sw-head{position:absolute;top:30px;left:18px;right:14px;z-index:5;display:flex;align-items:center;justify-content:space-between;color:var(--fg)}
.sw-brand{display:flex;align-items:center;gap:8px;font-weight:900;font-size:17px;letter-spacing:-.01em}
.sw-x{width:38px;height:38px;border-radius:19px;border:0;background:transparent;color:inherit;cursor:pointer;display:grid;place-items:center}
.sw-tap{position:absolute;top:80px;bottom:110px;z-index:4;border:0;background:transparent;cursor:pointer;-webkit-tap-highlight-color:transparent}
.sw-foot{position:absolute;left:18px;right:18px;bottom:22px;z-index:6;display:flex;gap:10px;align-items:center}
.sw-btn{height:clamp(46px,6.2cqh,54px);border-radius:27px;border:2.5px solid #06131f;background:#fff;color:#06131f;font-family:inherit;font-weight:900;font-size:16.5px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:9px;padding:0 22px;text-decoration:none;box-shadow:0 5px 0 #06131f;transition:transform .1s,box-shadow .1s}
.sw-btn:active{transform:translateY(4px);box-shadow:0 1px 0 #06131f}
.sw-btn.blue{background:#14aeff}
.sw-btn.round{width:54px;padding:0;flex:none}
.sw-btn:disabled{opacity:.55;cursor:default}
.sw-oval{display:inline-block;background:#fff;color:#06131f;border:3px solid #06131f;border-radius:50%;padding:.68em 1.28em;font-weight:900;font-size:clamp(17px,min(6.4cqw,3.5cqh),30px);line-height:1;text-transform:uppercase;letter-spacing:-.01em;box-shadow:0 6px 0 rgba(6,19,31,.9)}
.sw-box{display:inline-block;background:#fff;color:#06131f;border:3px solid #06131f;padding:15px 20px;font-weight:700;font-size:clamp(15px,min(5.4cqw,3cqh),25px);line-height:1.2;letter-spacing:-.015em;box-shadow:6px 6px 0 rgba(6,19,31,.9);max-width:92%}
.sw-k{font-family:var(--font-space-mono),monospace;font-size:11.5px;letter-spacing:.22em;text-transform:uppercase;color:var(--soft)}
.sw-huge{font-weight:900;font-size:clamp(56px,min(27cqw,15cqh),150px);line-height:.86;letter-spacing:-.05em}
.sw-big{font-weight:900;font-size:clamp(28px,min(11cqw,6.4cqh),56px);line-height:.95;letter-spacing:-.03em}
.sw-t{font-size:clamp(14px,min(4.6cqw,2.45cqh),20px);line-height:1.38;color:var(--soft);font-weight:500;max-width:30ch}
.sw-t b{color:var(--fg);font-weight:900}
.sw-chips{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}
.sw-chip{background:var(--chip);border-radius:999px;padding:9px 15px;font-weight:700;font-size:14.5px;backdrop-filter:blur(6px)}
.sw-chip b{font-weight:900}
.sw-months{display:flex;align-items:flex-end;gap:5px;height:min(170px,20cqh);width:100%;margin-top:clamp(10px,2.6cqh,22px)}
.sw-months div{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:6px}
.sw-months i{display:block;width:100%;border-radius:8px 8px 3px 3px;background:rgba(255,255,255,.3);min-height:4px;transform-origin:bottom;animation:sw-grow .7s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i)*45ms + 250ms)}
.sw-months i.top{background:#fff}
.sw-months span{font-family:var(--font-space-mono),monospace;font-size:9.5px;letter-spacing:.04em;color:var(--soft)}
@keyframes sw-grow{from{transform:scaleY(0)}to{transform:none}}
.sw-ticket{position:relative;width:100%;border:2.5px solid #06131f;border-radius:18px;padding:clamp(8px,1.6cqh,14px) 16px;color:#06131f;display:flex;align-items:center;gap:14px;text-align:left;box-shadow:0 5px 0 rgba(6,19,31,.9)}
.sw-ticket:before,.sw-ticket:after{content:"";position:absolute;top:50%;width:18px;height:18px;margin-top:-9px;border-radius:50%;background:var(--hole);border:2.5px solid #06131f}
.sw-ticket:before{left:-11px;clip-path:inset(0 0 0 50%)}.sw-ticket:after{right:-11px;clip-path:inset(0 50% 0 0)}
.sw-ticket em{font-style:normal;font-weight:900;font-size:clamp(24px,4cqh,34px);letter-spacing:-.03em;min-width:74px;text-align:right}
.sw-ticket b{display:block;font-weight:900;font-size:18px;text-transform:uppercase}
.sw-ticket small{display:block;font-size:13px;font-weight:500;opacity:.72;margin-top:1px}
.sw-list{width:100%;display:flex;flex-direction:column;gap:9px;margin-top:20px}
.sw-row{display:flex;align-items:center;gap:12px;background:var(--chip);border-radius:18px;padding:10px 14px;text-align:left;backdrop-filter:blur(6px)}
.sw-row .n{width:26px;height:26px;border-radius:13px;border:2px solid currentColor;display:grid;place-items:center;font-weight:900;font-size:13px;flex:none}
.sw-row b{flex:1;min-width:0;font-weight:900;font-size:19px;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-row span{font-family:var(--font-space-mono),monospace;font-size:12px;color:var(--soft);flex:none}
.sw-orb{border-radius:50%;display:grid;place-items:center;font-weight:900;color:#fff;border:3px solid rgba(255,255,255,.85);box-shadow:inset 0 -10px 22px rgba(0,0,0,.22),inset 0 8px 14px rgba(255,255,255,.35),0 10px 24px rgba(6,19,31,.25);flex:none}
.sw-orbs{position:relative;width:100%;height:min(230px,28cqh)}
.sw-art svg{width:auto;height:min(var(--h,230px),28cqh)}
.sw-ask{justify-content:safe center;overflow-y:auto;padding-bottom:clamp(20px,5cqh,60px)!important}
.sw-ask .sw-gap{margin-top:clamp(8px,2.6cqh,24px)}
.sw-ask .sw-bed{height:22%;opacity:.5}
.sw-ask .sw-note{color:rgba(255,255,255,.86);text-shadow:0 1px 6px #06131f}
.sw-orbs .sw-orb{position:absolute}
.sw-pill{width:100%;border-radius:999px;padding:13px 18px;font-weight:900;font-size:19px;display:flex;justify-content:space-between;align-items:center;border:2.5px solid #06131f;color:#06131f;box-shadow:0 4px 0 rgba(6,19,31,.9)}
.sw-pill span{font-family:var(--font-space-mono),monospace;font-size:12px;font-weight:400}
.sw-era{display:flex;width:100%;align-items:center;gap:14px;padding:12px 16px;border-radius:6px 22px 6px 6px;color:#06131f;text-align:left;border:2.5px solid #06131f}
.sw-era i{font-style:normal;font-family:var(--font-space-mono),monospace;font-weight:700;font-size:13px;letter-spacing:.12em;width:38px;text-transform:uppercase}
.sw-era b{font-weight:900;font-size:18px;text-transform:uppercase;letter-spacing:-.005em}
.sw-bub{position:absolute;border-radius:50%;border:2px solid rgba(255,255,255,.55);background:radial-gradient(circle at 30% 30%,rgba(255,255,255,.5),rgba(255,255,255,0) 62%);animation:sw-rise linear infinite;bottom:-40px;pointer-events:none}
.sw-bed{position:absolute;left:0;right:0;bottom:-10px;height:34%;background:url(/reef-bed.webp) center bottom/cover no-repeat;-webkit-mask-image:linear-gradient(180deg,transparent,#000 60%);mask-image:linear-gradient(180deg,transparent,#000 60%);pointer-events:none}
.sw-word{width:78%;max-width:340px;filter:drop-shadow(0 8px 0 rgba(3,22,44,.55))}
.sw-in{width:100%;height:clamp(46px,6.4cqh,56px);border-radius:28px;border:2.5px solid #06131f;background:#fff;color:#06131f;font-family:var(--font-space-mono),monospace;font-size:13.5px;padding:0 20px;outline:none;text-align:center}
.sw-err{font-size:14px;font-weight:700;color:#ffd2d2;min-height:20px}
.sw-card{width:100%;border-radius:26px;background:rgba(6,19,31,.55);border:2px solid rgba(255,255,255,.2);padding:22px 20px;color:#fff;text-align:left;backdrop-filter:blur(8px)}
.sw-card h3{margin:0;font-weight:900;font-size:27px;letter-spacing:-.02em;line-height:1}
.sw-stats{display:grid;grid-template-columns:1fr 1fr;gap:14px 12px;margin-top:18px}
.sw-stats small{display:block;font-family:var(--font-space-mono),monospace;font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:rgba(255,255,255,.6)}
.sw-stats b{display:block;font-weight:900;font-size:21px;letter-spacing:-.015em;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-note{font-size:12px;line-height:1.45;color:var(--soft);font-weight:500;max-width:34ch}
.sw-l,.sw-r{display:contents}
.sw-arrow{display:none}
/* A computer gets the whole window: words on the left, the picture on the right. */
@media (min-width:900px) and (min-aspect-ratio:5/4){
.sw-stage{width:100vw;height:100dvh;border-radius:0;box-shadow:none}
.sw-slide{padding:clamp(70px,12cqh,120px) clamp(90px,9cqw,200px) clamp(96px,14cqh,130px)}
.sw-two{flex-direction:row;gap:clamp(40px,7cqw,130px)}
.sw-two>.sw-l,.sw-two>.sw-r{display:flex;flex-direction:column;justify-content:center;flex:1 1 0;min-width:0;max-width:560px}
.sw-two>.sw-l{align-items:flex-start;text-align:left}
.sw-two>.sw-r{align-items:center}
.sw-huge{font-size:clamp(80px,min(22cqh,17cqw),250px)}
.sw-big{font-size:clamp(34px,8.5cqh,92px)}
.sw-t{font-size:clamp(16px,2.9cqh,25px);max-width:32ch}
.sw-oval{font-size:clamp(19px,4.2cqh,40px)}
.sw-box{font-size:clamp(17px,3.5cqh,32px)}
.sw-k{font-size:clamp(11.5px,1.7cqh,15px)}
.sw-note{font-size:clamp(12px,1.6cqh,14px)}
.sw-chip{font-size:clamp(14px,2cqh,18px);padding:.65em 1.1em}
.sw-months{height:min(360px,38cqh);gap:10px}
.sw-months span{font-size:12px}
.sw-orbs{height:min(360px,42cqh);max-width:440px}
.sw-art svg{height:min(340px,36cqh)}
.sw-ticket b,.sw-era b{font-size:clamp(17px,2.6cqh,23px)}
.sw-ticket em{font-size:clamp(26px,5cqh,46px)}
.sw-row b,.sw-pill{font-size:clamp(18px,2.7cqh,24px)}
.sw-card{max-width:600px;margin:0 auto;padding:clamp(18px,3.4cqh,32px)}
.sw-stats{grid-template-columns:1fr 1fr 1fr}
.sw-stats b{font-size:clamp(19px,3cqh,27px)}
.sw-bars{top:20px;left:34px;right:34px;gap:6px}.sw-bars i{height:4px}
.sw-head{top:40px;left:34px;right:28px}.sw-brand{font-size:21px}
.sw-foot{left:50%;right:auto;transform:translateX(-50%);width:min(460px,80cqw);bottom:clamp(18px,4cqh,36px)}
.sw-arrow{display:block;position:absolute;top:50%;margin-top:-26px;width:52px;height:52px;padding:13px;border-radius:50%;border:2.5px solid currentColor;opacity:.75;transition:opacity .15s,transform .15s}
.sw-tap:hover .sw-arrow{opacity:1;transform:scale(1.08)}
.sw-tap:first-of-type .sw-arrow{left:28px}.sw-tap:last-of-type .sw-arrow{right:28px}
.sw-bed{height:38%}
.sw-ask .sw-bed{height:34%;opacity:.7}
.sw-ask.sw-two>.sw-l{max-width:none;flex:1.15 1 0;align-items:flex-end;text-align:center}
.sw-ask.sw-two>.sw-l>*{align-self:center}
.sw-ask.sw-two>.sw-r{align-items:flex-start;text-align:left;max-width:460px}
.sw-ask .sw-huge{font-size:clamp(90px,min(30cqh,19cqw),300px)!important}
.sw-ask .sw-gap{margin-top:clamp(10px,2.4cqh,26px)}
.sw-ask.sw-two .sw-r>.sw-gap:first-child{margin-top:0}
.sw-in{text-align:left;font-size:15px}
}
`;

function Bubbles({ n = 7 }: { n?: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => {
        const size = 8 + ((i * 37) % 22);
        return <span key={i} className="sw-bub" style={{ left: `${(i * 53 + 9) % 94}%`, width: size, height: size, animationDuration: `${9 + ((i * 7) % 8)}s`, animationDelay: `${(i * 1.3) % 7}s` }} />;
      })}
    </>
  );
}

const ORB_COLOURS = ["#14aeff", "#ff8a5b", "#3fd6a4", "#a98bff", "#ff6f7d", "#ffc23f", "#18c2c2", "#5c7cff"];
function Orb({ name, size, i = 0, style }: { name: string; size: number; i?: number; style?: React.CSSProperties }) {
  const c = ORB_COLOURS[i % ORB_COLOURS.length]!;
  return (
    <div className="sw-orb sw-p" style={{ width: size, height: size, fontSize: size * 0.36, background: `radial-gradient(circle at 32% 28%, #fff8, transparent 46%), ${c}`, ["--i" as string]: i, ...style }}>
      {name.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "?"}
    </div>
  );
}

interface Slide {
  theme: Theme;
  /** On a wide screen: words on the left, the picture on the right. */
  two?: boolean;
  body: ReactNode;
}

function A({ i = 0, children, className = "", style }: { i?: number; children: ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <div className={`sw-a ${className}`} style={{ ["--i" as string]: i, ...style }}>
      {children}
    </div>
  );
}

const ORB_SPOTS = [
  { left: "30%", top: "8%", size: 118 },
  { left: "4%", top: "38%", size: 92 },
  { left: "62%", top: "40%", size: 100 },
  { left: "36%", top: "62%", size: 76 },
  { left: "72%", top: "4%", size: 66 },
  { left: "8%", top: "4%", size: 58 },
];

function buildSlides(s: wrapped.WrappedSummary, who: string, since: number | null): Slide[] {
  // `who` is the wallet's .sui name when it has one, else its address.
  const address = who;
  const named = s.apps.filter((a) => a.name) as (wrapped.WrappedApp & { name: string })[];
  const persona = PERSONAS[s.persona];
  const slides: Slide[] = [];

  slides.push({
    theme: "deep",
    body: (
      <>
        <Bubbles />
        <div className="sw-bed" />
        <A>
          <div className="sw-k">{short(address)}</div>
        </A>
        <A i={1} style={{ marginTop: 18 }}>
          <div className="sw-huge" style={{ color: "#14aeff" }}>
            {YEAR}
          </div>
        </A>
        <A i={2} style={{ marginTop: 20 }}>
          <span className="sw-oval">Sui Wrapped</span>
        </A>
        <A i={4} style={{ marginTop: 26 }}>
          <p className="sw-t">Your year on Sui, read straight from the chain. Tap to dive in.</p>
        </A>
      </>
    ),
  });

  if (s.total === 0) {
    slides.push({
      theme: "sky",
      body: (
        <>
          <A>
            <div className="sw-f sw-art">
              <Creature persona="drifter" size={200} />
            </div>
          </A>
          <A i={1}>
            <span className="sw-box">A quiet year under the surface</span>
          </A>
          <A i={2} style={{ marginTop: 20 }}>
            <p className="sw-t">
              This wallet sent <b>no transactions</b> on Sui mainnet in {YEAR}.{since ? ` It has been around since ${MONTHS_LONG[new Date(since).getMonth()]} ${new Date(since).getFullYear()}, though.` : ""} There is always next year.
            </p>
          </A>
        </>
      ),
    });
    return slides;
  }

  slides.push({
    theme: "sky",
    body: (
      <>
        <A>
          <span className="sw-box">{s.capped ? `You were busy. Here are your last ${num(s.total)}` : "First, the big number"}</span>
        </A>
        <A i={1} className="sw-p" style={{ marginTop: 26 }}>
          <div className="sw-huge">{num(s.total)}</div>
        </A>
        <A i={2}>
          <div className="sw-big" style={{ fontSize: "clamp(20px,min(7cqw,3.8cqh),32px)", marginTop: 6 }}>
            transactions
          </div>
        </A>
        <A i={3} style={{ marginTop: 24 }}>
          <div className="sw-chips">
            <span className="sw-chip">
              <b>{num(s.activeDays)}</b> active day{s.activeDays === 1 ? "" : "s"}
            </span>
            {s.longestStreak > 1 ? (
              <span className="sw-chip">
                <b>{s.longestStreak}</b>-day streak
              </span>
            ) : null}
            {/* Deleting objects pays storage back, so a wallet can end the year ahead on fees. */}
            <span className="sw-chip">{s.gas >= 0 ? <><b>{sui(s.gas)} SUI</b> in gas</> : <><b>{sui(-s.gas)} SUI</b> back in storage refunds</>}</span>
          </div>
        </A>
        {s.capped ? (
          <A i={4} style={{ marginTop: 16 }}>
            <p className="sw-note">This wallet sent more than we read, so every number here is from its most recent {num(s.total)} transactions.</p>
          </A>
        ) : null}
      </>
    ),
  });

  if (s.busiestMonth !== null) {
    const max = Math.max(...s.months);
    slides.push({
      theme: "violet",
    two: true,
      body: (
        <>
          <div className="sw-l">
<A>
            <span className="sw-oval">Your tides</span>
          </A>
          <A i={1} style={{ marginTop: 26 }}>
            <p className="sw-t">
              High tide was <b>{MONTHS_LONG[s.busiestMonth]}</b>, with <b>{num(s.months[s.busiestMonth]!)}</b> transactions.
            </p>
          </A>
          </div>
<div className="sw-r">
<div className="sw-months">
            {s.months.map((m, i) => (
              <div key={i}>
                <i className={i === s.busiestMonth ? "top" : ""} style={{ height: `${Math.max(3, (m / max) * 100)}%`, ["--i" as string]: i }} />
                <span>{MONTHS[i]![0]}</span>
              </div>
            ))}
          </div>
          {s.busiestDay ? (
            <A i={6} style={{ marginTop: 22 }}>
              <span className="sw-chip">
                Busiest day: <b>{new Date(s.busiestDay.at).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}</b> ({num(s.busiestDay.count)})
              </span>
            </A>
          ) : null}
</div>
        </>
      ),
    });
  }

  const r = s.rhythm;
  const late = r.evening + r.night;
  const parts: [string, string, number, string][] = [
    ["Morning", "5am to noon", r.morning, "#cfeeff"],
    ["Afternoon", "noon to 6pm", r.afternoon, "#ffe7a8"],
    ["Night", "6pm to 5am", late, "#d6ccff"],
  ];
  const top = [...parts].sort((a, b) => b[2] - a[2])[0]!;
  slides.push({
    theme: "coral",
    two: true,
    body: (
      <>
        <div className="sw-l">
<A>
          <span className="sw-oval">Your rhythm</span>
        </A>
        <A i={1} style={{ marginTop: 22, marginBottom: 18 }}>
          <p className="sw-t">
            You are a <b>{top[0].toLowerCase()}</b> swimmer.{r.night > s.total * 0.15 ? " And the reef saw you after midnight more than once." : ""}
          </p>
        </A>
        </div>
<div className="sw-r">
<div style={{ display: "flex", flexDirection: "column", gap: 13, width: "100%" }}>
          {parts.map(([label, hours, count, colour], i) => (
            <A key={label} i={i + 2}>
              <div className="sw-ticket" style={{ background: colour, ["--hole" as string]: "#ff8f72" }}>
                <div style={{ flex: 1 }}>
                  <b>{label}</b>
                  <small>{hours}</small>
                </div>
                <em>{Math.round((count / s.total) * 100)}%</em>
              </div>
            </A>
          ))}
        </div>
</div>
      </>
    ),
  });

  if (s.contracts > 0) {
    slides.push({
      theme: "sky",
    two: true,
      body: (
        <>
          <div className="sw-l">
<A>
            <span className="sw-box">
              You dived into {num(named.length || s.contracts)} {named.length ? `app${named.length === 1 ? "" : "s"}` : `contract${s.contracts === 1 ? "" : "s"}`} this year
            </span>
          </A>
          </div>
<div className="sw-r">
<div className="sw-orbs" style={{ marginTop: 26 }}>
            {(named.length ? named.map((a) => a.name) : s.apps.map((a) => a.module)).slice(0, ORB_SPOTS.length).map((name, i) => (
              <Orb key={name + i} name={name} size={ORB_SPOTS[i]!.size} i={i} style={{ left: ORB_SPOTS[i]!.left, top: ORB_SPOTS[i]!.top }} />
            ))}
          </div>
          <A i={7}>
            <p className="sw-note">
              {num(s.contracts)} contract{s.contracts === 1 ? "" : "s"} called in all. Apps are named by Sui&apos;s Move Registry; contracts it doesn&apos;t know aren&apos;t counted as apps.
            </p>
          </A>
</div>
        </>
      ),
    });
  }

  if (named.length >= 2) {
    slides.push({
      theme: "deep",
    two: true,
      body: (
        <>
          <Bubbles n={5} />
          <div className="sw-l">
<A>
            <span className="sw-oval">Your top apps</span>
          </A>
          <A i={1} style={{ marginTop: 20 }}>
            <Orb name={named[0]!.name} size={104} />
          </A>
          </div>
<div className="sw-r">
<div className="sw-list">
            {named.slice(0, 5).map((a, i) => (
              <A key={a.name} i={i + 2}>
                <div className="sw-row">
                  <div className="n">{i + 1}</div>
                  <b>{a.name}</b>
                  <span>{num(a.count)} tx</span>
                </div>
              </A>
            ))}
          </div>
</div>
        </>
      ),
    });
  }

  if (s.eras.length >= 2) {
    const tints = ["#bff3e4", "#e4d8ff", "#ffe9b0", "#ffc7c2", "#cfeeff", "#d9f7c4"];
    // At most five: the months where the favourite app changed, so it reads as eras.
    const changes = s.eras.filter((e, i) => i === 0 || e.app !== s.eras[i - 1]!.app).slice(0, 5);
    slides.push({
      theme: "kelp",
    two: true,
      body: (
        <>
          <div className="sw-l">
<A>
            <span className="sw-oval">Your eras</span>
          </A>
          <A i={1} style={{ marginTop: 20, marginBottom: 16 }}>
            <p className="sw-t">Zooming out, your year came in waves.</p>
          </A>
          </div>
<div className="sw-r">
<div style={{ display: "flex", flexDirection: "column", gap: 10, width: "100%" }}>
            {changes.map((e, i) => (
              <A key={e.month} i={i + 2}>
                <div className="sw-era" style={{ background: tints[i % tints.length] }}>
                  <i>{MONTHS[e.month]}</i>
                  <b>{e.app} era</b>
                </div>
              </A>
            ))}
          </div>
</div>
        </>
      ),
    });
  }

  if (s.coins.length) {
    const tints = ["#14aeff", "#7cfcd8", "#c9b8ff", "#e9eef3", "#ff9a8a"];
    slides.push({
      theme: "sky",
    two: true,
      body: (
        <>
          <div className="sw-l">
<A>
            <span className="sw-oval">Your coins</span>
          </A>
          <A i={1} style={{ marginTop: 20, marginBottom: 18 }}>
            <p className="sw-t">
              <b>{num(s.coins.length)}</b> different coin{s.coins.length === 1 ? "" : "s"} moved through this wallet. These moved most.
            </p>
          </A>
          </div>
<div className="sw-r">
<div style={{ display: "flex", flexDirection: "column", gap: 11, width: "100%" }}>
            {s.coins.slice(0, 5).map((c, i) => (
              <A key={c.symbol} i={i + 2}>
                <div className="sw-pill" style={{ background: tints[i % tints.length], width: `${100 - i * 5}%`, margin: "0 auto" }}>
                  {c.symbol}
                  <span>{num(c.count)} tx</span>
                </div>
              </A>
            ))}
          </div>
</div>
        </>
      ),
    });
  }

  if (since) {
    const d = new Date(since);
    const years = YEAR - d.getFullYear();
    slides.push({
      theme: "violet",
      body: (
        <>
          <Bubbles n={5} />
          <A>
            <div className="sw-k">Swimming since</div>
          </A>
          <A i={1} style={{ marginTop: 12 }}>
            <div className="sw-big">{MONTHS_LONG[d.getMonth()]}</div>
          </A>
          <A i={2} className="sw-p">
            <div className="sw-huge" style={{ fontSize: "clamp(56px,min(24cqw,14cqh),128px)" }}>
              {d.getFullYear()}
            </div>
          </A>
          <A i={3} style={{ marginTop: 22 }}>
            <p className="sw-t">
              {years <= 0 ? (
                <>
                  This was your <b>first year</b> on Sui. Welcome to the reef.
                </>
              ) : (
                <>
                  That makes this your <b>{["", "second", "third", "fourth", "fifth"][years] ?? `${years + 1}th`} year</b> on Sui. An old hand.
                </>
              )}
            </p>
          </A>
        </>
      ),
    });
  }

  slides.push({
    theme: "deep",
    body: (
      <>
        <Bubbles />
        <A>
          <span className="sw-box">So, what lives in this wallet?</span>
        </A>
        <A i={2} className="sw-p" style={{ marginTop: 10 }}>
          <div className="sw-f sw-art">
            <Creature persona={s.persona} size={230} />
          </div>
        </A>
        <A i={3}>
          <div className="sw-k">You are a</div>
        </A>
        <A i={4} style={{ marginTop: 6 }}>
          <div className="sw-big" style={{ color: persona.tint }}>
            {persona.name}
          </div>
        </A>
        <A i={5} style={{ marginTop: 14 }}>
          <p className="sw-t">{persona.line}</p>
        </A>
      </>
    ),
  });

  slides.push({
    theme: "deep",
    body: (
      <>
        <div className="sw-bed" style={{ opacity: 0.55 }} />
        <A>
          <span className="sw-oval" style={{ fontSize: 21, padding: "15px 30px" }}>
            Your {YEAR} on Sui
          </span>
        </A>
        <A i={1} style={{ marginTop: 20, width: "100%" }}>
          <div className="sw-card">
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ marginLeft: -8, marginTop: -6, marginBottom: -6 }}>
                <Creature persona={s.persona} size={86} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="sw-k" style={{ color: "rgba(255,255,255,.6)" }}>
                  {short(address)}
                </div>
                <h3 style={{ color: persona.tint, marginTop: 4 }}>{persona.name}</h3>
              </div>
            </div>
            <div className="sw-stats">
              <div>
                <small>Transactions</small>
                <b>{num(s.total)}</b>
              </div>
              <div>
                <small>Active days</small>
                <b>{num(s.activeDays)}</b>
              </div>
              <div>
                <small>Top app</small>
                <b>{named[0]?.name ?? "None named"}</b>
              </div>
              <div>
                <small>High tide</small>
                <b>{s.busiestMonth !== null ? MONTHS_LONG[s.busiestMonth] : "None"}</b>
              </div>
              <div>
                <small>Top coin</small>
                <b>{s.coins[0]?.symbol ?? "None"}</b>
              </div>
              <div>
                <small>Gas paid</small>
                <b>{sui(Math.max(s.gas, 0))} SUI</b>
              </div>
            </div>
          </div>
        </A>
        <A i={3} style={{ marginTop: 14 }}>
          <p className="sw-note" style={{ color: "rgba(255,255,255,.7)" }}>
            intodreef.xyz/wrapped
          </p>
        </A>
      </>
    ),
  });

  return slides;
}

// ---- the picture people post ----------------------------------------------------------

async function drawShareCard(s: wrapped.WrappedSummary, address: string): Promise<Blob | null> {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d");
  if (!g) return null;
  const family = getComputedStyle(document.body).fontFamily || "sans-serif";
  const font = (weight: number, size: number) => `${weight} ${size}px ${family}`;
  await document.fonts?.ready;

  const bg = g.createRadialGradient(W * 0.6, -120, 60, W * 0.6, 0, H * 0.95);
  bg.addColorStop(0, "#1470c8");
  bg.addColorStop(0.36, "#0b3f7a");
  bg.addColorStop(0.64, "#082440");
  bg.addColorStop(1, "#06131f");
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  // the coral bed, faded in from the bottom
  try {
    const bed = new Image();
    bed.src = "/reef-bed.webp";
    await bed.decode();
    const h = Math.round((W / bed.width) * bed.height * 1.9);
    const layer = document.createElement("canvas");
    layer.width = W;
    layer.height = h;
    const lg = layer.getContext("2d")!;
    lg.drawImage(bed, 0, 0, bed.width, bed.height, -W * 0.45, 0, W * 1.9, h);
    const fade = lg.createLinearGradient(0, 0, 0, h);
    fade.addColorStop(0, "rgba(0,0,0,0)");
    fade.addColorStop(0.6, "rgba(0,0,0,1)");
    lg.globalCompositeOperation = "destination-in";
    lg.fillStyle = fade;
    lg.fillRect(0, 0, W, h);
    g.globalAlpha = 0.85;
    g.drawImage(layer, 0, H - h + 30);
    g.globalAlpha = 1;
  } catch {
    /* the card is fine without it */
  }

  for (let i = 0; i < 14; i++) {
    const r = 10 + ((i * 37) % 26);
    g.beginPath();
    g.arc(((i * 211 + 90) % (W - 120)) + 60, ((i * 337 + 140) % 1300) + 80, r, 0, Math.PI * 2);
    g.strokeStyle = "rgba(160,225,255,.35)";
    g.lineWidth = 3;
    g.stroke();
  }

  g.textAlign = "center";
  g.fillStyle = "#7fd4ff";
  g.font = `400 30px monospace`;
  g.fillText(short(address).toUpperCase(), W / 2, 150);

  g.fillStyle = "#14aeff";
  g.font = font(900, 250);
  g.fillText(String(YEAR), W / 2, 380);

  // the oval
  g.save();
  g.translate(W / 2, 480);
  g.fillStyle = "#06131f";
  g.beginPath();
  g.ellipse(0, 12, 330, 84, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#fff";
  g.strokeStyle = "#06131f";
  g.lineWidth = 7;
  g.beginPath();
  g.ellipse(0, 0, 330, 84, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.fillStyle = "#06131f";
  g.font = font(900, 70);
  g.fillText("SUI WRAPPED", 0, 25);
  g.restore();

  const persona = PERSONAS[s.persona];
  g.fillStyle = "rgba(255,255,255,.7)";
  g.font = `400 30px monospace`;
  g.fillText("THIS WALLET IS A", W / 2, 690);
  g.fillStyle = persona.tint;
  g.font = font(900, 118);
  g.fillText(persona.name, W / 2, 810, W - 120);

  // the stats panel
  const px = 80;
  const py = 900;
  const pw = W - 160;
  const ph = 620;
  g.fillStyle = "rgba(6,19,31,.62)";
  g.strokeStyle = "rgba(255,255,255,.22)";
  g.lineWidth = 4;
  g.beginPath();
  g.roundRect(px, py, pw, ph, 54);
  g.fill();
  g.stroke();
  const named = s.apps.find((a) => a.name)?.name ?? "None named";
  const cells: [string, string][] = [
    ["TRANSACTIONS", num(s.total)],
    ["ACTIVE DAYS", num(s.activeDays)],
    ["TOP APP", named],
    ["HIGH TIDE", s.busiestMonth !== null ? MONTHS_LONG[s.busiestMonth]! : "None"],
    ["TOP COIN", s.coins[0]?.symbol ?? "None"],
    ["GAS PAID", `${sui(Math.max(s.gas, 0))} SUI`],
  ];
  g.textAlign = "left";
  cells.forEach(([label, value], i) => {
    const x = px + 60 + (i % 2) * (pw / 2 - 10);
    const y = py + 110 + Math.floor(i / 2) * 185;
    g.fillStyle = "rgba(255,255,255,.6)";
    g.font = `400 26px monospace`;
    g.fillText(label, x, y);
    g.fillStyle = "#fff";
    g.font = font(900, 62);
    g.fillText(value, x, y + 72, pw / 2 - 90);
  });

  g.textAlign = "center";
  g.fillStyle = "#fff";
  g.font = font(900, 54);
  g.fillText("ReeF", W / 2, 1650);
  g.fillStyle = "rgba(255,255,255,.82)";
  g.font = font(700, 38);
  g.fillText("Get yours at intodreef.xyz/wrapped", W / 2, 1712);

  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
}

// ---- the page -------------------------------------------------------------------------

type State = { step: "ask" } | { step: "reading"; address: string; read: number } | { step: "story"; address: string; name: string | null; summary: wrapped.WrappedSummary; since: number | null } | { step: "error"; message: string };

const DARK_INK: Theme[] = ["sky", "coral", "kelp"];

export default function WrappedPage() {
  const mine = useSignedInAddress();
  const [state, setState] = useState<State>({ step: "ask" });
  const [text, setText] = useState("");
  const [bad, setBad] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const [sharing, setSharing] = useState(false);
  const run = useRef(0);

  const read = useCallback(async (input: string) => {
    const raw = input.trim();
    if (!wrapped.parseWrappedInput(raw)) {
      setBad("Type a .sui name, or a Sui address starting with 0x.");
      return;
    }
    const id = ++run.current;
    setBad(null);
    setAt(0);
    setState({ step: "reading", address: raw, read: 0 });
    try {
      // A name becomes its address; an address picks up its .sui name if it has one.
      const whoRes = await fetch(`/api/wrapped/who?q=${encodeURIComponent(raw)}`);
      const who = (await whoRes.json().catch(() => null)) as { address?: string; name?: string | null; error?: string } | null;
      if (id !== run.current) return;
      if (!whoRes.ok || !who?.address) {
        setState({ step: "ask" });
        setBad(who?.error ?? "That can't be looked up right now. Try again in a moment.");
        return;
      }
      const address = who.address;
      const name = who.name ?? null;
      const rows: wrapped.WrappedRow[] = [];
      let before: string | null = null;
      let since: number | null = null;
      do {
        const res: Response = await fetch(`/api/wrapped?address=${address}${before ? `&before=${encodeURIComponent(before)}` : ""}`);
        const body = (await res.json().catch(() => null)) as { rows?: wrapped.WrappedRow[]; older?: string | null; since?: number | null; error?: string } | null;
        if (!res.ok || !body?.rows) throw new Error(body?.error ?? "Sui's history can't be read right now. Try again in a moment.");
        if (id !== run.current) return;
        rows.push(...body.rows);
        if (typeof body.since === "number") since = body.since;
        before = body.older ?? null;
        setState({ step: "reading", address, read: rows.length });
      } while (before && rows.length < wrapped.WRAPPED_MAX_TX);
      let names: Record<string, string> = {};
      try {
        const res = await fetch("/api/wrapped/names", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ packages: wrapped.packagesToName(rows) }) });
        names = ((await res.json()) as { names?: Record<string, string> }).names ?? {};
      } catch {
        /* the story still works with no app names */
      }
      if (id !== run.current) return;
      const summary = wrapped.summarise(rows, names, { offsetMinutes: -new Date().getTimezoneOffset(), capped: Boolean(before) });
      setState({ step: "story", address, name, summary, since });
      window.history.replaceState(null, "", `/wrapped?a=${encodeURIComponent(name ?? address)}`);
    } catch (e) {
      if (id === run.current) setState({ step: "error", message: e instanceof Error ? e.message : "Something went wrong. Try again." });
    }
  }, []);

  // A link to someone's story opens it.
  useEffect(() => {
    const a = new URLSearchParams(window.location.search).get("a");
    if (a) {
      setText(a);
      void read(a);
    }
  }, [read]);

  const slides = useMemo(() => (state.step === "story" ? buildSlides(state.summary, state.name ?? state.address, state.since) : []), [state]);
  const last = slides.length - 1;
  const go = useCallback((d: number) => setAt((i) => Math.min(Math.max(i + d, 0), slides.length - 1)), [slides.length]);

  useEffect(() => {
    if (state.step !== "story") return;
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowRight", " ", "Enter"].includes(e.key)) go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state.step, go]);

  const reset = () => {
    run.current++;
    setState({ step: "ask" });
    setAt(0);
    window.history.replaceState(null, "", "/wrapped");
  };

  async function share(download: boolean) {
    if (state.step !== "story" || sharing) return;
    setSharing(true);
    try {
      const blob = await drawShareCard(state.summary, state.name ?? state.address);
      if (!blob) return;
      const file = new File([blob], `sui-wrapped-${YEAR}.png`, { type: "image/png" });
      const words = `My ${YEAR} on Sui: ${num(state.summary.total)} transactions, and apparently I'm a ${PERSONAS[state.summary.persona].name}. Get yours:`;
      const url = "https://intodreef.xyz/wrapped";
      if (!download && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: `${words} ${url}` }).catch(() => undefined);
      } else {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = file.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 4000);
        if (!download) window.open(`https://x.com/intent/post?text=${encodeURIComponent(words)}&url=${encodeURIComponent(url)}`, "_blank", "noopener");
      }
    } finally {
      setSharing(false);
    }
  }

  const theme: Theme = state.step === "story" ? slides[at]!.theme : "deep";
  const darkInk = DARK_INK.includes(theme);

  return (
    <main className="sw">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className="sw-stage">
        {state.step === "story" ? (
          <>
            <div key={at} className={`sw-slide sw-${theme}${slides[at]!.two ? " sw-two" : ""}`}>
              {slides[at]!.body}
            </div>
            <div className={`sw-bars${darkInk ? " sw-dark-bars" : ""}`}>
              {slides.map((_, i) => (
                <i key={i} className={i <= at ? "on" : ""} />
              ))}
            </div>
            <div className="sw-head" style={{ ["--fg" as string]: darkInk ? "#06131f" : "#fff" }}>
              <div className="sw-brand">
                <ReefMark size={22} tone={darkInk ? "current" : "white"} /> ReeF
              </div>
              <button className="sw-x" aria-label="Close" onClick={reset}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
                  <path d="M5 5l14 14M19 5L5 19" />
                </svg>
              </button>
            </div>
            <button className="sw-tap" style={{ left: 0, width: "32%", color: darkInk ? "#06131f" : "#fff", visibility: at === 0 ? "hidden" : "visible" }} aria-label="Back" onClick={() => go(-1)}>
              <svg className="sw-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
            </button>
            <button className="sw-tap" style={{ right: 0, width: "68%", color: darkInk ? "#06131f" : "#fff", visibility: at === last ? "hidden" : "visible" }} aria-label="Next" onClick={() => go(1)}>
              <svg className="sw-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>
            </button>
            <div className="sw-foot">
              <button className="sw-btn round" aria-label="Save the picture" disabled={sharing} onClick={() => void share(true)}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />
                </svg>
              </button>
              <button className="sw-btn" style={{ flex: 1 }} disabled={sharing} onClick={() => void share(false)}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 5l7 6-7 6v-4c-5 0-8 1-11 5 1-7 5-11 11-11V5z" />
                </svg>
                {sharing ? "Making your card…" : "Share"}
              </button>
              {at === last ? (
                <a className="sw-btn blue" href="/">
                  Get ReeF
                </a>
              ) : null}
            </div>
          </>
        ) : (
          <div className={`sw-slide sw-deep sw-ask${state.step === "reading" ? "" : " sw-two"}`}>
            <Bubbles />
            <div className="sw-bed" />
            {state.step === "reading" ? (
              <>
                <div className="sw-f">
                  <ReefMark size={76} tone="ocean" />
                </div>
                <A i={1} style={{ marginTop: 30 }}>
                  <span className="sw-box">Diving through your year…</span>
                </A>
                <A i={2} style={{ marginTop: 24 }}>
                  <div className="sw-big">{num(state.read)}</div>
                  <p className="sw-t" style={{ marginTop: 6 }}>
                    transactions found so far
                  </p>
                </A>
                <A i={3} style={{ marginTop: 18 }}>
                  <p className="sw-note">A busy wallet takes up to a minute. Nothing is being signed: this only reads public history.</p>
                </A>
                <button className="sw-btn" style={{ position: "relative", zIndex: 6, marginTop: 26 }} onClick={reset}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                <div className="sw-l">
                <A>
                  <div className="sw-k">The year on Sui, by ReeF</div>
                </A>
                <A i={1} className="sw-gap">
                  <div className="sw-huge" style={{ color: "#14aeff", fontSize: "clamp(52px,min(25cqw,13cqh),136px)" }}>
                    {YEAR}
                  </div>
                </A>
                <A i={2} className="sw-gap">
                  <span className="sw-oval">Sui Wrapped</span>
                </A>
                </div>
                <div className="sw-r">
                <A i={3} className="sw-gap">
                  <p className="sw-t">Type a .sui name or paste any Sui address and see its year: the apps, the coins, the rhythm, and which reef creature it is.</p>
                </A>
                <form
                  className="sw-gap"
                  style={{ width: "100%", display: "flex", flexDirection: "column", gap: 12, position: "relative", zIndex: 6 }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void read(text);
                  }}
                >
                  <input className="sw-in" value={text} onChange={(e) => setText(e.target.value)} placeholder="name.sui or 0x…" spellCheck={false} autoCapitalize="none" autoCorrect="off" aria-label="A .sui name or a Sui address" />
                  <button className="sw-btn blue" type="submit">
                    Unwrap my year
                  </button>
                  {mine ? (
                    <button className="sw-btn" type="button" onClick={() => void read(mine)}>
                      Use my ReeF wallet
                    </button>
                  ) : null}
                  <div className="sw-err">{state.step === "error" ? state.message : bad}</div>
                </form>
                <p className="sw-note" style={{ position: "relative", zIndex: 6 }}>
                  Mainnet only. It reads public history and signs nothing.
                </p>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
