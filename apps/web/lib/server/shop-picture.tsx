import { quoted, straight } from "@/lib/post-text";
import { TONE } from "@/lib/tones";
import { askedFor, shopCalled } from "./asked-for";
import { FONTS, fewer, lettered } from "./link-letters";
import { Awning, Ground, H, Line, Lockup, PAD, W, Words, drawn, once, send } from "./picture-parts";

/**
 * The pictures of links that come from one shop or one person: a shop's own
 * page, its name on the sign, and a request for money, how much it is. A shop's
 * prices aren't on it, because apps keep these pictures for days.
 *
 * Anybody can open a shop under almost any name. So both say that it is a shop
 * on ReeF, a shop's own page gives the web name too, which only one shop can
 * have, and what a shop says of itself stands in quotes.
 */

const w = W - PAD * 2;

const Foot = ({ handle }: { handle: string | null }) => (
  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
      {handle === null ? null : <Line text="A shop on" px={34} weight={500} max={200} />}
      <Lockup />
    </div>
    {handle ? <Line text={`intodreef.xyz/shop/${handle}`} px={30} weight={500} max={720} /> : null}
  </div>
);

const ShopPicture = ({ name, about = "", handle = null }: { name: string; about?: string; handle?: string | null }) => (
  <Ground tone={TONE.shop}>
    <Awning />
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: W, height: H, padding: `166px ${PAD}px 46px` }}>
      <Words text={name} w={w} h={about ? 276 : 330} most={260} least={60} />
      <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
        {about ? <Line text={quoted(about)} px={38} weight={900} max={w} /> : null}
        <Foot handle={handle} />
      </div>
    </div>
  </Ground>
);

const AskPicture = ({ amount, from }: { amount: string; from: string }) => (
  <Ground tone={TONE.send}>
    {from ? <Awning height={92} /> : null}
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: W, height: H, padding: `${from ? 134 : PAD}px ${PAD}px 46px` }}>
      {from ? (
        <div style={{ display: "flex", gap: 20 }}>
          <Line text={from} px={68} weight={900} max={w - 300} />
          <Line text="asks for" px={68} weight={500} max={280} />
        </div>
      ) : (
        <Line text="You are asked for" px={84} weight={900} max={w} />
      )}
      <Words text={amount} w={w} h={from ? 270 : 300} most={400} least={90} />
      <Foot handle={from ? "" : null} />
    </div>
  </Ground>
);

export async function shopPicture(handle: string): Promise<Response> {
  const found = await shopCalled(handle);
  if (!found) {
    const says = found === null ? "There is no shop here" : "A shop on ReeF";
    return send(null, [], () => once(says, () => drawn(<ShopPicture name={says} />, FONTS)));
  }
  const { texts, fonts } = await lettered([fewer(straight(found.name), 10), fewer(straight(found.about), 10)]);
  // A name in letters that can't be drawn gives way to the one in the link.
  return send(<ShopPicture name={texts[0] || found.handle} about={texts[1]} handle={found.handle} />, fonts, () => drawn(<ShopPicture name={found.handle} handle={found.handle} />, FONTS));
}

export async function askPicture(query: URLSearchParams): Promise<Response> {
  const asked = await askedFor(query);
  if (!asked) return send(null, [], () => once("pay", async () => (await import("./page-picture")).pagePicture("pay")));
  const { texts, fonts } = await lettered([fewer(straight(asked.from ?? ""), 10)]);
  return send(<AskPicture amount={asked.amount} from={texts[0]!} />, fonts, () => drawn(<AskPicture amount={asked.amount} from="" />, FONTS));
}
