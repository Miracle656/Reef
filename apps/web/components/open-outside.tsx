"use client";

import { useEffect, useState } from "react";
import { inAppBrowser, openOutside, wayOut, type InAppBrowser } from "@/lib/in-app-browser";
import { Button } from "./ui";

/**
 * "You're inside Instagram's browser": why a passkey can't work here, and three
 * ways out to a real one with this very page: a button, the app's own menu, and
 * copying the link. Nothing is lost by leaving.
 */
export function OpenOutside({ why }: { /** the start of a sentence that ends "…'s browser can't do that." */ why: string }) {
  const [here, setHere] = useState<InAppBrowser | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => setHere(inAppBrowser()), []);
  if (!here) return null;
  const out = openOutside(here, window.location.href);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the browser won't copy: the menu still works */
    }
  };
  return (
    <div className="space-y-3">
      <p className="text-sm leading-relaxed text-ink-soft">
        {why} {here.app}&apos;s browser can&apos;t do that. Carry on in your phone&apos;s own browser: it opens on this same page.
      </p>
      <div className="flex flex-wrap gap-2.5">
        {out ? (
          // A plain link: these addresses only work straight from a tap.
          <a href={out.href} className="lift inline-flex h-14 items-center justify-center gap-2 rounded-full bg-ink px-7 text-base font-semibold text-on-ink">
            {out.label}
          </a>
        ) : null}
        <Button size="lg" variant="outline" onClick={copy}>
          {copied ? "Copied" : "Copy the link"}
        </Button>
      </div>
      <p className="text-[13px] leading-relaxed text-ink-soft">{wayOut(here)}</p>
    </div>
  );
}
