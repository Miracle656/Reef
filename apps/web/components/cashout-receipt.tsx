"use client";

/**
 * A cash-out's receipt: a paper slip that speaks naira, stamped with where the
 * money is. A paid one can be shared as a picture or a PDF. The words come from
 * `@umbra/core` `cashout.receiptOf`, which the phone app uses too.
 */
import { useEffect, useState } from "react";
import { cashout, wallet } from "@umbra/core";
import { downloadPicture, drawSharePicture, pictureFile } from "@/lib/share-picture";
import { useTheme } from "@/lib/theme";
import { ReefMark } from "./reef-mark";
import { useMotionAllowed } from "@/lib/motion";
import { SharePanel } from "./share-panel";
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

/** 0 to 1 over most of a second, once, while things may move. */
function useProgress(moving: boolean) {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    if (!moving) return;
    const from = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const p = Math.min(1, (now - from) / 900);
      setProgress(p);
      if (p < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [moving]);
  return progress;
}

function Slip({ order }: { order: cashout.CashoutOrderView }) {
  const r = cashout.receiptOf(order);
  const stamp = cashout.RECEIPT_STAMP;
  const moving = useMotionAllowed();
  const counted = cashout.countUp(r.nairaWhole, cashout.easeOut(useProgress(moving)));
  return (
    // the room above is for the stamp, which hangs off the slip
    <div className="reef-slip reef-thud mx-auto w-full max-w-[390px] pt-3 tabular-nums">
      <div className="relative rounded-t-[26px] bg-[color:var(--slip)] px-[22px] pb-2 pt-6">
        {r.took ? (
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-t-[26px]">
            <span className="reef-slip-mark reef-drift absolute -bottom-[34px] -left-2.5 text-[190px] font-black leading-none tracking-tighter">{r.took.short}</span>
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
            {moving ? counted : r.nairaWhole}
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
          className="reef-stamp reef-slam"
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

/** The share picture of a paid cash-out. */
function Share({ order, onBack }: { order: cashout.CashoutOrderView; onBack: () => void }) {
  const [hideMoney, setHideMoney] = useState(false);
  const card = cashout.shareCardOf(order, { hideMoney });
  if (!card) return null;

  return (
    <div className="mx-auto w-full max-w-[390px] space-y-3">
      <button type="button" onClick={onBack} className="text-sm font-bold text-accent hover:underline">
        Back to receipt
      </button>
      <SharePanel
        card={card}
        draw={drawSharePicture}
        fileStem={card.reference}
        summary={card.words.map((w) => w.text).join(" ")}
        hide={{ label: "Hide my dollars and rate", checked: hideMoney, onChange: setHideMoney }}
      />
    </div>
  );
}

export function CashoutReceipt({ order, network }: { order: cashout.CashoutOrderView; network: wallet.WalletNetwork }) {
  const [sharing, setSharing] = useState(false);
  const { dark } = useTheme();
  const r = cashout.receiptOf(order);

  async function save() {
    const card = cashout.shareCardOf(order, { hideMoney: false });
    if (!card) return;
    const el = document.createElement("canvas");
    await drawSharePicture(el, card, dark ? "dark" : "light");
    const file = await pictureFile(el, card.reference, "image");
    if (!file) return toast("Couldn't make the picture");
    downloadPicture(file, file.name);
    toast("Picture saved");
  }

  // Only money that arrived is shareable; a status that changed under us closes the picture.
  if (sharing && r.canShare) return <Share order={order} onBack={() => setSharing(false)} />;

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
