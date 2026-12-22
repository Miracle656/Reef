"use client";

import { useEffect, useState } from "react";

/**
 * Post media with a "Media expired" placeholder. Old Walrus blobs are gone
 * for good (the aggregator/indexer proxy answers 404/410), so a failed load
 * shows the placeholder instead of a broken-image icon.
 */
export function MediaImage({ src, className }: { src: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (failed) {
    return (
      <div
        role="img"
        aria-label="Media expired"
        className={`grid min-h-40 w-full place-items-center bg-surface-muted px-4 py-10 text-center ${className ?? ""}`}
      >
        <span className="text-sm font-semibold text-ink-faint">Media expired</span>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className={className} onError={() => setFailed(true)} />
  );
}
