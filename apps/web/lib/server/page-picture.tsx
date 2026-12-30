/* eslint-disable @next/next/no-img-element */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import sharp from "sharp";
import { RIDGES } from "@/components/fingerprint";
import { GLYPH } from "@/components/glyph";
import { DROP } from "@/components/reef-mark";
import { TRACK } from "@/lib/big-type";
import { CARDS, cardTone, type Card } from "@/lib/cards";
import { DESIGNS, cardSvg } from "@/lib/claim-art/poster";
import { TONE, toneOf } from "@/lib/tones";
import { FONTS } from "./link-letters";
import { Awning, Face, Ground, H, INK, Lockup, PAD, PAPER, Say, W, at, drawn } from "./picture-parts";

/**
 * The pictures of links to ReeF's own pages, 1200 by 630: what the page promises
 * in large words on its colour, and a drawing of the thing itself. Each has its
 * own arrangement. They are drawn when the site is built (app/card/[name]).
 */

const NIGHT = "0 34px 60px rgba(21,21,26,0.3)";
/** A drawing from the site's own signs. */
const Sign = ({ d, size, color = INK, width = 2.4 }: { d: string; size: number; color?: string; width?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

const Print = ({ size, color = INK }: { size: number; color?: string }) => (
  <svg width={size} height={(size * 276) / 236} viewBox="2 0 236 276" fill="none" stroke={color} strokeWidth="12.5" strokeLinecap="round">
    {RIDGES.map((d) => (
      <path key={d} d={d} />
    ))}
  </svg>
);

/** The code that opens intodreef.xyz, a row of squares each. */
const CODE = "juyyn a703l ejcyl ejsrh eklzx a5poh jvfy7 10xs d9wcy durwh 3xpyv htucy jci4r 1lvt5 csd7r 8vceq dbwfs 1l3v juc0r a5qu0 ekqnv ej7ek eklch a5dui jv6w3".split(" ").map((r) => parseInt(r, 36).toString(2).padStart(25, "0"));
const Code = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 25 25" shapeRendering="crispEdges">
    <path d={CODE.flatMap((row, y) => [...row.matchAll(/1+/g)].map((m) => `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`)).join("")} fill={INK} />
  </svg>
);

/** ReeF's mark with some of its drops taken and the rest outlined (components/places.tsx). */
const Petals = ({ taken, size, style }: { taken: number; size: number; style?: CSSProperties }) => (
  <svg width={size} height={size} viewBox="-103 -103 206 206" fill="none" style={style}>
    {[180, 270, 0, 90].map((turn, i) => (
      <path key={turn} d={DROP} transform={`rotate(${turn})`} {...(i < taken ? { fill: INK } : { stroke: INK, strokeWidth: 4.6, strokeLinecap: "round", strokeDasharray: "9 9.6" })} />
    ))}
    {taken >= 3 ? <circle r={6} fill={INK} /> : null}
  </svg>
);

/** Something of ours in `public`. */
const file = (path: string) => `data:image/png;base64,${readFileSync(join(process.cwd(), "public", path)).toString("base64")}`;

const Bank = ({ code, size, style }: { code: string; size: number; style?: CSSProperties }) => (
  <div style={{ display: "flex", width: size, height: size, borderRadius: size * 0.24, overflow: "hidden", background: "#fff", boxShadow: "0 18px 34px rgba(21,21,26,0.2)", ...style }}>
    <img src={file(`banks/${code}.png`)} width={size} height={size} alt="" />
  </div>
);

/** Nobody's address: only the colours it picks (components/sample-post.tsx). */
const NOBODY = "0x0501020300";

/** Each page's own arrangement of its large words and a drawing. The words are those of lib/cards.ts, but for Send's, where the $0 is the drawing. Any others belong to a drawing: a price, a name on a card. */
const DRAWN: Record<Card, () => ReactNode | Promise<ReactNode>> = {
  shop: () => (
    <>
      <Awning />
      <div style={at(PAD, 150)}>
        <Say lines={CARDS.shop.says} px={128} />
      </div>
      <div style={at(PAD, H - 90)}>
        <Lockup />
      </div>
      <div style={at(712, 150, { flexDirection: "column", width: 440, height: 600, borderRadius: 50, padding: "42px 40px", background: INK, color: PAPER, transform: "rotate(4deg)", boxShadow: NIGHT })}>
        <div style={{ fontSize: 57, fontWeight: 900, letterSpacing: "-0.04em", lineHeight: 1 }}>Ada’s Fashion</div>
        {[
          ["Blue dress", "$12.50", "2"],
          ["Scarf", "$4.00", "1"],
        ].map(([name, price, n]) => (
          <div key={name} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 24, paddingTop: 22, borderTop: "2px solid rgba(246,245,241,0.22)" }}>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ fontSize: 33, fontWeight: 900, letterSpacing: "-0.02em", lineHeight: 1.1 }}>{name}</div>
              <div style={{ fontSize: 27, fontWeight: 500 }}>{price}</div>
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 68, height: 68, borderRadius: 68, background: TONE.shop, color: INK, fontSize: 32, fontWeight: 900 }}>{n}</div>
          </div>
        ))}
        <div style={{ display: "flex", alignItems: "center", height: 78, marginTop: 30, paddingLeft: 34, borderRadius: 78, background: PAPER, color: INK, fontSize: 32, fontWeight: 900, letterSpacing: "-0.02em" }}>Pay $29.00</div>
      </div>
    </>
  ),

  link: async () => {
    const card = await sharp(Buffer.from(cardSvg(DESIGNS.birthday, { amount: "$25.00" }, "pp"))).resize(1520).png().toBuffer();
    return (
      <>
        <div style={at(PAD, 40)}>
          <Say lines={CARDS.link.says} px={158} />
        </div>
        <div style={at(PAD, H - 98)}>
          <Lockup />
        </div>
        <div style={at(424, 332, { width: 760, height: 399, borderRadius: 34, overflow: "hidden", transform: "rotate(-6deg)", boxShadow: NIGHT })}>
          <img src={`data:image/png;base64,${card.toString("base64")}`} width={760} height={399} alt="" />
        </div>
      </>
    );
  },

  invite: () => (
    <>
      <div style={at(PAD, PAD)}>
        <Lockup />
      </div>
      <div style={at(PAD, 262)}>
        <Say lines={CARDS.invite.says} px={138} />
      </div>
      <Petals taken={4} size={330} style={{ position: "absolute", left: 640, top: -58 }} />
      <Petals taken={4} size={330} style={{ position: "absolute", left: 934, top: 74 }} />
      <Petals taken={2} size={330} style={{ position: "absolute", left: 756, top: 318 }} />
    </>
  ),

  invited: () => (
    <>
      <div style={at(PAD, PAD)}>
        <Lockup />
      </div>
      <div style={at(PAD, 262)}>
        <Say lines={CARDS.invited.says} px={160} />
      </div>
      <Petals taken={3} size={590} style={{ position: "absolute", left: 590, top: 20 }} />
      <div style={at(988, 272, { fontSize: 78, fontWeight: 900, letterSpacing: "-0.03em", lineHeight: 1 })}>you</div>
    </>
  ),

  cashout: () => (
    <>
      <div style={at(PAD, PAD)}>
        <Lockup />
      </div>
      <div style={at(PAD, 170)}>
        <Say lines={CARDS.cashout.says} px={134} />
      </div>
      <div style={at(664, -76, { fontSize: 800, fontWeight: 900, lineHeight: 1, letterSpacing: "-0.03em" })}>₦</div>
      <Bank code="058" size={148} style={{ position: "absolute", left: 592, top: 54, transform: "rotate(-9deg)" }} />
      <Bank code="044" size={132} style={{ position: "absolute", left: 1036, top: 34, transform: "rotate(8deg)" }} />
      <Bank code="100004" size={150} style={{ position: "absolute", left: 1022, top: 452, transform: "rotate(-6deg)" }} />
    </>
  ),

  add: () => (
    <>
      <div style={at(PAD, 48)}>
        <Say lines={CARDS.add.says} px={158} />
      </div>
      <div style={at(PAD, H - 98)}>
        <Lockup />
      </div>
      <Bank code="044" size={150} style={{ position: "absolute", left: 318, top: 452, transform: "rotate(-16deg)" }} />
      <Bank code="100004" size={150} style={{ position: "absolute", left: 400, top: 418, transform: "rotate(-3deg)" }} />
      <Bank code="058" size={150} style={{ position: "absolute", left: 486, top: 436, transform: "rotate(11deg)" }} />
      <svg width={260} height={120} viewBox="0 0 260 120" style={{ position: "absolute", left: 652, top: 414, transform: "scale(0.8)", transformOrigin: "left" }}>
        <path d="M6 84C70 20 170 18 246 58" fill="none" stroke={INK} strokeWidth={13} strokeLinecap="round" strokeDasharray="1 31" />
      </svg>
      <img src={file("usdc.png")} width={400} height={400} style={{ position: "absolute", left: 852, top: 300 }} alt="" />
    </>
  ),

  send: () => (
    <>
      <div style={at(PAD, 40)}>
        <Say lines={["Send dollars for"]} px={118} />
      </div>
      <div style={at(PAD, H - 98)}>
        <Lockup />
      </div>
      <div style={at(440, 122, { fontSize: 610, fontWeight: 900, lineHeight: 1, letterSpacing: `${TRACK}em` })}>$0</div>
    </>
  ),

  receive: () => (
    <>
      <div style={at(PAD, PAD)}>
        <Lockup />
      </div>
      <div style={at(PAD, 180)}>
        <Say lines={CARDS.receive.says} px={136} />
      </div>
      <div style={at(662, 66, { padding: 46, borderRadius: 72, background: PAPER, transform: "rotate(7deg)", boxShadow: NIGHT })}>
        <Code size={402} />
      </div>
    </>
  ),

  swap: () => (
    <>
      <div style={at(PAD, PAD)}>
        <Lockup />
      </div>
      <div style={at(PAD, 172)}>
        <Say lines={CARDS.swap.says} px={140} />
      </div>
      <div style={at(664, 30, { alignItems: "center", justifyContent: "center", width: 372, height: 372, borderRadius: 372, background: "#fff", boxShadow: NIGHT })}>
        <img src={file("sui.png")} width={230} height={230} style={{ objectFit: "contain" }} alt="" />
      </div>
      <img src={file("usdc.png")} width={400} height={400} style={{ position: "absolute", left: 860, top: 276 }} alt="" />
    </>
  ),

  earn: () => (
    <>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", left: 0, top: 0 }}>
        <path d="M0 590C170 574 236 470 400 474S640 384 780 368S980 210 1200 92V630H0z" fill={INK} />
      </svg>
      <div style={at(PAD, 48)}>
        <Say lines={CARDS.earn.says} px={146} />
      </div>
      <div style={at(W - 244, H - 98)}>
        <Lockup color={TONE.earn} />
      </div>
    </>
  ),

  pay: () => (
    <>
      <div style={at(PAD, PAD)}>
        <Lockup />
      </div>
      <div style={at(PAD, 266)}>
        <Say lines={CARDS.pay.says} px={158} />
      </div>
      <div style={at(790, 20)}>
        <Print size={470} />
      </div>
    </>
  ),

  apps: () => (
    <>
      <div style={at(PAD, PAD)}>
        <Lockup />
      </div>
      <div style={at(PAD, 270)}>
        <Say lines={CARDS.apps.says} px={130} />
      </div>
      <div style={at(730, -64, { flexWrap: "wrap", gap: 26, width: 640, transform: "rotate(-9deg)" })}>
        {(
          [
            ["swap", TONE.cashout, INK],
            ["drop", INK, TONE.receive],
            ["bank", TONE.earn, INK],
            ["picture", PAPER, INK],
            ["globe", TONE.shop, INK],
            ["at", TONE.link, INK],
            ["shop", INK, TONE.shop],
            ["send", TONE.add, INK],
            ["bell", TONE.receive, INK],
            ["feed", TONE.feed, INK],
            ["save", PAPER, INK],
            ["repost", INK, TONE.home],
          ] as const
        ).map(([name, tone, ink]) => (
          <div key={name} style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 178, height: 178, borderRadius: 50, background: tone }}>
            <Sign d={GLYPH[name]} size={98} color={ink} width={2.5} />
          </div>
        ))}
      </div>
    </>
  ),

  feed: () => (
    <>
      <div style={at(PAD, 48)}>
        <Say lines={CARDS.feed.says} px={150} />
      </div>
      <div style={at(PAD, H - 98)}>
        <Lockup />
      </div>
      <div style={at(600, 316, { flexDirection: "column", width: 640, height: 460, borderRadius: 54, padding: "34px 40px", background: toneOf(NOBODY), transform: "rotate(-5deg)", boxShadow: NIGHT })}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <Face address={NOBODY} size={64} />
          <div style={{ fontSize: 34, fontWeight: 900, letterSpacing: "-0.02em" }}>A sample post</div>
        </div>
        <div style={{ display: "flex", marginTop: 18, fontSize: 80, fontWeight: 900, lineHeight: 0.98, letterSpacing: "-0.025em" }}>Paid for lunch in dollars.</div>
      </div>
    </>
  ),

  name: () => (
    <>
      <div style={at(PAD, PAD)}>
        <Lockup />
      </div>
      <div style={at(PAD, 248)}>
        <Say lines={CARDS.name.says} px={176} />
      </div>
      <div style={at(616, -130, { fontSize: 760, fontWeight: 900, lineHeight: 1 })}>@</div>
    </>
  ),

  search: () => (
    <>
      <div style={at(PAD, PAD)}>
        <Lockup />
      </div>
      <div style={at(PAD, 262)}>
        <Say lines={CARDS.search.says} px={160} />
      </div>
      <svg width={560} height={640} viewBox="0 0 560 640" style={{ position: "absolute", left: 660, top: 26 }}>
        <path d="M396 396L560 560" stroke={INK} strokeWidth={84} strokeLinecap="round" />
        <circle cx="236" cy="236" r="206" fill={PAPER} stroke={INK} strokeWidth={44} />
      </svg>
      <Face address={NOBODY} size={300} style={{ position: "absolute", left: 746, top: 112 }} />
    </>
  ),

  notifications: () => (
    <>
      <div style={at(PAD, PAD)}>
        <Lockup />
      </div>
      <div style={at(PAD, 248)}>
        <Say lines={CARDS.notifications.says} px={172} />
      </div>
      <svg width={620} height={620} viewBox="0 0 24 24" fill={INK} stroke={INK} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" style={{ position: "absolute", left: 590, top: -14, transform: "rotate(9deg)" }}>
        <path d={GLYPH.bell} />
      </svg>
      <div style={at(948, 40, { alignItems: "center", justifyContent: "center", width: 196, height: 196, borderRadius: 196, background: TONE.cashout, border: `14px solid ${TONE.activity}`, fontSize: 118, fontWeight: 900, lineHeight: 1, letterSpacing: `${TRACK}em` })}>3</div>
    </>
  ),

  profile: () => (
    <>
      <div style={at(PAD, PAD)}>
        <Lockup />
      </div>
      <div style={at(PAD, 262)}>
        <Say lines={CARDS.profile.says} px={150} />
      </div>
      <Face address={NOBODY} size={680} style={{ position: "absolute", left: 660, top: -25 }} />
    </>
  ),

  docs: () => (
    <>
      <div style={at(PAD, 40)}>
        <Say lines={CARDS.docs.says} px={206} />
      </div>
      <div style={at(PAD, 478, { gap: 20 })}>
        {(
          [
            ["Use it", TONE.receive],
            ["Build on it", TONE.shop],
            ["Look inside", TONE.link],
          ] as const
        ).map(([name, tone]) => (
          <div key={name} style={{ display: "flex", width: 349, height: 220, padding: "26px 30px", borderRadius: 44, background: tone, fontSize: 50, fontWeight: 900, letterSpacing: "-0.035em", lineHeight: 1 }}>
            {name}
          </div>
        ))}
      </div>
    </>
  ),

  pitch: () => (
    <>
      <div style={at(PAD, PAD)}>
        <Lockup />
      </div>
      <div style={at(PAD, 172)}>
        <Say lines={CARDS.pitch.says} px={132} />
      </div>
      <div style={at(812, 168)}>
        <Print size={470} />
      </div>
    </>
  ),

  wallet: () => (
    <>
      <div style={at(PAD, PAD)}>
        <Lockup />
      </div>
      <div style={at(PAD, 172)}>
        <Say lines={CARDS.wallet.says} px={132} />
      </div>
      <div style={at(764, 60)}>
        <Print size={540} />
      </div>
    </>
  ),

  quantum: () => (
    <>
      <div style={at(PAD, PAD)}>
        <Lockup />
      </div>
      <div style={at(PAD, 270)}>
        <Say lines={CARDS.quantum.says} px={152} />
      </div>
      <Keys />
    </>
  ),

  about: () => (
    <>
      <div style={at(PAD, PAD)}>
        <Lockup />
      </div>
      <div style={at(PAD, 268)}>
        <Say lines={CARDS.about.says} px={138} />
      </div>
      <div style={at(800, 74, { flexDirection: "column", width: 330, height: 700, borderRadius: 66, padding: 14, background: INK, transform: "rotate(6deg)", boxShadow: NIGHT })}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flex: 1, borderRadius: 54, background: TONE.home, paddingTop: 26 }}>
          <div style={{ width: 84, height: 24, borderRadius: 24, background: INK }} />
          <div style={{ display: "flex", marginTop: 44, fontSize: 24, fontWeight: 900 }}>Your dollars</div>
          <div style={{ display: "flex", fontSize: 84, fontWeight: 900, letterSpacing: "-0.03em", lineHeight: 1 }}>$248</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, width: 272, marginTop: 40 }}>
            {(["send", "receive", "cashout", "shop"] as const).map((job) => (
              <div key={job} style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 130, height: 130, borderRadius: 38, background: TONE[job] }}>
                <Sign d={GLYPH[({ send: "send", receive: "scan", cashout: "bank", shop: "shop" } as const)[job]]} size={66} width={2.5} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  ),
};

/** Two keys, one across the other: the passkey's, and the one it makes. */
function Keys() {
  const Key = ({ color, turn, x, y }: { color: string; turn: number; x: number; y: number }) => (
    <svg width={620} height={260} viewBox="0 0 620 260" style={{ position: "absolute", left: x, top: y, transform: `rotate(${turn}deg)` }}>
      <path d="M130 6a124 124 0 1 0 116 168h92v52h64v-52h56v72h64v-72h42a34 34 0 0 0 34-34v-20a34 34 0 0 0-34-34H246A124 124 0 0 0 130 6zM130 76a54 54 0 1 1 0 108 54 54 0 0 1 0-108z" fill={color} fillRule="evenodd" />
    </svg>
  );
  return (
    <>
      <Key color={PAPER} turn={35} x={646} y={118} />
      <Key color={INK} turn={-35} x={646} y={252} />
    </>
  );
}

/** The picture of a link to one of ReeF's own pages, as a JPEG. */
export async function pagePicture(card: Card): Promise<Buffer> {
  const inside = await DRAWN[card]();
  return drawn((<Ground tone={cardTone(card)}>{inside}</Ground>) as ReactElement, FONTS);
}
