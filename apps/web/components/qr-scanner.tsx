"use client";

import { useEffect, useRef, useState } from "react";
import { payRequest, wallet } from "@umbra/core";
import { walletConfig } from "@/lib/config";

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

  // Escape closes it, as it would a dialog.
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Scan a QR code" className="fixed inset-0 z-[80] bg-black text-white">
      <video ref={video} playsInline muted className={`h-full w-full object-cover ${state === "scanning" ? "" : "invisible"}`} />

      {state === "scanning" ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="flex flex-col items-center px-8">
            <div className="h-60 w-60 rounded-[30px] border-[3px] border-white shadow-[0_0_0_100vmax_rgba(0,0,0,0.45)]" />
            <p aria-live="polite" className="relative mt-6 text-center text-[15px] font-bold">
              {refused ?? "Point the camera at a wallet's QR code"}
            </p>
          </div>
        </div>
      ) : (
        <div className="absolute inset-0 grid place-items-center px-8">
          <div className="max-w-sm text-center">
            {state === "starting" ? (
              <p className="animate-pulse text-[15px] font-bold">Starting the camera…</p>
            ) : (
              <>
                <p className="text-[22px] font-black leading-tight">{state === "blocked" ? "The camera is blocked for this site" : "No camera was found"}</p>
                <p className="mt-2 text-sm leading-relaxed text-white/75">
                  {state === "blocked"
                    ? "Allow the camera for intodreef.xyz in your browser's site settings, then try again. It is only used while this screen is open."
                    : "This device has no camera the browser can use. Paste or type the address instead."}
                </p>
                <button type="button" onClick={onClose} className="mt-5 h-12 rounded-full bg-white px-6 text-[15px] font-black text-[#0b0b0f]">
                  Go back
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <div className="absolute inset-x-4 top-[max(1rem,env(safe-area-inset-top))] flex h-11 items-center justify-center">
        <button type="button" aria-label="Close" onClick={onClose} className="absolute left-0 grid h-11 w-11 place-items-center rounded-full bg-black/55">
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
        <p className="text-[17px] font-bold drop-shadow">Scan a code</p>
      </div>
    </div>
  );
}
