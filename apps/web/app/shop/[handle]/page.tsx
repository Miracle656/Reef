import type { Metadata } from "next";
import { ShopPage } from "@/components/shop-page";
import { CARD_PICTURE } from "@/lib/cards";
import { quoted, straight } from "@/lib/post-text";
import { shopCalled } from "@/lib/server/asked-for";

interface Props {
  params: Promise<{ handle: string }>;
}

/** What a link to a shop shows: its own name, that it is a shop on ReeF and not ReeF itself, and in quotes what it says of itself. Its picture is opengraph-image.tsx. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const found = await shopCalled(handle);
  const name = found ? straight(found.name) : found === null ? "There is no shop here" : "A shop on ReeF";
  const title = found ? `${name}, a shop on ReeF` : name;
  const about = straight(found?.about ?? "").trim();
  const description = found === null ? "Check the link with whoever sent it." : about ? quoted(about) : "Pay in dollars, straight from your own wallet.";
  // Apps keep a picture by its address: a shop that changes gets another, and so does one that opens where there was none.
  const images = [{ ...CARD_PICTURE, url: `/shop/${encodeURIComponent(handle)}/opengraph-image?v=${found ? found.updatedAtMs : found === null ? "none" : "unread"}`, alt: title, type: "image/jpeg" }];
  return {
    title: `${name} · ReeF`,
    description,
    openGraph: { title, description, siteName: "ReeF", type: "website", images, ...(found ? { url: `/shop/${found.handle}` } : {}) },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

/** /shop/<handle>: a shop's public page: its name and price list, and a button to pay. */
export default async function Page({ params }: Props) {
  const { handle } = await params;
  return <ShopPage handle={handle.toLowerCase()} />;
}
