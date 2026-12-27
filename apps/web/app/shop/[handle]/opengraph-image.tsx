import { CARD_PICTURE } from "@/lib/cards";
import { shopPicture } from "@/lib/server/shop-picture";

export const alt = "A shop on ReeF";
export const size = CARD_PICTURE;
export const contentType = "image/jpeg";
export const maxDuration = 15;

export default async function Image({ params }: { params: Promise<{ handle: string }> }) {
  return shopPicture((await params).handle);
}
