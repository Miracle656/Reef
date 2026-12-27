"use client";

import { useEffect, useState, type ReactNode } from "react";
import { toBase64 } from "@mysten/sui/utils";
import type { apps } from "@umbra/core";
import { ems } from "@/lib/big-type";
import type { MiniApp } from "@/lib/miniapp";
import { cn } from "@/lib/utils";
import { Big, Fact, GLYPH, Glyph, Job, JobEnd, Notice, Wrong } from "./job";
import { MiniAppIcon } from "./miniapp-grid";
import { Button, Spinner } from "./ui";

/** What an app has asked for and the person hasn't answered yet. */
export type Asked =
  | { kind: "connect"; id: number }
  | { kind: "message"; id: number; bytes: Uint8Array; text: string | null }
  | { kind: "transaction"; id: number; execute: boolean; prepared: apps.PreparedAppTx | null; error: string | null }
  | { kind: "link"; id: number; url: string };

const Statement = ({ children }: { children: ReactNode }) => <p className="max-w-[640px] text-[42px] font-black leading-none tracking-[-0.03em] [overflow-wrap:anywhere] [text-wrap:balance] md:text-[60px]">{children}</p>;

/** Who is asking. An app can call itself anything, so its web address is always here, whole. */
const From = ({ app, host }: { app: MiniApp; host: string }) => (
  <p className="mb-5 flex items-center gap-3">
    <MiniAppIcon app={app} size={48} />
    <b className="min-w-0 text-[18px] font-black leading-tight tracking-[-0.015em] [overflow-wrap:anywhere]">{host}</b>
  </p>
);

/** One thing that is or isn't so, with its sign. */
const Point = ({ d, title, children }: { d: string; title: string; children: ReactNode }) => (
  <li className="flex gap-4">
    <span className="on-tint grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#b9c8f5]">
      <Glyph d={d} width={2.2} />
    </span>
    <span className="text-[16px] leading-snug text-ink-soft">
      <b className="block text-[18px] font-black leading-snug tracking-[-0.02em] text-ink">{title}</b>
      {children}
    </span>
  </li>
);

/** What leaves or arrives, as large as it goes. */
function Change({ change, max }: { change: apps.AppTxChange; max: number }) {
  const [amount = "", ...unit] = change.amount.split(" ");
  // A coin ReeF doesn't know is named by its type. That is long, and beside the amount it would shrink it to nothing.
  const known = !change.label.includes("(");
  // Its smallest parts, counted: a long run of digits is read with its commas or not at all.
  const figure = known ? amount : amount.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (
    <li>
      <span className="sr-only">{change.out ? "Leaves your wallet: " : "Arrives in your wallet: "}</span>
      <Big text={figure} small={` ${known ? change.label : unit.join(" ")}`.trimEnd()} max={max} />
      {known ? null : <span className="mt-1 block text-[16px] font-bold [overflow-wrap:anywhere]">{change.label}</span>}
    </li>
  );
}

/** A link's host as large as it goes on a line, and over more lines rather than too small to read. */
const Host = ({ host }: { host: string }) => (
  <span className="block w-full @container">
    <span className="block font-black leading-[1.02] tracking-[-0.018em] [overflow-wrap:anywhere]" style={{ fontSize: `clamp(30px, ${(98 / ems(host)).toFixed(2)}cqw, 92px)` }}>
      {host}
    </span>
  </span>
);

/**
 * The question a mini app is asking, in the pop-up over it. On the colour, who
 * asks and the one thing it is about: what connects, what moves, where a link
 * goes. Beside it, what that means, and the two answers.
 */
export function Ask({ app, host, asked, busy, error, failed, unsure, onNo, onYes }: { app: MiniApp; host: string; asked: Asked; busy: boolean; error: string | null; /** it was tried and didn't work: there is nothing left to approve */ failed: boolean; /** it was sent and may have worked: closing this isn't a no any more */ unsure: boolean; onNo: () => void; onYes: () => void }) {
  const tx = asked.kind === "transaction" ? asked : null;
  const problem = tx?.error ?? (failed ? (error ?? "The transaction couldn't be prepared.") : null);
  const from = <From app={app} host={host} />;

  // The app chooses when its question comes up. For its first moment a tap that was already on its way to something else agrees to nothing.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    setSettled(false);
    const t = setTimeout(() => setSettled(true), 500);
    return () => clearTimeout(t);
  }, [asked.id]);

  const answers = (yes: string, no = "Reject") => (
    <JobEnd>
      {error && !problem ? <Wrong>{error}</Wrong> : null}
      <div className="grid grid-cols-2 gap-2.5">
        <Button variant="outline" size="lg" disabled={busy} onClick={onNo}>
          {no}
        </Button>
        <Button size="lg" className={settled ? "" : "pointer-events-none"} disabled={busy || Boolean(tx && !tx.prepared)} onClick={onYes}>
          {busy ? <Spinner className="border-on-ink" /> : null}
          {yes}
        </Button>
      </div>
    </JobEnd>
  );

  if (problem) {
    return (
      <Job
        tone="plain"
        title="Transaction"
        step="problem"
        top={
          <>
            {from}
            <Statement>This didn&apos;t go through.</Statement>
          </>
        }
      >
        <p className="text-[18px] font-medium leading-snug [overflow-wrap:anywhere]">{problem}</p>
        <JobEnd>
          <Button size="lg" className="w-full" disabled={busy} onClick={onNo}>
            Close
          </Button>
        </JobEnd>
      </Job>
    );
  }

  if (asked.kind === "connect") {
    return (
      <Job
        tone="profile"
        title="Connect"
        step="connect"
        top={
          <>
            {from}
            <Statement>Connect to {app.name}?</Statement>
          </>
        }
      >
        <ul className="space-y-5">
          <Point d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" title="It will see your wallet address">
            And with it your balances and history, which are public on Sui.
          </Point>
          <Point d="M6 11h12a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 18 21H6a1.5 1.5 0 0 1-1.5-1.5v-7A1.5 1.5 0 0 1 6 11zM8 11V7.5a4 4 0 0 1 8 0V11" title="It can't move anything">
            Every transaction still needs your approval here.
          </Point>
        </ul>
        {answers("Connect")}
      </Job>
    );
  }

  if (asked.kind === "message") {
    return (
      <Job
        tone="activity"
        title="Sign a message"
        step="message"
        top={
          <>
            {from}
            <Statement>{app.name} wants you to sign a message</Statement>
          </>
        }
      >
        <div role="region" aria-label="The message" tabIndex={0} className="max-h-[34dvh] overflow-auto rounded-[22px] bg-[color:var(--field)] p-4 @3xl:max-h-[42dvh]">
          {asked.text !== null ? (
            <p className="whitespace-pre-wrap text-[17px] leading-snug [overflow-wrap:anywhere]">{asked.text}</p>
          ) : (
            <>
              <p className="text-[17px] font-bold leading-snug">{asked.bytes.length} bytes that aren&apos;t text:</p>
              <p className="mt-2 break-all font-mono text-[14px]">{toBase64(asked.bytes).slice(0, 120)}…</p>
            </>
          )}
        </div>
        <p className="mt-4 text-[16px] leading-snug text-ink-soft">Signing a message moves no money. Sign only what you understand.</p>
        {answers("Sign")}
      </Job>
    );
  }

  if (asked.kind === "link") {
    return (
      <Job
        tone="plain"
        title="Open a link"
        step="link"
        top={
          <>
            <p className="mb-2 text-[17px] font-bold [overflow-wrap:anywhere]">{app.name} wants to open</p>
            <Host host={new URL(asked.url).host} />
          </>
        }
      >
        <p className="max-h-[26dvh] overflow-auto break-all rounded-[22px] bg-[color:var(--field)] p-4 text-[16px] leading-snug">{asked.url}</p>
        <p className="mt-4 text-[16px] leading-snug text-ink-soft">It opens in a new tab, outside ReeF.</p>
        {answers("Open", "Cancel")}
      </Job>
    );
  }

  const ready = asked.prepared;
  if (!ready) {
    return (
      <Job
        tone="send"
        title="Approve"
        step="trying"
        top={
          <>
            {from}
            <Statement>{app.name} wants you to approve a transaction</Statement>
          </>
        }
      >
        <p role="status" className="flex items-center gap-3.5 rounded-[22px] bg-[color:var(--field)] p-4 text-[17px] font-bold">
          <Spinner /> Trying it out on the network…
        </p>
        {answers("Approve")}
      </Job>
    );
  }

  const real = ready.network === "mainnet";
  const count = ready.changes.length;
  return (
    <Job
      tone="send"
      title="Approve"
      step="review"
      top={
        <>
          {from}
          <p className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-[17px] font-bold">
            What changes in your wallet
            <span className={cn("inline-flex h-8 items-center rounded-full px-3.5 text-[14px]", real ? "bg-ink text-on-ink" : "bg-black/10")}>{real ? "Real money" : "Test money"}</span>
          </p>
          {count ? (
            <ul className={cn("mt-2", count > 2 ? "space-y-1.5" : "space-y-1")}>
              {ready.changes.map((c) => (
                <Change key={c.label} change={c} max={count === 1 ? 150 : count === 2 ? 110 : count < 5 ? 72 : 48} />
              ))}
            </ul>
          ) : (
            <div className="mt-3">
              <Statement>No coins leave or arrive.</Statement>
            </div>
          )}
        </>
      }
    >
      <dl>
        <Fact label="Network fee" note={real ? undefined : "On Sui testnet"}>
          {ready.sponsored ? `Paid by ${app.name}` : ready.fee ? `${ready.fee} SUI` : "None"}
        </Fact>
      </dl>
      <details className="group mt-1 rounded-[22px] bg-[color:var(--field)]">
        <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-3 px-4 text-[16px] font-bold [&::-webkit-details-marker]:hidden">
          What it runs ({ready.steps.length})
          <Glyph d="M6 9l6 6 6-6" className="h-5 w-5 shrink-0 transition-transform duration-300 group-open:rotate-180" width={2.6} />
        </summary>
        <ul className="space-y-1.5 px-4 pb-4 font-mono text-[13.5px] text-ink-soft">
          {ready.steps.map((s, i) => (
            <li key={i} className="break-all">
              {s}
            </li>
          ))}
        </ul>
      </details>
      <div className="mt-3">
        <Notice>
          <b className="font-black">{app.name} wrote this transaction, not ReeF.</b>{" "}
          <span className="font-medium">What is listed here covers coins only: a transaction can also move other things you own (collectibles, positions). Approve only if you trust this app.</span>
        </Notice>
      </div>
      {answers("Approve", unsure ? "Close" : "Reject")}
    </Job>
  );
}
