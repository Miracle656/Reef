"use client";

/* eslint-disable @next/next/no-img-element */
import { useRef, type ReactNode } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useDirectory } from "@/lib/apps";
import { Big } from "./big";
import { ClaimCard } from "./claim-card";
import { Fingerprint } from "./fingerprint";
import { HomeScreen, LandIcon, Phone } from "./landing-phone";
import { Places } from "./places";
import { SamplePost } from "./sample-post";
import { Awning } from "./shopfront";
import { useNear } from "./tear";
import { WalletMark } from "./wallet-mark";

/**
 * What each part of ReeF looks like, for the docs: the real thing drawn large
 * with example amounts, at the foot of its topic's colour. The words beside a
 * picture say the same, so a screen reader skips them all. They are measured
 * against the space they are given, so they fit any column.
 */

const INK = "#15151a";
const PAPER = "#f6f5f1";

const Bank = ({ code, className = "" }: { code: string; className?: string }) => <img src={`/banks/${code}.png`} alt="" loading="lazy" width={150} height={150} className={`rounded-[24%] bg-white object-cover ${className}`} />;

/** It draws itself once it is on the screen. */
function Print() {
  const here = useRef<HTMLSpanElement>(null);
  const seen = useNear(here, "0px");
  return (
    <span ref={here} className="-mb-[20cqw] ml-auto block w-[56cqw]">
      <Fingerprint drawn={seen} className="block w-full" />
    </span>
  );
}

/** The biggest apps on Sui by their own icons; plain tiles until they load, or if they don't. */
function Icons() {
  const { data = [] } = useDirectory();
  const some = data.filter((a) => a.iconUrl).slice(0, 8);
  return (
    <>
      {Array.from({ length: 8 }, (_, i) => some[i]).map((app, i) => (
        <span key={i} className="block aspect-square overflow-hidden rounded-[28%] bg-black/10">
          {app ? <img src={app.iconUrl!} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.display = "none")} className="h-full w-full object-cover" /> : null}
        </span>
      ))}
    </>
  );
}
function Apps() {
  const here = useRef<HTMLSpanElement>(null);
  const near = useNear(here, "80% 0px");
  return (
    <span ref={here} className="grid w-full max-w-[560px] grid-cols-4 gap-[3cqw]">
      {near ? <Icons /> : Array.from({ length: 8 }, (_, i) => <span key={i} className="block aspect-square rounded-[28%] bg-black/10" />)}
    </span>
  );
}

const PICTURE = {
  wallet: <Print />,
  receive: (
    <span className="ml-auto block w-[56cqw] rotate-3 rounded-[8cqw] p-[5cqw] [&>svg]:h-auto [&>svg]:w-full" style={{ background: PAPER }}>
      <QRCodeSVG value="https://intodreef.xyz" size={260} bgColor="transparent" fgColor={INK} level="M" />
    </span>
  ),
  send: <Big text="$0" max={430} />,
  people: (
    <span className="flex w-full items-center gap-[4cqw]">
      <WalletMark address={`0x${"3a".repeat(32)}`} className="h-[32cqw] w-[32cqw] shrink-0" />
      <span className="way flex-1" />
      <WalletMark address={`0x${"c4".repeat(32)}`} className="h-[32cqw] w-[32cqw] shrink-0" />
    </span>
  ),
  swap: (
    <span className="flex">
      <span className="grid h-[46cqw] w-[46cqw] place-items-center rounded-full bg-white">
        <img src="/sui.png" alt="" loading="lazy" width={160} height={160} className="h-[60%] w-[60%] object-contain" />
      </span>
      <img src="/usdc.png" alt="" loading="lazy" width={270} height={270} className="-ml-[14cqw] h-[46cqw] w-[46cqw] rounded-full object-contain" />
    </span>
  ),
  cashout: (
    <span className="flex items-end justify-between">
      <span className="text-[54cqw] font-black leading-[0.8] tracking-[-0.018em]">₦</span>
      <span className="grid grid-cols-2 gap-[2.6cqw]">
        {["058", "044", "100004", "057"].map((b) => (
          <Bank key={b} code={b} className="h-[18cqw] w-[18cqw]" />
        ))}
      </span>
    </span>
  ),
  add: (
    <span className="flex w-full items-center gap-[4cqw]">
      <Bank code="058" className="h-[28cqw] w-[28cqw]" />
      <span className="way flex-1" />
      <img src="/usdc.png" alt="" loading="lazy" width={190} height={190} className="h-[32cqw] w-[32cqw] rounded-full object-contain" />
    </span>
  ),
  links: (
    <span className="mx-auto block w-full max-w-[640px] -rotate-3 drop-shadow-[0_22px_28px_rgba(21,21,26,.28)]">
      <ClaimCard look={{ card: "birthday", surprise: false }} amount="$25.00" />
    </span>
  ),
  invite: <Places taken={3} className="ml-auto h-auto w-[62cqw]" />,
  earn: (
    <span className="-mx-5 -mb-5 block md:-mx-9 md:-mb-9">
      <svg viewBox="0 0 300 130" preserveAspectRatio="none" className="block h-[50cqw] w-full">
        <path d="M0 130C44 122 70 80 112 84s66-38 106-36S276 16 300 8v122H0z" fill={INK} />
      </svg>
    </span>
  ),
  shops: (
    <span className="mx-auto block w-full max-w-[420px] overflow-hidden rounded-[28px] pb-5 md:rounded-[36px] md:pb-7" style={{ background: PAPER }}>
      <Awning dark />
      {[
        ["Blue dress", "$12.50"],
        ["Scarf", "$4.00"],
      ].map(([name, price]) => (
        <span key={name} className="mx-5 flex items-center justify-between border-b border-black/10 py-3 text-[18px] font-bold md:mx-7 md:py-4 md:text-[23px]">
          {name} <span className="font-black tracking-[-0.018em]">{price}</span>
        </span>
      ))}
    </span>
  ),
  feed: <SamplePost className="mx-auto w-full max-w-[520px] -rotate-2" />,
  apps: <Apps />,
  phone: (
    <span className="-mb-[340px] block self-center md:-mb-[330px]">
      <Phone className="md:[zoom:1.25]">
        <HomeScreen />
      </Phone>
    </span>
  ),
  safety: <LandIcon name="hold" className="-mb-[13cqw] -mr-[8cqw] ml-auto block h-[72cqw] w-[72cqw]" width={2} />,
} as const satisfies Record<string, ReactNode>;

export type DocsPictureOf = keyof typeof PICTURE;

export const DocsPicture = ({ of }: { of: DocsPictureOf }) => (
  <span aria-hidden className="mt-auto block w-full pt-7">
    <span className="flex w-full flex-col @container">{PICTURE[of]}</span>
  </span>
);
