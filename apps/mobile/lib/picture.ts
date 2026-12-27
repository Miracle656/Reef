import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { walrus } from "@umbra/core";
import { umbraConfig } from "./config";

/** What the store takes in one go. */
const MOST_BYTES = 10 * 1024 * 1024;

/** A picture chosen on this phone, ready to be posted. */
export interface Picture {
  /** to show it with */
  uri: string;
  bytes: Uint8Array;
}
export type Chosen = Pick<ImagePicker.ImagePickerAsset, "uri" | "width" | "height" | "mimeType">;

/** Open the phone's own picture chooser. Nothing, if it is closed again. */
export async function choosePictures(most: number): Promise<Chosen[]> {
  const got = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, allowsMultipleSelection: most > 1, selectionLimit: most });
  return got.canceled ? [] : got.assets.slice(0, most);
}

const says = (bytes: Uint8Array, word: string, from: number, to = from) => {
  const last = Math.min(to, bytes.length - word.length);
  for (let i = from; i <= last; i++) if ([...word].every((letter, n) => bytes[i + n] === letter.charCodeAt(0))) return true;
  return false;
};
/** Whether it is a moving picture. A sticker saved from a chat is a WebP that moves, and says so near its start; so does a PNG. */
const moves = (bytes: Uint8Array) => says(bytes, "GIF8", 0) || (says(bytes, "WEBP", 8) && says(bytes, "ANIM", 12, 65_536)) || (says(bytes, "PNG", 1) && says(bytes, "acTL", 8, 65_536));

/**
 * A picture ready to be posted: no larger than a screen needs, and drawn
 * afresh, which leaves behind what a phone writes into its photos (the place
 * it was taken, for one). Everybody can read what is posted. One that moves
 * goes as it is, or it would stand still.
 */
export async function readyPicture(chosen: Chosen, side: number): Promise<Picture> {
  const small = (picture: Picture) => {
    if (picture.bytes.length > MOST_BYTES) throw new Error("That picture is too large: 10 MB is the most.");
    return picture;
  };
  const seeThrough = /png|webp|gif/.test(chosen.mimeType ?? "");
  let ready: Picture | null = null;
  try {
    if (seeThrough) {
      const bytes = await new File(chosen.uri).bytes();
      if (moves(bytes)) ready = { uri: chosen.uri, bytes };
    }
    if (!ready) {
      const drawing = ImageManipulator.manipulate(chosen.uri);
      if (Math.max(chosen.width, chosen.height) > side) drawing.resize(chosen.width >= chosen.height ? { width: side } : { height: side });
      const { uri } = await (await drawing.renderAsync()).saveAsync({ compress: 0.87, format: seeThrough ? SaveFormat.WEBP : SaveFormat.JPEG });
      ready = { uri, bytes: await new File(uri).bytes() };
    }
  } catch {
    throw new Error("This phone can't open that picture. Try another one.");
  }
  return small(ready);
}

const stored = new WeakMap<Picture, string>();

/** Store a picture, and say what it is called there. Asked again for the same one, it answers at once: after a closed passkey prompt nothing is sent twice. */
export async function storePicture(picture: Picture): Promise<string> {
  const known = stored.get(picture);
  if (known) return known;
  try {
    // The file itself: React Native makes no Blob out of bytes in memory, so handed those the store is never even asked.
    const { blobId } = await walrus.upload(umbraConfig, await (await fetch(picture.uri)).blob());
    stored.set(picture, blobId);
    return blobId;
  } catch {
    throw new Error("The picture couldn't be stored. Check your connection and try again.");
  }
}
