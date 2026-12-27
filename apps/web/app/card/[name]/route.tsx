import { CARDS, type Card } from "@/lib/cards";
import { pagePicture } from "@/lib/server/page-picture";

/** /card/<page>.jpg: the picture beside a link to one of ReeF's own pages. All of them are drawn when the site is built, and nothing else is here. */
export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => Object.keys(CARDS).map((card) => ({ name: `${card}.jpg` }));

export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const card = (await params).name.replace(/\.jpg$/, "") as Card;
  return new Response(new Uint8Array(await pagePicture(card)), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400" } });
}
