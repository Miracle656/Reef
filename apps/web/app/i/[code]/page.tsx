import { invite } from "@umbra/core";
import { Invited } from "@/components/invited";
import { about } from "@/lib/cards";

/** Somebody's own link: nothing for a search engine to list. */
export const metadata = { ...about("invited"), robots: { index: false, follow: false } };

/** /i/<code>: where somebody's invite opens, for a person who may never have heard of ReeF. A link that got damaged on the way still lets them in; it only can't be counted. */
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <Invited code={invite.isInviteCode(code) ? code : null} />;
}
