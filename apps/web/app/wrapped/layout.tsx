import type { Metadata } from "next";
import { wrapped } from "@umbra/core";

const title = `Sui Wrapped ${wrapped.WRAPPED_YEAR}: what lives in your wallet?`;
const description = "Any wallet's year on Sui: its apps, its coins, its rhythm, and which reef creature it is. It reads public history and signs nothing.";

/** What a shared link to Wrapped says; its picture is opengraph-image.jpg. */
export const metadata: Metadata = {
  title: `Sui Wrapped ${wrapped.WRAPPED_YEAR}`,
  description,
  openGraph: { title, description, siteName: "ReeF", type: "website", url: "/wrapped" },
  twitter: { card: "summary_large_image", title, description },
};

export default function WrappedLayout({ children }: { children: React.ReactNode }) {
  return children;
}
