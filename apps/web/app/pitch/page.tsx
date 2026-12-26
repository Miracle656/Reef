/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Big } from "@/components/big";
import { DocsPicture } from "@/components/docs-pictures";
import { Fingerprint } from "@/components/fingerprint";
import { GLYPH, Glyph } from "@/components/glyph";
import { ReefMark } from "@/components/reef-mark";
import { ems } from "@/lib/big-type";
import { TONE, type Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";
import { DeckKeys } from "./keys";

export const metadata: Metadata = {
  title: "ReeF: the pitch",
  description: "ReeF is the Sui super app: a passkey dollar wallet, a feed of posts you own, and every Sui app, behind one passkey.",
};

/**
 * The pitch deck, as a page (intodreef.xyz/pitch): a colour a slide, one thing
 * on each. Words and pictures only; it reads no wallet. Every claim here is one
 * the README also makes; keep the two in step, and keep what isn't proven on
 * the proof slide.
 */

const PAGE = "mx-auto w-full px-5 sm:px-10 lg:max-w-[calc(var(--u)*108)] lg:px-[calc(var(--u)*4)]";
const HEAD = "font-black leading-[0.92] tracking-[-0.03em] [text-wrap:balance] text-[clamp(52px,14.4vw,128px)] lg:text-[min(calc(var(--u)*9.4),var(--fit))]";
/** On a wide screen a slide is drawn in this unit, so all of it grows and shrinks together, like a slide on a projector. */
const UNIT = "min(1vw, 1.7dvh)";
const REPO = "https://github.com/Miracle656/Reef";

/** A whole screen of one colour. */
function Slide({ tone, children, room = "lg:py-[calc(var(--u)*5.5)]", behind }: { /** without one it is ReeF's black */ tone?: Tone; children: ReactNode; /** the space round and between its parts on a wide screen */ room?: string; behind?: ReactNode }) {
  return (
    <section data-slide className={cn("relative flex min-h-dvh flex-col overflow-clip", tone ? "on-tint" : "on-black")} style={{ background: tone ? TONE[tone] : "#15151a" }}>
      {behind}
      <div className={cn(PAGE, "relative z-10 flex flex-1 flex-col justify-center gap-8 pb-28 pt-16 lg:gap-[calc(var(--u)*3)]", room)}>{children}</div>
    </section>
  );
}

/** What a slide says: on a wide screen a sentence a line, as large as the longest allows. `of` is the share of the width it has. */
const Head = ({ says, of = 1, className = "" }: { says: readonly string[]; of?: number; className?: string }) => (
  <h2 className={cn(HEAD, className)} style={{ ["--fit" as string]: `calc((min(100vw, var(--u) * 108) - var(--u) * 8) * ${of} / ${Math.max(...says.map(ems)).toFixed(2)})` }}>
    {says.map((line) => (
      <span key={line} className="lg:block">
        {line}{" "}
      </span>
    ))}
  </h2>
);

const Lead = ({ children }: { children: ReactNode }) => <p className="max-w-[880px] text-[19px] font-bold leading-[1.25] tracking-[-0.015em] sm:text-[27px] lg:max-w-[calc(var(--u)*76)] lg:text-[max(20px,calc(var(--u)*2.05))]">{children}</p>;

/** One thing to say on a slide: large words, then a sentence. */
const Point = ({ title, children }: { title: string; children: ReactNode }) => (
  <div>
    <h3 className="text-[25px] font-black leading-[1] tracking-[-0.035em] sm:text-[36px] lg:text-[max(24px,calc(var(--u)*2.7))]">{title}</h3>
    <p className="mt-2 max-w-[46ch] text-[16.5px] font-medium leading-[1.32] sm:text-[21px] lg:text-[max(16px,calc(var(--u)*1.48))]">{children}</p>
  </div>
);

/** How a thing stands: live, a preview, or not there yet. */
const Tag = ({ children, on = false }: { children: ReactNode; on?: boolean }) => <span className={cn("inline-flex h-8 w-fit shrink-0 items-center rounded-full px-3.5 text-[14px] font-bold lg:h-9 lg:text-[16px]", on ? "bg-ink text-on-ink" : "bg-surface-muted")}>{children}</span>;

const PLUGS: { tone: Tone; name: string; says: string; line: string; live: boolean }[] = [
  { tone: "home", name: "Wallet", says: "Live", live: true, line: "Hold dollars, send them free, put them in a link, and move between them and naira." },
  { tone: "activity", name: "Feed", says: "Preview on testnet", live: false, line: "Profiles, posts and follows that are objects you own." },
  { tone: "shop", name: "Apps", says: "Live", live: true, line: "Sui's apps with your wallet in them. You see what they will do before you sign." },
];

const PROOF: [what: string, state: string, says: string, live: boolean][] = [
  ["Wallet", "On mainnet, with real passkeys and real money.", "Live", true],
  ["Naira in and out", "On mainnet, through Linq.", "Live", true],
  ["Money links", "On mainnet. A real one has been made and collected.", "Live", true],
  ["Mini apps", "Connect and sign work. A full transaction is not yet proven end to end.", "Live", true],
  ["Feed", "On testnet, with sponsored posting.", "Preview", false],
  ["Android", "A build to install, with the wallet, the feed and an app browser. In no store yet.", "Preview", false],
  ["Recovery", "A lost passkey that wasn't synced is lost money. A backup passkey is planned.", "None yet", false],
];

export default function PitchPage() {
  return (
    <main className="relative overflow-x-clip bg-[#15151a]" style={{ ["--u" as string]: UNIT }}>
      {/* 1 */}
      <Slide
        tone="home"
        room="lg:pb-[calc(var(--u)*5)] lg:pt-[calc(var(--u)*8)]"
        behind={
          <>
            <div className={cn(PAGE, "absolute inset-x-0 top-0 z-20 flex h-[72px] items-center justify-between lg:h-[96px]")}>
              <a href="/" aria-label="ReeF home" className="flex items-center gap-2.5">
                <ReefMark size={34} tone="current" />
                <span className="text-[25px] font-black tracking-[-0.045em]">ReeF</span>
              </a>
              <a href="/" className="flex h-11 items-center rounded-full bg-ink px-5 text-[15px] font-bold text-on-ink transition-transform active:scale-95">
                Open the app
              </a>
            </div>
            <Fingerprint className="absolute -bottom-24 -right-16 w-[300px] lg:-bottom-[calc(var(--u)*13)] lg:right-[calc(var(--u)*-3)] lg:w-[calc(var(--u)*31)]" />
          </>
        }
      >
        <h1 className="text-[clamp(56px,16.2vw,142px)] font-black leading-[0.88] tracking-[-0.03em] lg:text-[calc(var(--u)*12.4)]">
          Your money.
          <br />
          Your posts.
          <br />
          One passkey.
        </h1>
        <div className="max-lg:pb-32 lg:max-w-[56%]">
          <Lead>The Sui super app: a dollar wallet you open with your fingerprint, a feed where your posts are yours, and Sui&apos;s apps with your wallet already in them.</Lead>
        </div>
      </Slide>

      {/* 2 */}
      <Slide>
        <Head says={["Sui has every part.", "Nobody put them together."]} />
        <ol className="grid gap-x-10 gap-y-7 lg:grid-cols-4">
          {[
            ["A seed phrase", "Twelve words on paper before you can receive a single dollar."],
            ["A gas token", "You must buy SUI before you can send the dollars you already hold."],
            ["A site for every app", "Each has its own address and its own way in, and nothing says which to trust."],
            ["No way home", "Someone paid in Lagos still has to trust a stranger on a peer-to-peer market to reach naira."],
          ].map(([title, line], i) => (
            <li key={title} className="grid grid-cols-[64px_minmax(0,1fr)] items-start lg:block">
              <span aria-hidden className="block text-[84px] font-black leading-[0.72] tracking-[-0.018em] lg:mb-[calc(var(--u)*1.8)] lg:text-[calc(var(--u)*12)]" style={{ color: TONE[(["cashout", "shop", "link", "add"] as const)[i]!] }}>
                {i + 1}
              </span>
              <Point title={title!}>{line}</Point>
            </li>
          ))}
        </ol>
      </Slide>

      {/* 3 */}
      <Slide tone="receive">
        <Head says={["One account.", "Everything plugs into it."]} />
        <Lead>The passkey on your phone is the account. It makes the wallet, signs your posts and connects you to apps. No seed phrase, no password, and ReeF never holds a key.</Lead>
        <div className="grid gap-2.5 lg:grid-cols-3 lg:gap-4">
          {PLUGS.map((p) => (
            <div key={p.name} className="flex flex-col justify-between gap-6 rounded-[30px] p-5 lg:min-h-[calc(var(--u)*16.5)] lg:rounded-[42px] lg:p-[calc(var(--u)*2.2)]" style={{ background: TONE[p.tone] }}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="text-[44px] font-black leading-[0.86] tracking-[-0.035em] lg:text-[max(44px,calc(var(--u)*5.4))]">{p.name}</h3>
                <Tag on={p.live}>{p.says}</Tag>
              </div>
              <p className="max-w-[34ch] text-[16.5px] font-bold leading-[1.28] lg:text-[max(16px,calc(var(--u)*1.5))]">{p.line}</p>
            </div>
          ))}
        </div>
      </Slide>

      {/* 4 */}
      <Slide tone="send">
        <div className="grid items-center gap-x-14 gap-y-7 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div>
            <div aria-hidden className="max-w-[350px] sm:max-w-[600px] lg:max-w-[calc(var(--u)*50)]">
              <Big text="$0" max={900} />
            </div>
            <Head says={["To send dollars."]} of={0.52} className="mt-3 lg:mt-0" />
          </div>
          <div className="space-y-7 lg:space-y-[calc(var(--u)*2.6)]">
            <Point title="No SUI needed">USDC and USDSUI go by Sui&apos;s gasless stablecoin transfer, so there is no sponsor to run either.</Point>
            <Point title="Two taps to a wallet">The first makes the passkey. The second proves to a Sui node that it can sign, before any money is sent there.</Point>
            <Point title="You sign what you saw">Every send and swap is built, tried on the network and shown. The passkey signs exactly those bytes.</Point>
            <Point title="Swap and earn">SUI to dollars and back on DeepBook, and a rate on dollars from NAVI. ReeF adds no fee to either.</Point>
          </div>
        </div>
      </Slide>

      {/* 5 */}
      <Slide tone="cashout">
        <Head says={["Naira in. Naira out."]} />
        <div className="grid items-end gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <DocsPicture of="cashout" />
          <div className="space-y-7 lg:space-y-[calc(var(--u)*2.6)]">
            <Point title="Cash out">The wallet sends the dollars itself to a one-time address, and Linq pays the bank account. The name on it is checked first.</Point>
            <Point title="Add money">Pay naira by bank transfer, and the dollars land in the wallet by themselves.</Point>
            <Point title="Nobody holds it">There is no balance with ReeF, going out or coming in.</Point>
          </div>
        </div>
      </Slide>

      {/* 6 */}
      <Slide tone="link">
        <div className="grid items-center gap-x-14 gap-y-8 lg:grid-cols-2">
          <Head says={["Money", "in a link."]} of={0.48} />
          <DocsPicture of="links" />
        </div>
        <div className="grid gap-x-12 gap-y-7 lg:grid-cols-3">
          <Point title="Send it in any chat">Dollars, SUI or both, on a card that suits the day.</Point>
          <Point title="No wallet needed">Whoever opens it makes one there and then, with a fingerprint. Each link can bring a new person to Sui.</Point>
          <Point title="No contract, no custody">Two keys can open it, the link&apos;s and the sender&apos;s. Nobody took it? The sender takes it back.</Point>
        </div>
      </Slide>

      {/* 7 */}
      <Slide tone="activity">
        <div className="grid items-center gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <Head says={["Posts you own.", "No fee to post."]} of={0.54} />
          <DocsPicture of="feed" />
        </div>
        <div className="grid gap-x-10 gap-y-7 lg:grid-cols-4">
          <Point title="Owned objects">A profile, a post and a follow list are Move objects held by the person. Posting touches no shared state.</Point>
          <Point title="Sponsored gas">A sponsor pays and the passkey signs. One prompt to post, follow or edit a profile.</Point>
          <Point title="Likes off-chain">A like is a signed message, not an object. That avoids the state bloat that pushes social apps onto their own chain.</Point>
          <Point title="Kept apart from money">It is a preview on testnet, so nothing on it shows a balance or moves a coin.</Point>
        </div>
      </Slide>

      {/* 8 */}
      <Slide tone="profile" room="lg:py-[calc(var(--u)*3.8)]">
        <Head says={["Any Sui app, with", "your wallet in it."]} />
        <Lead>An open protocol, not a private list. A builder adds one file and one script, and ReeF is in their wallet list. On a phone, ReeF opens any Sui site as it is.</Lead>
        <ol className="grid gap-x-10 gap-y-7 lg:grid-cols-4">
          {[
            ["The app asks", "Connect, sign a message, or sign a transaction."],
            ["ReeF tries it", "Built for your own address and run on the network first."],
            ["You see it", "The coins, the fee and who is asking, on a ReeF screen."],
            ["Your passkey signs", "Exactly those bytes, or nothing."],
          ].map(([title, line], i) => (
            <li key={title} className="flex gap-4 lg:block">
              <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-ink text-[26px] font-black text-on-ink lg:mb-[calc(var(--u)*1.4)] lg:h-[calc(var(--u)*5.4)] lg:w-[calc(var(--u)*5.4)] lg:text-[calc(var(--u)*2.6)]">
                {i + 1}
              </span>
              <Point title={title!}>{line}</Point>
            </li>
          ))}
        </ol>
        <Lead>Every app has reviews signed by wallets. &ldquo;Used this app&rdquo; is read from the chain, never claimed.</Lead>
      </Slide>

      {/* 9 */}
      <Slide tone="earn">
        <Head says={["Only possible on Sui."]} />
        <dl>
          {[
            ["An account with no seed phrase", "Passkey signatures (SIP-9)"],
            ["Free dollar transfers", "Gasless stablecoin transfers"],
            ["SUI into dollars, no middleman", "DeepBook v3"],
            ["Posts that never wait on each other", "Owned Move objects"],
            ["A feed with no fee", "Sponsored transactions"],
            ["Pictures not on our server", "Walrus"],
            ["One wallet in every app", "The Wallet Standard"],
          ].map(([need, how]) => (
            <div key={need} className="border-t-2 border-ink py-3 lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-baseline lg:gap-10 lg:py-[calc(var(--u)*0.9)]">
              <dt className="text-[23px] font-black leading-[1.02] tracking-[-0.03em] lg:text-[max(24px,calc(var(--u)*2.8))]">{need}</dt>
              <dd className="text-[17px] font-bold lg:text-[max(17px,calc(var(--u)*1.7))]">{how}</dd>
            </div>
          ))}
        </dl>
      </Slide>

      {/* 10 */}
      <Slide tone="shop">
        <Head says={["Lagos first.", "Phones first."]} />
        <div className="grid gap-x-14 gap-y-8 lg:grid-cols-2 lg:gap-y-[calc(var(--u)*2.8)]">
          <Point title="People paid in dollars">Freelancers and creators who earn stablecoins and need them to behave like money: hold, send, spend in naira.</Point>
          <Point title="People who sell">A page with their prices or a code for an exact amount, and an order that says paid only when Sui does.</Point>
          <Point title="People new to crypto">Anyone who would use Sui if it never asked them to learn what a seed phrase or a gas token is.</Point>
          <Point title="Sui teams">Add one script and your app opens inside a wallet people already have money in.</Point>
        </div>
        <Lead>Money brings people in. People bring their friends. Apps give them a reason to stay. That is the order we built it in.</Lead>
      </Slide>

      {/* 11 */}
      <Slide tone="plain" room="lg:py-[calc(var(--u)*3)]">
        <Head says={["Shipped, and said plainly."]} />
        <div className="grid gap-x-14 gap-y-9 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.3fr)] lg:items-center">
          <ul className="space-y-5 lg:space-y-[calc(var(--u)*1.8)]">
            {[
              ["552", "automated tests: 504 in the shared core, 32 in the server, 16 in Move."],
              ["29", "design decisions written down with their reasons, in the open repo."],
            ].map(([n, line]) => (
              <li key={n}>
                <span className="block text-[118px] font-black leading-[0.86] tracking-[-0.018em] lg:text-[calc(var(--u)*12)]">{n}</span>
                <span className="mt-2 block max-w-[30ch] text-[17px] font-bold leading-[1.25] lg:text-[max(16px,calc(var(--u)*1.45))]">{line}</span>
              </li>
            ))}
          </ul>
          <dl>
            {PROOF.map(([what, state, says, live]) => (
              <div key={what} className="flex items-center justify-between gap-5 border-t-2 border-ink py-3 lg:grid lg:grid-cols-[calc(var(--u)*8.6)_minmax(0,1fr)] lg:gap-[calc(var(--u)*1.2)] lg:py-[calc(var(--u)*0.72)]">
                <div>
                  <dt className="text-[21px] font-black leading-[1.05] tracking-[-0.03em] lg:text-[max(21px,calc(var(--u)*2))]">{what}</dt>
                  <dd className="mt-0.5 max-w-[66ch] text-[15.5px] font-medium leading-[1.3] lg:text-[max(15px,calc(var(--u)*1.12))]">{state}</dd>
                </div>
                <span className="shrink-0 lg:order-first">
                  <Tag on={live}>{says}</Tag>
                </span>
              </div>
            ))}
          </dl>
        </div>
      </Slide>

      {/* 12 */}
      <Slide
        room="lg:pb-[calc(var(--u)*15)] lg:pt-[calc(var(--u)*5)]"
        behind={
          <>
            <div aria-hidden className="absolute inset-0" style={{ background: "linear-gradient(180deg,#07090d 0%,#0a1420 55%,#06202f 100%)" }} />
            <img src="/reef-bed.webp" alt="" aria-hidden loading="lazy" className="absolute inset-x-0 bottom-0 block w-full" />
          </>
        }
      >
        <Head says={["Come into the reef."]} />
        <div className="grid gap-x-12 gap-y-7 lg:grid-cols-3">
          <Point title="Now: make it safe">A backup passkey, so a lost phone is never lost money. The Android app tested on more real devices.</Point>
          <Point title="Next: open it up">An on-chain registry for the app list, and Sui teams adding the ReeF script.</Point>
          <Point title="Then: the feed on mainnet">Tips and creator coins beside real money, and an iOS build.</Point>
        </div>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3 text-[18px] font-bold max-lg:pb-24">
          <a href="/" className="inline-flex h-16 items-center gap-3 rounded-full px-8 text-[#15151a] transition-transform active:scale-95" style={{ background: TONE.home }}>
            Try it: intodreef.xyz
            <Glyph d={GLYPH.go} width={2.6} />
          </a>
          <a href={REPO} target="_blank" rel="noreferrer" className="flex h-11 items-center">
            Read the code
          </a>
          <a href="/docs" className="flex h-11 items-center">
            Read the docs
          </a>
          <span className="flex h-11 items-center font-medium text-ink-soft">Made by Divinity Labs</span>
        </div>
      </Slide>

      <DeckKeys total={12} />
    </main>
  );
}
