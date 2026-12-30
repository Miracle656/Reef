"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { GLYPH, Glyph } from "./job";
import { toast } from "./toaster";
import { Button } from "./ui";

/** On an iPhone or an iPad (which says it is a Mac, and no Mac is touched) the Share menu has AirDrop in it. A page can open that menu, and not AirDrop itself. */
const hasAirDrop = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/**
 * Hand a link over: share it, copy it, or show it as a code to scan. Never
 * through a web page of somebody else's: a money link is the money.
 */
export function ShareButtons({
  url,
  send = "Send it",
  wait = false,
  className = "",
}: {
  url: string;
  /** what the first button says */
  send?: string;
  /** the link's preview picture is still being drawn */
  wait?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const [airDrop, setAirDrop] = useState(false);
  useEffect(() => {
    setCanShare(typeof navigator.share === "function");
    setAirDrop(hasAirDrop());
  }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      toast("This browser won't copy. Hold the link to copy it yourself.");
      setCode(true);
    }
  };
  return (
    <div className={className}>
      <div className="flex gap-2.5">
        {canShare ? (
          <Button
            size="lg"
            className="flex-1"
            disabled={wait}
            onClick={() => {
              // The link alone: a message around it can stop some apps from drawing the picture.
              navigator.share({ url }).catch(() => {});
            }}
          >
            <Glyph d="M12 15V4M8 7.500 12 3.500l4 4M5 13v5.500A1.500 1.500 0 0 0 6.500 20h11a1.500 1.500 0 0 0 1.500-1.500V13" width={2.3} />
            {wait ? "Almost…" : send}
          </Button>
        ) : null}
        <Button size="lg" variant={canShare ? "outline" : "primary"} className="flex-1" disabled={wait} onClick={copy}>
          {copied ? <Glyph d={GLYPH.check} width={3} /> : null}
          {copied ? "Copied" : wait && !canShare ? "Almost…" : "Copy link"}
        </Button>
      </div>
      {canShare && airDrop ? (
        <p className="mt-3 text-[14.5px] leading-snug">
          Next to each other? Tap <b>{send}</b>, then <b>AirDrop</b>. If they aren&apos;t listed, they open Control Center and set AirDrop to <b>Everyone for 10 Minutes</b>.
        </p>
      ) : null}
      <button type="button" aria-expanded={code} onClick={() => setCode((v) => !v)} className="mt-3 h-11 text-[15px] font-bold underline underline-offset-4">
        {code ? "Hide the code" : "Show it as a code to scan"}
      </button>
      {code ? (
        <div className="job-in mb-3 mt-2 w-fit max-w-full rounded-[26px] bg-white p-5 text-[#15151a]">
          <QRCodeSVG value={url} size={236} bgColor="#ffffff" fgColor="#0b0b0f" level="L" aria-label="The link as a QR code" className="block h-auto w-[236px] max-w-full" />
          <p className="mt-4 max-w-[236px] select-all break-all font-mono text-[12px] leading-relaxed">{url}</p>
        </div>
      ) : null}
    </div>
  );
}
