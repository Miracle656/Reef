import { ShopPage } from "@/components/shop-page";

/** /shop/<handle>: a shop's public page: its name and price list, and a button to pay. */
export default async function Page({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  return <ShopPage handle={handle.toLowerCase()} />;
}
