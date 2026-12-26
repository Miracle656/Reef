"use client";

/**
 * A receipt's picture with the choices a person has about it (light or dark,
 * image or PDF, one thing to hide) and the button that shares it. A picture
 * that can move plays on screen; the file is always drawn still, on a canvas of
 * its own.
 */
import { useEffect, useRef, useState } from "react";
import type { cashout } from "@umbra/core";
import { downloadPicture, pictureFile, type PictureFormat } from "@/lib/share-picture";
import { useMotionAllowed } from "@/lib/motion";
import { useTheme } from "@/lib/theme";
import { toast } from "./toaster";
import { Button } from "./ui";

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (next: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-full bg-surface-muted p-1">
      {options.map(([option, name]) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={value === option}
          onClick={() => onChange(option)}
          className={`rounded-full px-3 py-1 text-xs font-bold ${value === option ? "bg-ink text-on-ink" : "text-ink-soft"}`}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

export function SharePanel<C>({
  card,
  draw,
  play,
  fileStem,
  summary,
  hide,
  waiting = false,
}: {
  card: C;
  /** must be the same function every time: only the card's content and the tone redraw */
  draw: (canvas: HTMLCanvasElement, card: C, tone: cashout.SharePictureTone) => Promise<void>;
  /** the same picture moving, until the returned function is called */
  play?: (canvas: HTMLCanvasElement, card: C, tone: cashout.SharePictureTone) => () => void;
  fileStem: string;
  summary: string;
  hide: { label: string; checked: boolean; onChange: (next: boolean) => void };
  /** something the picture will say is still being looked up */
  waiting?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { dark } = useTheme();
  /** the picture follows the app's theme until the person picks one for it */
  const [picked, setPicked] = useState<cashout.SharePictureTone | null>(null);
  const tone = picked ?? (dark ? "dark" : "light");
  const [format, setFormat] = useState<PictureFormat>("image");
  /** drawn ahead of the tap: a browser only opens its share sheet straight after one */
  const [file, setFile] = useState<File | null>(null);
  const content = JSON.stringify(card);
  const moving = useMotionAllowed() && play !== undefined;

  useEffect(() => {
    let stale = false;
    setFile(null);
    void (async () => {
      const still = document.createElement("canvas");
      await draw(still, JSON.parse(content) as C, tone);
      const made = await pictureFile(still, fileStem, format);
      if (!stale) setFile(made);
    })();
    return () => {
      stale = true;
    };
  }, [content, draw, fileStem, tone, format]);

  // what is on screen
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const shown = JSON.parse(content) as C;
    if (moving && play) return play(el, shown, tone);
    void draw(el, shown, tone);
  }, [content, draw, play, moving, tone]);

  const saved = format === "pdf" ? "PDF saved" : "Picture saved";

  async function share() {
    if (!file) return;
    if (!navigator.canShare?.({ files: [file] })) {
      downloadPicture(file, file.name);
      toast(saved);
      return;
    }
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      // closing the share sheet is not a failure
      if (e instanceof Error && e.name === "AbortError") return;
      downloadPicture(file, file.name);
      toast(`Couldn't open sharing. ${saved}`);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <Choice label="Picture theme" value={tone} onChange={setPicked} options={[["light", "Light"], ["dark", "Dark"]]} />
        <Choice label="File type" value={format} onChange={setFormat} options={[["image", "Image"], ["pdf", "PDF"]]} />
      </div>
      <canvas ref={canvas} role="img" aria-label={summary} className="mx-auto block h-auto w-full rounded-[18px]" />
      <label className="flex items-center gap-2 text-[13px] font-bold">
        <input type="checkbox" checked={hide.checked} onChange={(e) => hide.onChange(e.target.checked)} />
        {hide.label}
      </label>
      <Button className="w-full" disabled={!file || waiting} onClick={share}>
        {format === "pdf" ? "Share PDF" : "Share picture"}
      </Button>
    </div>
  );
}
