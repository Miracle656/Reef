"use client";

import { useState } from "react";
import { walrus } from "@umbra/core";
import { umbraConfig } from "@/lib/config";
import { cn } from "@/lib/utils";
import { GLYPH, Glyph } from "./glyph";

/**
 * A stored picture. One that can't be fetched says so instead of leaving a
 * hole, and can be asked for again: the connection may have gone for a moment,
 * or the practice network, which keeps pictures for a while only, has let go
 * of it. `still` is for one inside something that is itself a link.
 */
export function Picture({ blob, alt, className = "", still = false }: { blob: string; alt: string; className?: string; still?: boolean }) {
  const [state, setState] = useState<"coming" | "here" | "failed">("coming");
  const [tries, setTries] = useState(0);
  if (state === "failed")
    return (
      <div className="flex h-full min-h-36 w-full flex-col items-center justify-center gap-2 bg-ink/10 px-4 py-6 text-center text-[14px] font-bold">
        <Glyph d={GLYPH.picture} className="h-7 w-7" width={2} />
        This picture can&apos;t be shown right now.
        {still ? null : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setTries((n) => n + 1);
              setState("coming");
            }}
            className="h-11 rounded-full bg-ink px-4 text-on-ink transition-transform active:scale-95"
          >
            Try again
          </button>
        )}
      </div>
    );
  return (
    // A place is held for it until its shape is known.
    // eslint-disable-next-line @next/next/no-img-element
    <img key={tries} src={walrus.urlFor(umbraConfig, blob)} alt={alt} loading="lazy" onLoad={() => setState("here")} onError={() => setState("failed")} className={cn("block bg-ink/10", state === "coming" && "min-h-40", className)} />
  );
}

/** A post's pictures. One is shown as it is, up to a height; more are cut to squares, side by side. `whole`: nothing is cut, and they stand one under another. */
export function Pictures({ blobs, by, whole = false }: { blobs: string[]; by: string; whole?: boolean }) {
  const many = blobs.length > 1;
  return (
    <div className={many ? cn("grid gap-1", !whole && "grid-cols-2") : undefined}>
      {blobs.map((blob, i) => (
        <Picture
          key={blob + i}
          blob={blob}
          alt={many ? `Picture ${i + 1} of ${blobs.length}, posted by ${by}` : `Picture posted by ${by}`}
          className={cn("w-full", whole ? "" : many ? "aspect-square object-cover" : "max-h-[min(70dvh,620px)] min-h-40 object-cover")}
        />
      ))}
    </div>
  );
}
