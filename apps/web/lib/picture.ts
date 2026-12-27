"use client";

import { walrus } from "@umbra/core";
import { umbraConfig } from "./config";

/** What the store takes in one go. */
const MOST_BYTES = 10 * 1024 * 1024;

/** Whether it is a moving picture. A sticker saved from a chat is a WebP that moves, and says so near its start; so does a PNG. */
async function moves(file: File): Promise<boolean> {
  if (!/gif|webp|png/.test(file.type)) return false;
  if (file.type === "image/gif") return true;
  const head = await file.slice(0, 65_536).arrayBuffer().catch(() => null);
  // It can't be read at all: opening it says so in words.
  if (!head) return false;
  return new TextDecoder("latin1").decode(head).includes(file.type === "image/webp" ? "ANIM" : "acTL");
}

/**
 * A picture ready to be posted: no larger than a screen needs, and drawn
 * afresh, which leaves behind what a phone writes into its photos (the place
 * it was taken, for one). Everybody can read what is posted. One that moves
 * goes as it is, or it would stand still.
 */
export async function readyPicture(file: File, side: number): Promise<Blob> {
  if (!file.type.startsWith("image/") && file.type !== "") throw new Error("That isn't a picture.");
  let ready: Blob | null = file;
  if (!(await moves(file))) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight, 1));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const pen = canvas.getContext("2d");
      if (!pen) throw new Error("no canvas");
      pen.drawImage(img, 0, 0, canvas.width, canvas.height);
      // WebP for what may be see-through; a browser that can't write one hands back a PNG.
      ready = await new Promise<Blob | null>((done) => canvas.toBlob(done, /png|webp|svg/.test(file.type) ? "image/webp" : "image/jpeg", 0.87));
    } catch {
      ready = null;
    } finally {
      URL.revokeObjectURL(url);
    }
    if (!ready) throw new Error("This browser can't open that picture. Try a JPEG or a PNG.");
  }
  if (ready.size > MOST_BYTES) throw new Error("That picture is too large: 10 MB is the most.");
  return ready;
}

const stored = new WeakMap<Blob, string>();

/** Store a picture, and say what it is called there. Asked again for the same one, it answers at once: after a closed passkey prompt nothing is sent twice. */
export async function storePicture(picture: Blob): Promise<string> {
  const known = stored.get(picture);
  if (known) return known;
  try {
    const { blobId } = await walrus.upload(umbraConfig, picture);
    stored.set(picture, blobId);
    return blobId;
  } catch {
    throw new Error("The picture couldn't be stored. Check your connection and try again.");
  }
}
