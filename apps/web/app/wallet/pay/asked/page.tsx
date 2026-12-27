import type { Metadata } from "next";
import { WalletPay } from "@/components/wallet-pay";
import { CARD_PICTURE, about } from "@/lib/cards";
import { askedFor } from "@/lib/server/asked-for";

/**
 * /wallet/pay as the apps that show what a link is about get it (middleware.ts):
 * the same page, with how much is asked for in its title. That has to be looked
 * up, so nobody who is about to pay is kept waiting for it.
 */
export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<Metadata> {
  const query = new URLSearchParams(Object.entries(await searchParams).flatMap(([name, value]) => [value ?? []].flat().map((one) => [name, one])));
  const asked = await askedFor(query);
  if (!asked) return about("pay", { partly: true });
  // The amount stands before a name its owner chose: an app that shortens a title cuts the end.
  const title = asked.from ? `${asked.amount} to pay to ${asked.from}, a shop on ReeF` : `Somebody asks you for ${asked.amount}`;
  const description = `Check the amount and who it goes to, then pay with your fingerprint or face.${asked.from ? " Shops choose their own names." : ""}`;
  /** the link again with only these in it, as they were read here */
  const its = (...names: string[]) => new URLSearchParams([...query].filter(([name]) => names.includes(name)));
  // The line somebody wrote about it ("for") goes on to the page, and stays off ReeF's picture.
  const images = [{ ...CARD_PICTURE, url: `/api/pay/card?${its("order", "to", "coin", "amount")}`, alt: title, type: "image/jpeg" }];
  return {
    title: `${title} · ReeF`,
    description,
    openGraph: { title, description, siteName: "ReeF", type: "website", url: `/wallet/pay?${its("order", "to", "coin", "amount", "for")}`, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export default function Page() {
  return <WalletPay />;
}
