"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { claimLink, wallet } from "@umbra/core";
import { DESIGNS, NEUTRAL, SHEET_ROOM, faded, pagePoster } from "@/lib/claim-art/poster";
import { usePasskeySignIn } from "@/lib/passkey-sign-in";
import { passkeyRpId } from "@/lib/passkey";
import type { LinkFacts } from "@/lib/server/claim-link";
import { useClaimFlow, type ClaimFlow, type ShortLink } from "@/lib/use-claim";
import { sendErrorMessage, walletClient } from "@/lib/wallet";
import { InviteTerms } from "./invite-terms";
import { OpenOutside } from "./open-outside";
import { RollingText, zeroed } from "./rolling";
import { Button, Input, Spinner } from "./ui";
import { noteJustNow } from "./wallet-done";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const useBrowserLayout = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** What to call the money in a button: the amount, or "it" when there are two coins and the button would burst. */
const itsName = (amount: string | null) => (amount && !amount.includes(" + ") && amount.length <= 12 ? amount : "it all");

/**
 * Where a claim link opens: the poster from the preview picture, tearing open on
 * the money. The person may never have heard of ReeF, so they see what they got
 * first, and are asked for nothing until they want it.
 *
 * Leaving this page is always a full page load (plain links, not the router):
 * its headers are stricter than the rest of the app's.
 */
export function ClaimPage({ path, short: found, facts }: { path: string; short: ShortLink | null; facts: LinkFacts | null }) {
  const flow = useClaimFlow(path, found, facts);
  const { view, link, amount, mine, isMaker, look } = flow;
  const [where, setWhere] = useState(false);
  const from = link?.from ?? null;
  const whose = from ? `“${from}” sent you money` : "Someone sent you money";

  const gone = view.name === "gone";
  const dull = view.name === "broken" || view.name === "nothing";
  // The tear waits for the money to be known. A surprise waits for a tap; anything else opens by itself after a beat.
  const [unsealed, setUnsealed] = useState(false);
  const known = view.name === "waiting";
  useEffect(() => {
    if (!known || unsealed || (look.surprise && !isMaker)) return;
    const timer = setTimeout(() => setUnsealed(true), 750);
    return () => clearTimeout(timer);
  }, [known, unsealed, look.surprise, isMaker]);

  const open = view.name === "claiming" || view.name === "opening" ? false : known ? unsealed : true;
  const closedLine = view.name === "claiming" ? "Moving it to your wallet" : known ? (look.surprise ? `${whose}. Tap to open` : whose) : "Opening";
  const design = dull ? NEUTRAL : gone ? faded(DESIGNS[look.card]) : DESIGNS[look.card];

  let inside: ReactNode = null;
  if (known || view.name === "claiming") {
    inside =
      where && !isMaker ? (
        <Where flow={flow} onBack={() => setWhere(false)} />
      ) : (
        <>
          <h1 className="text-[17px] font-bold">{whose}</h1>
          <Amount text={amount ?? ""} roll={unsealed} />
          {link?.note ? <blockquote className="mx-auto mt-4 max-w-[320px] text-[18px] font-medium leading-snug [text-wrap:balance]">&ldquo;{link.note}&rdquo;</blockquote> : null}
          {flow.error ? <Trouble>{flow.error}</Trouble> : null}
          {isMaker ? (
            <>
              <a href="/wallet/link" className="mt-6 flex h-14 items-center justify-center rounded-full bg-ink text-base font-semibold text-on-ink">
                See your links
              </a>
              <p className="mt-3 text-[13.5px] leading-relaxed">This is your own link. It opens for the first person who takes it.</p>
            </>
          ) : (
            <>
              <Button size="lg" className="mt-6 w-full" onClick={() => (mine ? void flow.claim(mine) : setWhere(true))}>
                Take {itsName(amount)}
              </Button>
              {mine ? (
                <button type="button" className="mt-1.5 h-11 w-full text-sm font-semibold underline underline-offset-4" onClick={() => setWhere(true)}>
                  Goes to {short(mine)}. Use another wallet
                </button>
              ) : (
                <p className="mt-3 text-[13.5px] font-medium">Nothing to pay, no app, no password.</p>
              )}
              <p className="mt-2 text-[12.5px] leading-relaxed">
                It&apos;s yours once you take it; until then the sender can take it back.{from ? " The name was typed by the sender." : ""}
              </p>
            </>
          )}
        </>
      );
  } else if (view.name === "done") {
    inside = (
      <>
        <svg className="claim-tick mx-auto h-14 w-14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" aria-hidden>
          <path d="M3.500 12.500 9.500 18.500 21 6" pathLength={1} />
        </svg>
        <Amount text={view.amount} />
        <h1 className="mt-1 text-[38px] font-black leading-none tracking-[-0.035em]">{view.amount.includes(" + ") ? "are yours" : "is yours"}</h1>
        {view.mine ? (
          <>
            <Button
              size="lg"
              className="mt-7 w-full"
              onClick={() => {
                noteJustNow(`Got ${view.amount}${from ? ` from ${from}` : ""} just now`);
                window.location.assign("/wallet");
              }}
            >
              Open my wallet
            </Button>
            <a href="/wallet/cashout" className="mt-1.5 flex h-11 items-center justify-center text-sm font-semibold underline underline-offset-4">
              Send it to a Nigerian bank
            </a>
            <p className="mt-1.5 text-[12.5px] leading-relaxed">Your fingerprint or face opens it. If you ever delete this passkey, nobody can open the wallet again, not even ReeF.</p>
          </>
        ) : (
          <>
            <p className="mt-3 text-[15px]">It went to {short(view.to)}.</p>
            <a href="/" className="mt-6 flex h-14 items-center justify-center rounded-full bg-ink text-base font-semibold text-on-ink">
              What is ReeF?
            </a>
          </>
        )}
      </>
    );
  } else if (gone) {
    const you = view.byMe !== null;
    inside = (
      <>
        <h1 className="text-[34px] font-black leading-[1.02] tracking-[-0.035em] [text-wrap:balance]">
          {you ? `You already got ${view.byMe || "this"}` : view.how === "returned" ? "The sender took this back" : "Already collected"}
        </h1>
        <p className="mx-auto mt-3 max-w-[300px] text-[15px] leading-relaxed">
          {you ? "It's in the wallet you chose." : view.how === "returned" ? "Nothing is left in it. Ask them for a new one." : `Someone took it${view.at ? ` on ${new Date(view.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : ""}${view.who ? `, into ${short(view.who)}` : ""}. Each link works once.`}
        </p>
        <Home signedIn={mine !== null} />
      </>
    );
  } else if (view.name !== "opening") {
    inside = (
      <>
        <h1 className="text-[30px] font-black leading-[1.05] tracking-[-0.03em]">{view.name === "broken" ? "This link won't open" : view.name === "nothing" ? "Nothing in here yet" : "Can't check it right now"}</h1>
        <p className="mx-auto mt-3 max-w-[320px] text-[15px] leading-relaxed">
          {view.name === "broken" ? view.message : view.name === "nothing" ? "If it was only just made, give it a few seconds. This page keeps looking." : "The network isn't answering. If there's money in it, it's safe. This page keeps trying."}
        </p>
        <Home signedIn={mine !== null} />
      </>
    );
  }

  return (
    <Poster design={view.name === "done" ? { ...design, wide: ["ALL YOURS"], tall: ["ALL", "YOURS"] } : design} open={open} closedLine={closedLine} busy={view.name === "claiming"} onOpen={known && !unsealed ? () => setUnsealed(true) : undefined}>
      {inside}
    </Poster>
  );
}

const Home = ({ signedIn }: { signedIn: boolean }) => (
  <a href={signedIn ? "/wallet" : "/"} className="mt-6 flex h-14 items-center justify-center rounded-full bg-ink text-base font-semibold text-on-ink">
    {signedIn ? "Open my wallet" : "What is ReeF?"}
  </a>
);

/** Something went wrong, said in the card's own ink: red would vanish on half of these colours. */
const Trouble = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="mt-4 flex items-start gap-2.5 rounded-2xl border-2 border-current p-3.5 text-left text-[14px] font-semibold leading-snug">
    <svg className="mt-px h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.500v5M12 16.300v.1" />
    </svg>
    {children}
  </p>
);

/** The amount, as large as the screen allows, its digits rolling into place. A second coin goes underneath. */
function Amount({ text, roll = false }: { text: string; roll?: boolean }) {
  return (
    <p className="mt-2 font-black leading-[0.95] tracking-[-0.018em]" aria-label={text}>
      {text.split(" + ").map((line, i) => {
        const size = Math.min(i ? 54 : 104, 330 / (line.length * 0.52));
        return (
          <span key={i} aria-hidden className="flex items-baseline justify-center" style={{ fontSize: size }}>
            {i ? <span className="mr-[0.15em]">+</span> : null}
            {roll ? <RollingText text={line} from={zeroed(line)} /> : line}
          </span>
        );
      })}
    </p>
  );
}

/**
 * The poster, filling the screen, with a tear across it. Closed, the tear is a
 * strip with one line on it; open, the lower sheet slides down to make room for
 * what is inside. The sheets are drawn once for the screen's size and only
 * moved after that.
 */
function Poster({ design, open, closedLine, busy, onOpen, children }: { design: (typeof DESIGNS)["cash"]; open: boolean; closedLine: string; busy: boolean; onOpen?: () => void; children: ReactNode }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [tall, setTall] = useState(0);
  const content = useRef<HTMLDivElement>(null);
  useBrowserLayout(() => {
    const read = () => setSize((was) => (was && was.w === window.innerWidth && Math.abs(was.h - window.innerHeight) < 120 ? was : { w: window.innerWidth, h: window.innerHeight }));
    read();
    window.addEventListener("resize", read);
    const box = content.current!;
    const watch = new ResizeObserver(() => setTall(box.offsetHeight));
    watch.observe(box);
    return () => {
      window.removeEventListener("resize", read);
      watch.disconnect();
    };
  }, []);
  const said = design.tall.join();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const art = useMemo(() => (size ? pagePoster(design, size.w, size.h) : null), [design.sheet, design.words, said, size?.w, size?.h]);

  const lean = size ? Math.tan((Math.abs(design.tilt) * Math.PI) / 180) * Math.min(size.w, 520) * 0.5 : 0;
  const topAt = art?.topAt ?? 140;
  const strip = 74;
  const edge = open ? topAt + tall : topAt + strip;
  const colours = {
    background: design.inside,
    color: design.ink,
    "--ink": design.ink,
    "--on-ink": design.inside,
    "--ink-soft": design.ink,
    "--ink-faint": design.ink,
    "--danger": design.ink,
    "--surface-glass": "transparent",
    "--glass-border": `color-mix(in srgb, ${design.ink} 45%, transparent)`,
    "--surface-muted": `color-mix(in srgb, ${design.ink} 10%, transparent)`,
    minHeight: `max(100dvh, ${topAt + tall + 90}px)`,
  } as CSSProperties;
  return (
    <main className="claim relative overflow-hidden" style={colours} onClick={onOpen} data-open={open}>
      {art && size ? (
        <>
          <svg aria-hidden className="pointer-events-none absolute left-0 top-0" width={size.w} height={size.h * 2} dangerouslySetInnerHTML={{ __html: art.liner }} />
          <svg aria-hidden className="pointer-events-none absolute left-0 top-0 z-10" width={size.w} height={topAt + 140} dangerouslySetInnerHTML={{ __html: art.top }} />
          <svg
            aria-hidden
            className="claim-slide pointer-events-none absolute left-0 top-0 z-10"
            width={size.w}
            height={size.h + 700}
            style={{ transform: `translate3d(0, ${edge - SHEET_ROOM}px, 0)` }}
            dangerouslySetInnerHTML={{ __html: art.bottom }}
          />
        </>
      ) : (
        <div aria-hidden className="absolute inset-0 z-20" style={{ background: design.sheet }} />
      )}
      {/* the strip while it is closed */}
      <div className="claim-strip absolute inset-x-0 z-20 flex items-center justify-center gap-2.5 px-4" style={{ top: topAt, height: strip, transform: `skewY(${design.tilt}deg)`, opacity: open || !art ? 0 : 1, pointerEvents: open ? "none" : undefined }}>
        {busy ? <Spinner /> : null}
        {onOpen ? (
          <button type="button" className="h-11 text-[17px] font-bold" onClick={onOpen}>
            {closedLine}
          </button>
        ) : (
          <span role="status" className="text-[17px] font-bold">
            {closedLine}
          </span>
        )}
      </div>
      <div
        ref={content}
        inert={!open}
        className="claim-inside relative mx-auto w-full max-w-[430px] px-6 text-center"
        style={{ marginTop: topAt, paddingTop: 44 + lean, paddingBottom: 40 + lean, opacity: open ? 1 : 0 }}
      >
        {children}
      </div>
    </main>
  );
}

/** "Where should it go?": a new wallet, the one they have, or somebody else's kind. */
function Where({ flow, onBack }: { flow: ClaimFlow; onBack: () => void }) {
  const [elsewhere, setElsewhere] = useState(false);
  const signIn = usePasskeySignIn();
  const { mine, amount } = flow;
  // They tapped to take the money, then made or opened a wallet for it: carry on, with nothing more to tap.
  const had = useRef(mine);
  useEffect(() => {
    if (!mine || had.current === mine) return;
    had.current = mine;
    onBack();
    void flow.claim(mine);
  }, [mine, flow, onBack]);

  const { blocker, step, doing, error } = signIn;
  const busy = doing !== null;
  const it = itsName(amount);
  const title = (text: string) => (
    <div className="relative">
      <button type="button" aria-label="Back" disabled={busy} onClick={step.name !== "choose" ? signIn.startOver : elsewhere ? () => setElsewhere(false) : onBack} className="absolute -left-2 -top-1 grid h-11 w-11 place-items-center rounded-full disabled:opacity-40">
        <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M19 12H5M11 18l-6-6 6-6" />
        </svg>
      </button>
      <h1 className="px-10 text-[30px] font-black leading-[1.05] tracking-[-0.03em] [text-wrap:balance]">{text}</h1>
    </div>
  );
  if (elsewhere) return <Elsewhere flow={flow} title={title} onBack={onBack} />;
  return (
    <>
      {title(step.name === "made" ? "Your wallet is made" : step.name === "picked" ? "Found your wallet" : "Where should it go?")}
      {blocker === "in-app" ? (
        <div className="mt-4 text-left">
          <OpenOutside why="Your money is safe. A ReeF wallet opens with your fingerprint or face, and" />
        </div>
      ) : blocker === "unsupported" || blocker === "no-site" ? (
        <p className="mt-4 text-[15px] leading-relaxed">This browser can&apos;t open a ReeF wallet. Copy the link into an up-to-date Chrome or Safari, on a phone or computer with a screen lock.</p>
      ) : blocker === "wrong-site" ? (
        <p className="mt-4 text-[15px] leading-relaxed">Wallets live at {passkeyRpId()}. Open this link there.</p>
      ) : step.name === "made" || step.name === "picked" ? (
        <>
          <p className="mt-3 text-[15px] leading-relaxed">{step.name === "made" ? "One more touch proves it opens. Then the money goes straight in." : "Confirm once more with the same fingerprint or face. Then the money goes straight in."}</p>
          <Button size="lg" className="mt-5 w-full" disabled={busy} onClick={step.name === "made" ? signIn.check : signIn.open}>
            {busy ? <Spinner /> : null}
            {busy ? "One moment…" : `Put ${it} in`}
          </Button>
        </>
      ) : (
        <>
          <p className="mt-3 text-[15px] leading-relaxed">A wallet on this phone, opened by your fingerprint or face. No app, no password, nothing to write down. Do this on your own phone.</p>
          <Button size="lg" className="mt-5 w-full" disabled={busy || blocker === "unknown"} onClick={signIn.create}>
            {doing === "create" ? <Spinner /> : null}
            Make my wallet
          </Button>
          <Button size="lg" variant="outline" className="mt-2.5 w-full border-2 shadow-none" disabled={busy || blocker === "unknown"} onClick={signIn.find}>
            {doing === "find" ? <Spinner /> : null}I have a ReeF wallet
          </Button>
          <InviteTerms className="mt-4 text-[14px] leading-snug" />
        </>
      )}
      {error ? <Trouble>{error}</Trouble> : null}
      {step.name === "choose" ? (
        <button type="button" disabled={busy} onClick={() => setElsewhere(true)} className="mt-2 h-11 w-full text-sm font-semibold underline underline-offset-4">
          Send it to another Sui wallet
        </button>
      ) : null}
    </>
  );
}

/** A wallet that isn't ReeF's: an address or a .sui name. Needs no passkey, so it works in any browser. */
function Elsewhere({ flow, title, onBack }: { flow: ClaimFlow; title: (text: string) => ReactNode; onBack: () => void }) {
  const [to, setTo] = useState("");
  const [found, setFound] = useState<wallet.Recipient | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hint = wallet.recipientHint(to);
  const look = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      setFound(await wallet.resolveRecipient(walletClient!, to));
    } catch (e) {
      setError(sendErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }, [to]);
  if (found) {
    return (
      <>
        {title("Send it there?")}
        {found.name ? <p className="mt-4 text-[19px] font-bold">{found.name}</p> : null}
        <code className="mt-3 block break-all rounded-2xl bg-surface-muted p-3.5 text-left font-mono text-[13px] leading-relaxed">{found.address}</code>
        <p className="mt-3 text-[13.5px] leading-relaxed">This can&apos;t be undone, so check it. Don&apos;t use an exchange&apos;s address: some don&apos;t credit this kind of payment.</p>
        <Button
          size="lg"
          className="mt-4 w-full"
          onClick={() => {
            onBack();
            void flow.claim(found.address);
          }}
        >
          Send it there
        </Button>
        <button type="button" onClick={() => setFound(null)} className="mt-1.5 h-11 w-full text-sm font-semibold underline underline-offset-4">
          Change it
        </button>
      </>
    );
  }
  return (
    <>
      {title("Which wallet?")}
      <Input
        autoFocus
        className="mt-5 h-14 border-2 font-mono text-[14px] placeholder:text-current placeholder:opacity-60"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        placeholder="name.sui or 0x… address"
        aria-label="The wallet's address or .sui name"
        value={to}
        onChange={(e) => (setTo(e.target.value), setError(null))}
      />
      {hint && hint.state !== "ok" ? <p className="mt-2 text-left text-[13px] font-medium">{hint.text}</p> : null}
      {error ? <Trouble>{error}</Trouble> : null}
      <Button size="lg" className="mt-4 w-full" disabled={busy || !to.trim() || hint?.state === "problem" || hint?.state === "typing"} onClick={look}>
        {busy ? <Spinner /> : null}
        {busy ? "Looking it up…" : "Next"}
      </Button>
    </>
  );
}
