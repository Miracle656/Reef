"use client";

/**
 * A cash-out's receipt: a paper slip that speaks naira, stamped with where the
 * money is. A paid one can be shared as a picture. The words come from
 * `@umbra/core` `cashout.receiptOf`, which the phone app uses too.
 */
import { useEffect, useRef, useState } from "react";
import { cashout, wallet } from "@umbra/core";
import { canvasBlob, downloadPicture, drawSharePicture, pictureName, type PictureShape } from "@/lib/share-picture";
import { ReefMark } from "./reef-mark";
import { toast } from "./toaster";
import { Button } from "./ui";

function Row({ label, value, sub, mono }: { label: string; value: string; sub?: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <dt className="shrink-0 text-sm text-ink-faint">{label}</dt>
      <dd className={`min-w-0 break-words text-right text-sm font-bold ${mono ? "font-mono" : ""}`}>
        {value}
        {sub ? <span className="block text-[12.5px] font-normal text-ink-faint">{sub}</span> : null}
      </dd>
    </div>
  );
}

const Dash = () => <div aria-hidden className="relative mb-2 mt-4 border-t-2 border-dashed border-[color:var(--border)]" />;

function Slip({ order }: { order: cashout.CashoutOrderView }) {
  const r = cashout.receiptOf(order);
  const stamp = cashout.RECEIPT_STAMP;
  return (
    // the room above is for the stamp, which hangs off the slip
    <div className="reef-slip mx-auto w-full max-w-[390px] pt-3 tabular-nums">
      <div className="relative rounded-t-[26px] bg-[color:var(--slip)] px-[22px] pb-2 pt-6">
        {r.took ? (
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-t-[26px]">
            <span className="reef-slip-mark absolute -bottom-[34px] -left-2.5 text-[190px] font-black leading-none tracking-tighter">{r.took.short}</span>
          </div>
        ) : null}
        <div className="relative flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-[15px] font-black">
            <ReefMark size={18} />
            ReeF
          </span>
          <span className="text-[12.5px] text-ink-faint">{r.date}</span>
        </div>
        <div className="relative mt-7 text-center">
          <p className="text-[44px] font-black leading-none tracking-tight">
            {r.nairaWhole}
            <span className="text-[0.5em] tracking-normal text-ink-faint">{r.nairaKobo}</span>
          </p>
          {r.note ? <p className="mt-2.5 text-[13px] text-ink-soft">{r.note}</p> : null}
        </div>
        <Dash />
        <dl className="relative">
          <Row label="To" value={r.name} sub={`${r.bank} ${r.account}`} />
          <Row label={r.paidLabel} value={r.dollars} sub={r.rate} />
          <Row label="Network fee" value="Free" />
        </dl>
        <Dash />
        <dl className="relative">
          <Row label="Reference" value={r.reference} mono />
        </dl>
        <span
          className="reef-stamp"
          style={
            {
              // never so far right that it runs off a narrow screen
              left: `min(${stamp.x * 100}%, calc(100% - 114px))`,
              top: stamp.top,
              fontSize: stamp.size,
              opacity: stamp.opacity,
              transform: `translate(-50%, -50%) rotate(${stamp.tilt}deg)`,
              "--stamp-light": cashout.RECEIPT_STAMP_COLORS.light[r.tone],
              "--stamp-dark": cashout.RECEIPT_STAMP_COLORS.dark[r.tone],
            } as React.CSSProperties
          }
        >
          {r.stamp}
        </span>
      </div>
      <div aria-hidden className="reef-slip-tear h-[18px]" />
    </div>
  );
}

/** The share picture, with the two choices a person has about it. */
function SharePanel({ order, onBack }: { order: cashout.CashoutOrderView; onBack: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [shape, setShape] = useState<PictureShape>("chat");
  const [hideMoney, setHideMoney] = useState(false);
  /** drawn ahead of the tap: a browser only opens its share sheet straight after one */
  const [picture, setPicture] = useState<Blob | null>(null);
  const card = cashout.shareCardOf(order, { hideMoney });
  const content = JSON.stringify(card);

  useEffect(() => {
    let stale = false;
    setPicture(null);
    const el = canvas.current;
    const drawn = JSON.parse(content) as cashout.ShareCard | null;
    if (!el || !drawn) return;
    void (async () => {
      await drawSharePicture(el, drawn, shape);
      const blob = await canvasBlob(el);
      if (!stale) setPicture(blob);
    })();
    return () => {
      stale = true;
    };
  }, [content, shape]);

  if (!card) return null;
  const name = pictureName(card.reference);

  async function share() {
    if (!picture) return;
    const file = new File([picture], name, { type: "image/png" });
    if (!navigator.canShare?.({ files: [file] })) {
      downloadPicture(picture, name);
      toast("Picture saved");
      return;
    }
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      // closing the share sheet is not a failure
      if (e instanceof Error && e.name === "AbortError") return;
      downloadPicture(picture, name);
      toast("Couldn't open sharing, so the picture was saved");
    }
  }

  return (
    <div className="mx-auto w-full max-w-[390px] space-y-3">
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={onBack} className="text-sm font-bold text-accent hover:underline">
          Back to receipt
        </button>
        <div role="radiogroup" aria-label="Picture size" className="flex gap-1 rounded-full bg-surface-muted p-1">
          {(["chat", "status"] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={shape === s}
              onClick={() => setShape(s)}
              className={`rounded-full px-3 py-1 text-xs font-bold ${shape === s ? "bg-ink text-on-ink" : "text-ink-soft"}`}
            >
              {s === "chat" ? "For a chat" : "For a status"}
            </button>
          ))}
        </div>
      </div>
      <canvas ref={canvas} role="img" aria-label={card.words.map((w) => w.text).join(" ")} className={`mx-auto block h-auto rounded-[18px] ${shape === "chat" ? "w-full" : "w-[72%]"}`} />
      <label className="flex items-center gap-2 text-[13px] font-bold">
        <input type="checkbox" checked={hideMoney} onChange={(e) => setHideMoney(e.target.checked)} />
        Hide my dollars and rate
      </label>
      <Button className="w-full" disabled={!picture} onClick={share}>
        Share picture
      </Button>
    </div>
  );
}

export function CashoutReceipt({ order, network }: { order: cashout.CashoutOrderView; network: wallet.WalletNetwork }) {
  const [sharing, setSharing] = useState(false);
  const r = cashout.receiptOf(order);

  async function save() {
    const card = cashout.shareCardOf(order, { hideMoney: false });
    if (!card) return;
    const el = document.createElement("canvas");
    await drawSharePicture(el, card, "chat");
    const blob = await canvasBlob(el);
    if (!blob) return toast("Couldn't make the picture");
    downloadPicture(blob, pictureName(card.reference));
    toast("Picture saved");
  }

  // Only money that arrived is shareable; a status that changed under us closes the picture.
  if (sharing && r.canShare) return <SharePanel order={order} onBack={() => setSharing(false)} />;

  return (
    <div>
      <Slip order={order} />
      <div className="mx-auto mt-3 w-full max-w-[390px] space-y-3">
        {r.canShare ? (
          <div className="flex gap-2">
            <Button className="h-12 flex-1" onClick={() => setSharing(true)}>
              Share
            </Button>
            <Button variant="outline" className="h-12" onClick={save}>
              Save
            </Button>
          </div>
        ) : null}
        {order.depositDigest ? (
          <p className="text-center">
            <a href={wallet.explorerTxUrl(network, order.depositDigest)} target="_blank" rel="noreferrer" className="text-[13px] font-bold text-ink-faint hover:underline">
              View the transfer on Sui
            </a>
          </p>
        ) : null}
      </div>
    </div>
  );
}
