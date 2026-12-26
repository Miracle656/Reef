"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { payRequest, wallet } from "@umbra/core";
import { walletConfig } from "@/lib/config";
import { useLayer } from "@/lib/layers";
import { Button } from "./ui";

/**
 * The camera, looking for a wallet's QR code. It hands back an address or a
 * .sui name to put in "To" and nothing else: a code can't set an amount, and a
 * code for another network is refused here instead of ending up in the field.
 * The address is still shown for review before anything is signed.
 *
 * The picture never leaves the page: frames are read in the browser, and the
 * camera is switched off the moment this closes.
 */
export function QrScanner({ onClose, onFound, onRequest }: { onClose: () => void; onFound: (recipient: string) => void; /** the code was a payment request: called with its checked query, to open the pay page */ onRequest?: (query: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"starting" | "scanning" | "blocked" | "none">("starting");
  const [refused, setRefused] = useState<string | null>(null);
  // The newest callbacks, without restarting the camera when the parent re-renders.
  const found = useRef(onFound);
  found.current = onFound;
  const request = useRef(onRequest);
  request.current = onRequest;

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let frame = 0;

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) return setState("none");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      } catch (e) {
        const name = e instanceof DOMException ? e.name : "";
        return setState(name === "NotFoundError" || name === "OverconstrainedError" ? "none" : "blocked");
      }
      // The reader is only fetched once someone opens the scanner.
      const { default: jsQR } = await import("jsqr");
      const el = video.current;
      if (stopped || !el) return stream.getTracks().forEach((t) => t.stop());
      el.srcObject = stream;
      await el.play().catch(() => undefined);
      setState("scanning");

      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      let last = 0;
      const tick = (now: number) => {
        if (stopped) return;
        frame = requestAnimationFrame(tick);
        // Eight looks a second is plenty, and keeps a phone cool.
        if (now - last < 120 || !ctx || el.readyState < 2 || !el.videoWidth) return;
        last = now;
        // Read a scaled-down frame: a code held up to a camera doesn't need every pixel.
        const scale = Math.min(1, 640 / Math.max(el.videoWidth, el.videoHeight));
        canvas.width = Math.round(el.videoWidth * scale);
        canvas.height = Math.round(el.videoHeight * scale);
        ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
        const code = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: "dontInvert" });
        if (!code?.data) return;
        // A shop's code asks for an amount: that opens its own page, where the amount is shown and checked.
        const asked = request.current && walletConfig ? payRequest.payRequestFromScan(code.data, walletConfig) : null;
        if (asked) {
          stopped = true;
          return request.current!(asked);
        }
        const recipient = wallet.recipientFromScan(code.data);
        if (!recipient) return setRefused("That code isn't a Sui address or a .sui name.");
        stopped = true;
        found.current(recipient);
      };
      frame = requestAnimationFrame(tick);
    }
    void start();

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const box = useRef<HTMLDivElement>(null);
  useLayer(true, box, onClose);

  // On the page itself: written inside a pop-up or a moving card, it would open inside that box instead of over the screen.
  return createPortal(
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Scan a QR code" className="fixed inset-0 z-[80] overflow-hidden bg-[#15151a] text-[#f6f5f1] outline-none">
      <video ref={video} playsInline muted className={`h-full w-full object-cover ${state === "scanning" ? "" : "invisible"}`} />

      {state === "blocked" || state === "none" ? (
        <div className="on-tint absolute inset-0 flex flex-col justify-end px-5 pb-10 md:items-center md:justify-center md:text-center" style={{ background: "#93abff" }}>
          <p className="max-w-[620px] text-[44px] font-black leading-[0.98] tracking-[-0.045em] md:text-[64px]">{state === "blocked" ? "The camera is blocked for this site" : "No camera was found"}</p>
          <p className="mt-4 max-w-[520px] text-[17px] font-medium leading-snug">
            {state === "blocked"
              ? "Allow the camera for intodreef.xyz in your browser's site settings, then try again. It is only used while this screen is open."
              : "This device has no camera the browser can use. Paste or type the address instead."}
          </p>
          <Button size="lg" className="mt-7 md:min-w-[260px]" onClick={onClose}>
            Go back
          </Button>
        </div>
      ) : (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6">
          <div className="relative aspect-square w-full max-w-[320px]">
            <div className={`absolute inset-0 rounded-[44px] ${state === "scanning" ? "shadow-[0_0_0_100vmax_rgba(21,21,26,0.62)]" : ""}`} />
            {/* four corners, in the colour of sending */}
            <svg viewBox="0 0 100 100" className={`absolute inset-0 h-full w-full text-[#93abff] ${state === "starting" ? "animate-pulse" : ""}`} fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" aria-hidden>
              <path d="M2 26V16A14 14 0 0 1 16 2h10M74 2h10a14 14 0 0 1 14 14v10M98 74v10a14 14 0 0 1-14 14H74M26 98H16A14 14 0 0 1 2 84V74" />
            </svg>
          </div>
          <p aria-live="polite" className="relative mt-8 max-w-[360px] text-center text-[22px] font-black leading-[1.08] tracking-[-0.03em]">
            {state === "starting" ? "Starting the camera…" : (refused ?? "Point the camera at a wallet's QR code")}
          </p>
        </div>
      )}

      <div className={`absolute inset-x-4 top-[max(1rem,env(safe-area-inset-top))] flex min-h-11 items-center justify-between gap-3 ${state === "blocked" || state === "none" ? "text-[#15151a]" : ""}`}>
        <p className="text-[24px] font-black tracking-[-0.035em]">Scan a code</p>
        <button type="button" aria-label="Close" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full bg-[#f6f5f1] text-[#15151a] transition-transform active:scale-90">
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
    </div>,
    document.body,
  );
}
