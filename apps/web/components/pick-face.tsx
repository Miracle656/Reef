"use client";

import { useEffect, useRef, useState } from "react";
import { readyPicture } from "@/lib/picture";
import { GLYPH, Glyph } from "./glyph";
import { Face } from "./people";
import { Spinner } from "./ui";

/** Your picture, large, and the way to choose another: all of it is the button. */
export function PickFace({
  address,
  blob,
  picture,
  onPicture,
  onOpening,
  onError,
  disabled = false,
  className = "h-32 w-32",
}: {
  address: string;
  /** the one there is now */
  blob?: string | null;
  /** the one just chosen, not stored yet */
  picture: Blob | null;
  onPicture: (picture: Blob) => void;
  /** one is being opened, and isn't with the rest yet */
  onOpening: (opening: boolean) => void;
  onError: (why: string | null) => void;
  disabled?: boolean;
  className?: string;
}) {
  const files = useRef<HTMLInputElement>(null);
  const [opening, setOpening] = useState(false);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!picture) return setSrc(null);
    const url = URL.createObjectURL(picture);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [picture]);

  const last = useRef(0);
  const choose = async (file: File | undefined) => {
    if (!file) return;
    const turn = ++last.current;
    const say = (is: boolean) => {
      setOpening(is);
      onOpening(is);
    };
    onError(null);
    say(true);
    try {
      const ready = await readyPicture(file, 640);
      // The last one chosen counts, whichever opens first.
      if (turn === last.current) onPicture(ready);
    } catch (e) {
      if (turn === last.current) onError((e as Error).message);
    }
    if (turn === last.current) say(false);
  };

  return (
    <button type="button" disabled={disabled} onClick={() => files.current?.click()} aria-label={blob || picture ? "Change your picture" : "Add your picture"} className="relative block w-fit rounded-full transition-transform active:scale-95 disabled:opacity-60">
      <Face address={address} blob={blob} src={src} className={className} />
      <span className="absolute -bottom-1 -right-1 grid h-12 w-12 place-items-center rounded-full bg-[#f6f5f1] text-[#15151a]">{opening ? <Spinner /> : <Glyph d={GLYPH.picture} className="h-6 w-6" width={2.2} />}</span>
      <input
        ref={files}
        type="file"
        accept="image/*"
        hidden
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          void choose(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </button>
  );
}
