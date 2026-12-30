import type { ReactNode } from "react";
import { CopyPill } from "@/components/copy-button";
import { DocsContents, type DocsGroup } from "@/components/docs-contents";
import { DocsPicture, type DocsPictureOf } from "@/components/docs-pictures";
import { GLYPH, Glyph } from "@/components/glyph";
import { Notice, Numbered } from "@/components/job";
import { ReefMark } from "@/components/reef-mark";
import { Sign } from "@/components/shopfront";
import { about } from "@/lib/cards";
import { TONE, type Tone } from "@/lib/tones";

export const metadata = about("docs");

/**
 * The docs, as one page (intodreef.xyz/docs): using ReeF, building a mini app,
 * and how it works. Words and pictures only; it reads no wallet. Each thing you
 * can do is on the colour it has in the wallet itself. The builders' part is a
 * shorter copy of docs/miniapps.md, which stays the full spec: change that
 * first, then this.
 */

const PAGE = "mx-auto w-full max-w-[1480px] px-4 md:px-10";
const BIG = "font-black leading-none tracking-[-0.03em] [text-wrap:balance]";
const REPO = "https://github.com/Miracle656/Reef";

const GROUPS: readonly DocsGroup[] = [
  {
    id: "use",
    name: "Use it",
    topics: [
      ["wallet", "Make a wallet", "safe"],
      ["receive", "Receive", "receive"],
      ["send", "Send", "send"],
      ["swap", "Swap", "swap"],
      ["cashout", "Cash out", "cashout"],
      ["add", "Add money", "add"],
      ["links", "Money links", "link"],
      ["invite", "Invite people", "invite"],
      ["earn", "Earn", "earn"],
      ["shops", "Shops", "shop"],
      ["feed", "The feed", "feed"],
      ["apps", "Apps", "home"],
      ["phone", "The phone app", "profile"],
      ["safety", "Keep it safe", "quantum"],
    ],
  },
  {
    id: "build",
    name: "Build on it",
    topics: [
      ["quickstart", "A mini app in 5 minutes", "shop"],
      ["manifest", "The manifest", "shop"],
      ["sdk", "The SDK", "shop"],
      ["dappkit", "With dapp-kit", "shop"],
      ["rules", "What users see", "shop"],
      ["listed", "Get listed", "shop"],
    ],
  },
  {
    id: "inside",
    name: "Look inside",
    topics: [
      ["sui", "How ReeF uses Sui", "receive"],
      ["contracts", "Contracts", "receive"],
      ["faq", "Questions", "receive"],
    ],
  },
];

// ---- what a topic is made of ---------------------------------------------------------

/** One thing you can do: its name and a picture of it on its own colour, and the words beside it. */
function Topic({ id, tone, name, say, children }: { id: DocsPictureOf; tone: Tone; name: string; say: string; children: ReactNode }) {
  return (
    <section id={id} tabIndex={-1} aria-label={name} className="grid scroll-mt-2 gap-x-14 gap-y-6 outline-none md:scroll-mt-6 lg:grid-cols-[minmax(0,1.04fr)_minmax(0,1fr)]">
      <div className="on-tint relative flex min-h-[330px] flex-col overflow-clip rounded-[34px] p-5 md:min-h-[560px] md:rounded-[48px] md:p-9 lg:sticky lg:top-6 lg:self-start" style={{ background: TONE[tone] }}>
        <h3 className="relative z-10">
          <Sign text={name} tall={37} max={176} />
        </h3>
        <DocsPicture of={id} />
      </div>
      <div className="px-1 lg:py-7">
        <p className="text-[23px] font-bold leading-[1.18] tracking-[-0.022em] [text-wrap:pretty] md:text-[33px]">{say}</p>
        <div className="mt-6 space-y-5 md:mt-9 md:space-y-7">{children}</div>
      </div>
    </section>
  );
}

const Say = ({ children, className = "" }: { children: ReactNode; className?: string }) => <p className={`max-w-[62ch] text-[16.5px] leading-[1.5] text-ink-soft md:text-[18px] ${className}`}>{children}</p>;
/** A thing worth knowing: what it is in large words, then the rest of it. */
const Point = ({ title, children }: { title: string; children: ReactNode }) => (
  <div>
    <h4 className="text-[20px] font-black leading-tight tracking-[-0.025em] md:text-[25px]">{title}</h4>
    <Say className="mt-1">{children}</Say>
  </div>
);
const B = ({ children }: { children: ReactNode }) => <b className="font-bold text-ink">{children}</b>;
const C = ({ children }: { children: ReactNode }) => <code className="rounded-[7px] bg-surface-muted px-1.5 py-0.5 font-mono text-[0.86em] text-ink [overflow-wrap:anywhere]">{children}</code>;
const L = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} {...(href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})} className="font-bold text-ink underline decoration-2 underline-offset-[3px]">
    {children}
  </a>
);

/** What a part of the page is for, as large as a screen allows. */
const Part = ({ id, children, say }: { id: string; children: ReactNode; say: string }) => (
  <div className="md:grid md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] md:items-end md:gap-10">
    <h2 id={id} className={`${BIG} scroll-mt-10 text-[clamp(68px,20vw,104px)] md:text-[clamp(104px,12.4vw,196px)]`}>
      {children}
    </h2>
    <p className="mt-3 max-w-[460px] text-[18px] font-bold leading-snug md:mb-4 md:mt-0 md:text-[23px]">{say}</p>
  </div>
);

/** A topic with more to read than to look at: its name stands on the left while the rest goes by. */
const Chapter = ({ id, name, children }: { id: string; name: string; children: ReactNode }) => (
  <section id={id} tabIndex={-1} aria-label={name} className="grid gap-x-14 gap-y-5 border-t-2 border-ink py-9 outline-none md:py-16 lg:grid-cols-[minmax(0,0.62fr)_minmax(0,1fr)]">
    <h3 className={`${BIG} text-[40px] md:text-[64px] lg:sticky lg:top-10 lg:self-start`}>{name}</h3>
    <div className="min-w-0 space-y-5 md:space-y-6">{children}</div>
  </section>
);

function Code({ name, children }: { /** the file it goes in, or what it is */ name: string; children: string }) {
  return (
    <figure className="overflow-hidden rounded-[26px] bg-[color:var(--field)]">
      <figcaption className="flex items-center justify-between gap-3 pl-5 pr-3 pt-3 text-[15px] font-bold [overflow-wrap:anywhere] md:pl-7">
        {name}
        <CopyPill value={children} label={`Copy: ${name}`} />
      </figcaption>
      <pre tabIndex={0} className="overflow-x-auto px-5 pb-6 pt-4 font-mono text-[13px] leading-[1.65] md:px-7 md:text-[15px]">
        <code>{children}</code>
      </pre>
    </figure>
  );
}

/** A list where each line has a name, what it is, and maybe one thing more. */
function Lines({ rows, code = false }: { rows: readonly { name: string; is: ReactNode; more?: string; must?: boolean }[]; code?: boolean }) {
  return (
    <dl>
      {rows.map((r) => (
        <div key={r.name} className="gap-x-8 border-b border-[color:var(--glass-border)] py-4 first:pt-0 last:border-0 md:grid md:grid-cols-[minmax(0,0.86fr)_minmax(0,1fr)]">
          <dt className={`flex flex-wrap items-center gap-x-3 gap-y-1 self-start [overflow-wrap:anywhere] ${code ? "font-mono text-[15px] font-bold md:text-[16px]" : "text-[19px] font-black leading-tight tracking-[-0.025em] md:text-[23px]"}`}>
            {r.name}
            {r.must ? <span className="rounded-full bg-ink px-2.5 py-1 font-sans text-[13px] font-bold leading-none text-on-ink">Required</span> : null}
          </dt>
          <dd className="mt-1 text-[16px] leading-[1.45] text-ink-soft md:mt-0 md:text-[17px]">
            {r.is}
            {r.more ? <span className="block">{r.more}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A question that opens. */
const Ask = ({ q, children }: { q: string; children: ReactNode }) => (
  <details className="group border-b border-[color:var(--glass-border)] last:border-0">
    <summary className="flex cursor-pointer list-none items-center justify-between gap-5 py-5 text-[23px] font-black leading-[1.05] tracking-[-0.03em] md:py-7 md:text-[36px] [&::-webkit-details-marker]:hidden">
      {q}
      <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink text-on-ink transition-transform duration-300 group-open:rotate-45 md:h-14 md:w-14">
        <Glyph d="M12 5v14M5 12h14" className="h-5 w-5 md:h-6 md:w-6" width={2.8} />
      </span>
    </summary>
    <p className="max-w-[62ch] pb-6 text-[17px] leading-[1.5] md:pb-9 md:text-[20px]">{children}</p>
  </details>
);

// ---- the code to copy ----------------------------------------------------------------

const MANIFEST = `{
  "version": "1",
  "name": "My App",
  "description": "One sentence about what it does.",
  "homeUrl": "/",
  "iconUrl": "/icon.png",
  "category": "defi",
  "networks": ["mainnet"],
  "developer": { "name": "Your name or team" }
}`;

const SDK = `<script src="https://intodreef.xyz/miniapp/sdk.js"></script>
<script type="module">
  const ctx  = await reef.ready();      // call once your page has loaded
  const user = await reef.connect();    // { address, publicKey }

  const { signature } = await reef.signPersonalMessage("Sign in to My App");
  const { digest }    = await reef.signAndExecuteTransaction({ transaction: tx });
</script>`;

const DAPPKIT = `const wallets = useWallets();
const { mutate: connect } = useConnectWallet();

useEffect(() => {
  const reefWallet = wallets.find((w) => w.name === "ReeF");
  if (reefWallet) connect({ wallet: reefWallet });
}, [wallets]);`;

const HEADER = `Content-Security-Policy: frame-ancestors 'self' https://intodreef.xyz`;

// ---- the page ------------------------------------------------------------------------

const WAYS: { href: string; tone: Tone; name: string; line: string }[] = [
  { href: "#use", tone: "receive", name: "Use it", line: "Make a wallet, send dollars, cash out, open a shop." },
  { href: "#build", tone: "shop", name: "Build on it", line: "Put your Sui app inside ReeF with one file and one script." },
  { href: "#inside", tone: "link", name: "Look inside", line: "What runs on Sui, and what does not." },
];

export default function DocsPage() {
  return (
    <main className="relative overflow-x-clip bg-[#f6f5f1] text-ink dark:bg-black">
      {/* ------------------------------------------------------------------ the top */}
      <header id="start" className="on-tint relative rounded-b-[38px] pb-[92px] md:rounded-b-[56px] md:pb-[150px]" style={{ background: TONE.home }}>
        <div className={PAGE}>
          <div className="flex h-[72px] items-center justify-between md:h-[92px]">
            <a href="/" aria-label="ReeF home" className="flex items-center gap-2.5">
              <ReefMark size={34} tone="current" />
              <span className="text-[25px] font-black tracking-[-0.045em]">ReeF</span>
            </a>
            <nav aria-label="Main" className="flex items-center gap-2 text-[15px] font-bold">
              <a href="/pitch" className="flex h-11 items-center rounded-full px-4 max-md:hidden">
                Pitch
              </a>
              <a href="/" className="flex h-11 items-center rounded-full bg-ink px-5 text-on-ink transition-transform active:scale-95">
                Open the app
              </a>
            </nav>
          </div>
          <h1 className="pb-[0.13em] pt-8 text-[clamp(64px,19.4vw,310px)] font-black leading-[0.86] tracking-[-0.03em] md:pt-10">
            ReeF,
            <br />
            explained.
          </h1>
          <p className="mt-6 max-w-[640px] text-[19px] font-bold leading-snug md:mt-10 md:text-[27px]">A dollar wallet you open with a passkey, a feed where your posts are yours, and a way into Sui&apos;s apps.</p>
        </div>
      </header>
      <div className={`${PAGE} relative -mt-[62px] grid gap-2.5 md:-mt-[104px] md:grid-cols-3 md:gap-4`}>
        {WAYS.map((w) => (
          <a key={w.href} href={w.href} className="on-tint group flex min-h-[142px] flex-col justify-between gap-5 rounded-[30px] p-5 transition-transform active:scale-[0.985] md:min-h-[250px] md:rounded-[42px] md:p-7" style={{ background: TONE[w.tone] }}>
            <span className="flex items-start justify-between gap-3">
              <span className="text-[38px] font-black leading-[0.92] tracking-[-0.035em] md:text-[clamp(38px,4.5vw,66px)]">{w.name}</span>
              <Glyph d={GLYPH.down} className="h-8 w-8 shrink-0 transition-transform duration-300 group-hover:translate-y-1.5 md:h-10 md:w-10" width={2.6} />
            </span>
            <span className="max-w-[320px] text-[16px] font-bold leading-snug md:text-[19px]">{w.line}</span>
          </a>
        ))}
      </div>

      {/* -------------------------------------------------------------------- using */}
      <div className={`${PAGE} pb-20 pt-24 md:pb-36 md:pt-44`}>
        <Part id="use" say="Everything a person can do here, in the order most people need it.">
          Use it.
        </Part>
        <div className="mt-9 space-y-16 md:mt-16 md:space-y-28">
          <Topic id="wallet" tone="safe" name="Make a wallet" say="Your account is a passkey: the fingerprint, face or screen lock on your own device. No seed phrase, no password, and no account on our server.">
            <Numbered
              tone="safe"
              items={[
                [
                  "Tap Create my wallet",
                  <span key="open">
                    Open <L href="/">intodreef.xyz</L> and tap it. Your device asks you to save a passkey.
                  </span>,
                ],
                ["Tap Check my passkey", "ReeF checks with the Sui network that your new passkey can really sign, before it shows you an address."],
              ]}
            />
            <Point title="On another phone or computer">
              Choose <B>I already have a wallet</B>. It takes two prompts, because a passkey never hands its key out twice and ReeF works it back from two signatures.
            </Point>
            <Notice tone="safe">A passkey saved in Google Password Manager or iCloud Keychain follows you to a new phone. One saved on a single device does not.</Notice>
          </Topic>

          <Topic id="receive" tone="receive" name="Receive" say="Show your code, or copy your address. The wallet holds USDC, USDSUI and SUI on Sui mainnet.">
            <Point title="Ask for an exact amount">
              Tap <B>Request an amount</B> and type it. The code carries the amount, so nobody has to type it again, and your screen says Paid once the money is in your wallet.
            </Point>
            <Point title="Only on Sui">Whoever is paying has to send on the Sui network. A dollar sent to this address on another network does not arrive here.</Point>
          </Topic>

          <div id="money" className="scroll-mt-2 md:scroll-mt-6">
            <Topic id="send" tone="send" name="Send" say="Sending USDC or USDSUI costs no network fee, so you need no SUI to move dollars.">
              <Point title="To a name, an address or a code">
                Type a <C>.sui</C> name or an address, or scan a QR code. The smallest send is 0.01.
              </Point>
              <Point title="You sign what you were shown">Before anything is signed, ReeF builds the transfer, tries it out on the network and shows you the result. Your passkey then signs exactly that.</Point>
              <Point title="Sending SUI">SUI pays the usual small network fee, in SUI.</Point>
            </Topic>
          </div>

          <Topic id="swap" tone="swap" name="Swap" say="SUI into USDC or USDSUI and back, on DeepBook, Sui's public order book. ReeF adds no fee.">
            <Point title="The least you get is signed">The smallest amount you can receive is written into the transaction. If the market can&apos;t pay it, the swap doesn&apos;t go through.</Point>
            <Point title="If somebody invited you">When you swap, you pay 0.5% of the dollars to them, for your first six months. You are told before you make the wallet, where you can leave the invite out, and again before you confirm a swap. ReeF keeps none of it. If nobody invited you, you don&apos;t pay it. The phone app doesn&apos;t add it yet.</Point>
            <Point title="Sizes and fees">Swaps go in steps of 0.1 SUI: from 1 SUI up with USDC, from 0.1 with USDSUI. DeepBook takes its pool fee, and the network fee is paid in SUI, so a little SUI has to stay in the wallet.</Point>
          </Topic>

          <Topic id="cashout" tone="cashout" name="Cash out" say="USDC or USDSUI becomes naira in a Nigerian bank account, through our partner Linq.">
            <Numbered
              tone="cashout"
              items={[
                ["Say how much, and where to", "Pick your bank and type the account number. ReeF shows the name on the account so you can check it."],
                ["See what arrives", "The rate and the naira are on the screen before you say yes."],
                ["Confirm", "Your wallet sends the dollars itself to a one-time address, and the bank payout follows. You can watch it until it lands, and keep the receipt."],
              ]}
            />
            <Point title="Nobody holds it for you">There is no balance with ReeF to withdraw from. Each cash-out is $1 to $500.</Point>
          </Topic>

          <Topic id="add" tone="add" name="Add money" say="Pay naira by bank transfer, and USDC lands in your wallet by itself.">
            <Numbered
              tone="add"
              items={[
                ["Say who you are, once", "The first time, Linq has to know who is paying: your name, email, phone number and NIN. ReeF passes them on and keeps none of them."],
                ["Transfer the naira", "You get a bank account to transfer to, good for that one payment."],
                ["That's it", "Linq sends the dollars straight to your wallet. ReeF holds neither the naira nor the dollars."],
              ]}
            />
            <Point title="Limits">$1 to $500 at a time.</Point>
          </Topic>

          <Topic id="links" tone="link" name="Money links" say="Put dollars or SUI in a link, pick a card for it, and send it in any chat.">
            <Point title="They don't need a wallet">Whoever opens the link can make one on the spot, with their fingerprint or face, and the money is theirs.</Point>
            <Point title="The first to open it gets it">The key to the money is in the link itself. Send it to one person, in a private chat, and never post it.</Point>
            <Point title="Next to each other?">
              On an iPhone, tap <B>Send it</B> and pick <B>AirDrop</B>: the link opens on their iPhone, and they take the money there. Between any two phones, show it as a code to scan.
            </Point>
            <Point title="Nobody opened it?">
              Take it back. It is yours until someone does, and it is in <B>Your links</B> on every device you use.
            </Point>
            <Point title="Limits and fees">Up to $500 and 100 SUI in one link. A link with only dollars in it costs nothing to make and nothing to open.</Point>
          </Topic>

          <Topic id="invite" tone="invite" name="Invite people" say="Every wallet has its own short link. Send it to somebody who isn’t on ReeF yet, and see how many joined.">
            <Point title="Where it is">
              Open <B>Invite people</B> in your wallet. The link looks like <C>intodreef.xyz/i/…</C> and never changes, so it can go in a chat, a post or a bio.
            </Point>
            <Point title="What counts">A new wallet, made in the browser your link was opened in, within 30 days, or within a week on an iPhone or in Safari. Each one counts once, for the last invite it opened, unless they choose to leave the invite out. Wallets made in the phone app don&apos;t count yet.</Point>
            <Point title="What you earn">0.5% of what somebody who joined through your link swaps, for their first six months. When they swap $100, 50 cents are yours. They pay it, and are told so before they make the wallet and again before they swap. ReeF keeps none of it. Swaps in the phone app don&apos;t count yet.</Point>
            <Point title="Collecting it">It adds up on your invite page, in dollars, and stays in a wallet ReeF keeps for inviters until you collect it with one tap. Each kind of dollar can be collected from 1 cent up.</Point>
            <Point title="What it gives away">Your page shows how many joined and what you earned, not who they are. Your link doesn&apos;t show which wallet is yours. But swaps and payments on Sui are public: from what you earned, you may be able to work out which wallet swapped, and from what you collect, somebody who joined may be able to work out which wallet is yours.</Point>
            <Point title="What ReeF keeps">For each wallet that joins: a fingerprint of its address, the code in the link, and when. For each of their swaps: which one it was, your part of it, and the code it counts for. For each payment to you: which one it was, and how much. No names.</Point>
          </Topic>

          <Topic id="earn" tone="earn" name="Earn" say="Lend your dollars on NAVI, a lending protocol on Sui, for a rate that moves.">
            <Point title="Take them back when you like">You can ask at any time, and they come as soon as the pool has them free. When many people ask together, that can take a while.</Point>
            <Point title="What it costs">ReeF adds no fee. Each step needs a little SUI for the network fee.</Point>
            <Notice tone="cashout">It isn&apos;t a bank. Lending protocols have lost money before, and nothing here is insured.</Notice>
          </Topic>

          <Topic id="shops" tone="shop" name="Shops" say="Give customers a page with your prices, or a code for an exact amount. They pay from their wallet and it lands in yours.">
            <Point title="Your page">
              It lives at <C>intodreef.xyz/shop/your-name</C>. You write the list and your passkey signs it, so nobody else can change a price.
            </Point>
            <Point title="Paid means paid">An order is marked paid only once Sui shows the exact amount at your address.</Point>
            <Point title="Refunds and naira">Refund from the list of sales, back to whoever paid. Cash out what you took like any other dollars.</Point>
          </Topic>

          <Topic id="feed" tone="feed" name="The feed" say="It uses the same passkey, so there is nothing new to sign up for: pick a handle and you are in.">
            <Point title="Posting is free">ReeF pays the network fee. Posting, following and editing your profile each take one passkey prompt.</Point>
            <Point title="Likes are quiet">The first like asks your passkey once. After that, likes, reposts and bookmarks need no prompt for about four weeks.</Point>
            <Point title="Your posts are yours">A profile, a post and a follow list are objects on Sui that belong to your address.</Point>
            <Notice tone="cashout">The feed is a preview. It runs on Sui&apos;s test network, so posts and profiles may be reset. It never touches your money: the wallet is separate.</Notice>
          </Topic>

          <Topic id="apps" tone="home" name="Apps" say="The apps on Sui, biggest first. Each has a page with reviews.">
            <Point title="Mini apps open inside ReeF">Your wallet is ready in them. Nothing is shared with an app until you tap Connect, and nothing is signed until you approve it on a ReeF screen that shows what it will do.</Point>
            <Point title="The rest open on their own site">Being listed is not an endorsement: ReeF did not make these apps and has not checked them.</Point>
            <Point title="Reviews are signed by a wallet">
              One per wallet per app. The <B>Used this app</B> badge appears only when the chain shows that wallet really used it.
            </Point>
          </Topic>

          <Topic id="phone" tone="profile" name="The phone app" say="An Android app with the wallet, the feed and Apps, opened by the same passkey.">
            <Point title="Where to get it">
              It isn&apos;t in a store yet. Download it from <L href="/settings/about">Profile, then About ReeF</L>, and the app tells you when a newer build is out.
            </Point>
            <Point title="Apps there is a browser">It opens any Sui site and puts ReeF in that site&apos;s wallet list, so apps work there even if their builders have never heard of ReeF.</Point>
            <Point title="Not in it yet">Add money, money links and invites are on the web for now. A money link or an invite opens in your phone&apos;s browser.</Point>
          </Topic>

          <Topic id="safety" tone="quantum" name="Keep it safe" say="Only your passkey opens your wallet. That keeps everyone else out, and it means nobody can let you back in.">
            <Notice tone="cashout">There is no recovery yet. If your passkey is deleted and was not synced, the money in that wallet cannot be reached, by you or by us. A backup passkey is planned.</Notice>
            <Point title="Save it where it is backed up">In Google Password Manager or iCloud Keychain, not on one device only.</Point>
            <Point title="Read before you approve">The screen shows the coins leaving your wallet, and which app is asking.</Point>
            <Point title="Nobody needs your seed phrase">Your wallet does not have one. Anyone who asks for it is not ReeF.</Point>
            <Point title="Signing out">It only makes this browser forget the wallet. Your passkey and your money stay where they are.</Point>
            <Point title="Quantum-safe signing">
              A second key, made by your passkey, that signs together with it. It is a preview and you don&apos;t need it to use the wallet: it is in <L href="/settings/quantum">Profile</L>.
            </Point>
          </Topic>
        </div>
      </div>

      {/* ----------------------------------------------------------------- building */}
      <div className="on-black rounded-[38px] bg-[#15151a] py-16 dark:bg-[#121215] md:rounded-[56px] md:py-32">
        <div className={PAGE}>
          <Part id="build" say="A mini app is your own web page, opened inside ReeF. The person already has a wallet, so there is nothing to install.">
            Build on it.
          </Part>
          <div className="mt-12 md:mt-24">
            <Chapter id="quickstart" name="A mini app in 5 minutes">
              <Numbered
                tone="shop"
                items={[
                  [
                    "Say what your app is",
                    <span key="serve">
                      Serve a manifest at <C>/.well-known/reef-miniapp.json</C>.
                    </span>,
                  ],
                  ["Add the script", "One tag on your page. ReeF is then in its wallet list."],
                  ["Let ReeF open it", "Allow your page to be framed by intodreef.xyz."],
                  [
                    "Try it",
                    <span key="try">
                      Open <L href="/apps">Apps</L>, type your site&apos;s address, and it runs.
                    </span>,
                  ],
                ]}
              />
              <Say>It is an open protocol, not a list we control. If your site serves a manifest, anyone can open it in ReeF by typing its address.</Say>
              <Say>
                The sample app is one HTML file you can copy: <L href="https://reef-web-one.vercel.app/miniapp/hello.html">Hello ReeF</L> (view its source).
              </Say>
            </Chapter>

            <Chapter id="manifest" name="The manifest">
              <Code name="/.well-known/reef-miniapp.json">{MANIFEST}</Code>
              <Lines
                code
                rows={[
                  { name: "version", must: true, is: <C>&quot;1&quot;</C> },
                  { name: "name", must: true, is: "Up to 40 characters." },
                  { name: "homeUrl", must: true, is: "The page ReeF opens. Must be on the same site as the manifest." },
                  { name: "description", is: "Up to 200 characters." },
                  { name: "iconUrl", is: "A square image on the same site." },
                  { name: "category", is: "Free text: defi, games, social, tools." },
                  { name: "networks", is: "mainnet, testnet or both. Left out, it is mainnet. ReeF refuses a transaction for a network you did not list." },
                  { name: "developer.name", is: "Shown under the app's name." },
                ]}
              />
              <Point title="One app per site">Your site&apos;s address is the app&apos;s identity, and people see it on every approval.</Point>
              <Point title="Https only">No redirects on the manifest, and it must be under 64 KB.</Point>
              <Point title="Your page must allow being framed">
                Do not send <C>X-Frame-Options: DENY</C>, and if you set <C>frame-ancestors</C>, include ReeF:
              </Point>
              <Code name="A header on your page">{HEADER}</Code>
            </Chapter>

            <Chapter id="sdk" name="The SDK">
              <Code name="On your page">{SDK}</Code>
              <Say>
                Or as a module: <C>import &#123; reef &#125; from &quot;https://intodreef.xyz/miniapp/sdk.mjs&quot;</C>. Types are in <C>sdk.d.ts</C> beside it.
              </Say>
              <Lines
                code
                rows={[
                  { name: "reef.ready()", is: "Tells ReeF your page is up.", more: "Gives back the context." },
                  { name: "reef.getContext()", is: "Where your page is running.", more: "Gives back host, network, networks, theme and user (null until connected)." },
                  { name: "reef.connect()", is: "The person is asked once to share their address.", more: "Gives back address and publicKey." },
                  { name: "reef.signPersonalMessage(msg)", is: "The person sees the message and signs.", more: "Gives back bytes and signature." },
                  { name: "reef.signTransaction({…})", is: "The person reviews and signs. Nothing is sent.", more: "Gives back bytes and signature." },
                  { name: "reef.signAndExecuteTransaction({…})", is: "The person reviews and signs, and ReeF sends it.", more: "Gives back digest, bytes, signature and effects." },
                  { name: "reef.openUrl(url)", is: "Asks to open a link in a new tab." },
                  { name: "reef.close()", is: "Closes your app." },
                  { name: "reef.on(event, fn)", is: "accountChanged or themeChanged.", more: "Gives back a function that stops it." },
                ]}
              />
              <Say>
                <C>transaction</C> is a <C>Transaction</C> from <C>@mysten/sui</C>, or its JSON. Leave the sender and gas unset: ReeF fills them in for the person.
              </Say>
              <Say>
                Outside ReeF, <C>reef.isInReef</C> is <C>false</C> and no wallet is registered, so the same page still works as a normal website.
              </Say>
              <h4 className="pt-4 text-[25px] font-black tracking-[-0.03em] md:text-[34px]">When it says no</h4>
              <Say>
                Every rejection is an <C>Error</C> with a <C>code</C>:
              </Say>
              <Lines
                code
                rows={[
                  { name: "not_in_reef", is: "The page is not running inside ReeF." },
                  { name: "rejected", is: "The person said no." },
                  { name: "no_account", is: "Nobody is signed in to ReeF." },
                  { name: "not_connected", is: "Call connect() first." },
                  { name: "simulation_failed", is: "The network refused the transaction when ReeF tried it out. The message says why." },
                  { name: "execution_failed", is: "It was signed but did not go through." },
                  { name: "unknown_outcome", is: "It was sent and the network's answer got lost, so it may have worked. Look up the error's digest before you ask again." },
                  { name: "busy", is: "One request at a time." },
                  { name: "invalid_request", is: "The request could not be read." },
                ]}
              />
            </Chapter>

            <Chapter id="dappkit" name="With dapp-kit">
              <Say>
                Load the SDK script before your app starts. Inside ReeF, a wallet named <B>ReeF</B> appears in <C>useWallets()</C> and in the connect button. You write no ReeF-specific code.
              </Say>
              <Say>To skip the wallet picker when you are inside ReeF:</Say>
              <Code name="In your app">{DAPPKIT}</Code>
            </Chapter>

            <Chapter id="rules" name="What users see, and what you can't do">
              <Point title="Every signature is a device prompt">The account is a passkey, so ask for as few as you can.</Point>
              <Point title="Transactions are tried first">ReeF builds the transaction for the person&apos;s own address, runs it on the network, and shows the coins that would leave or arrive and the fee. One that fails the trial is never offered for signing.</Point>
              <Point title="Only for their own address">A transaction naming another sender is refused.</Point>
              <Point title="A request can wait">People can tuck your app away while it runs. A question you ask then waits until they come back to it, so don&apos;t time it out.</Point>
              <Point title="Gas">
                The person pays their own, in SUI, unless you pay it. Sending USDC or USDSUI with <C>0x2::balance::send_funds</C> alone costs no gas.
              </Point>
              <Point title="Sponsored transactions">
                Pass the sponsor&apos;s finished transaction to <C>signTransaction</C>. ReeF signs those exact bytes and returns the signature, and you send it with the sponsor&apos;s.
              </Point>
              <Point title="Your page is on its own">It runs in a sandboxed frame on your own site, and cannot read anything of ReeF&apos;s.</Point>
            </Chapter>

            <Chapter id="listed" name="Get listed">
              <Say>
                Opening by address needs nobody&apos;s permission. To appear in the Apps list, open a pull request adding your site to <L href={`${REPO}/blob/main/apps/web/lib/miniapps.json`}>miniapps.json</L>. An on-chain registry is planned to replace that file.
              </Say>
              <Say>
                The full spec, including the wire format if you would rather not use the SDK, is in <L href={`${REPO}/blob/main/docs/miniapps.md`}>docs/miniapps.md</L>.
              </Say>
            </Chapter>
          </div>
        </div>
      </div>

      {/* -------------------------------------------------------------------- inside */}
      <div className="px-2 pt-3 md:px-4 md:pt-5">
        <div className="on-tint rounded-[38px] py-16 md:rounded-[56px] md:py-32" style={{ background: TONE.receive }}>
          <div className={PAGE}>
            <Part id="inside" say="What ReeF needs from Sui, and where to check it for yourself.">
              Look inside.
            </Part>
            <div className="mt-12 md:mt-24">
              <Chapter id="sui" name="How ReeF uses Sui">
                <Lines
                  rows={[
                    { name: "An account with no seed phrase", is: "Passkey signatures (SIP-9, secp256r1)" },
                    {
                      name: "Free dollar transfers",
                      is: (
                        <>
                          Gasless stablecoin transfers (<C>0x2::balance::send_funds</C>)
                        </>
                      ),
                    },
                    { name: "Money in a link", is: "An address that two keys can open, either one alone: the one in the link, and the sender's passkey" },
                    { name: "SUI into dollars", is: "DeepBook v3's SUI/USDC pool" },
                    { name: "A rate on dollars", is: "NAVI's lending pools" },
                    { name: "A second, quantum-safe key", is: "ML-DSA-65 beside the passkey, through address aliases (preview)" },
                    { name: "Posts that belong to their author", is: "Owned Move objects" },
                    { name: "A feed with no fee", is: "Sponsored transactions" },
                    { name: "Pictures", is: "Walrus blobs" },
                    { name: "Connecting to other apps", is: "The Wallet Standard" },
                    { name: "History, and the Used this app badge", is: "Sui's GraphQL service" },
                  ]}
                />
                <Point title="Owned objects first">Profiles, posts and follow lists are owned by the person acting, so their transactions skip consensus and run in parallel. The only shared object is the registry of handles.</Point>
                <Point title="Reactions stay off the chain">A like is a signed message the server verifies and counts, not an object. That avoids the state bloat that pushes social apps onto their own chains.</Point>
                <Point title="One address on both networks">A passkey gives the same Sui address on mainnet and testnet, so the wallet and the feed are one account.</Point>
                <Point title="Sign what was shown">Sends, swaps and mini app requests follow one path: build, try it out, show the result, sign those exact bytes.</Point>
              </Chapter>

              <Chapter id="contracts" name="Contracts">
                <Say>The feed&apos;s Move package is on Sui testnet. The wallet needs no contract of ours: it calls Sui&apos;s own transfer function, DeepBook and NAVI.</Say>
                <Lines
                  rows={[
                    { name: "Feed package", is: <L href="https://suiscan.xyz/testnet/object/0x9612f59baaf98921f71721f44123af3b7b3ddda2aa834838b9725193102cff3b">0x9612f59b…2cff3b</L>, more: "Registry, profile, post and follow." },
                    { name: "Registry", is: <L href="https://suiscan.xyz/testnet/object/0xf83289bbbd03c4feca72254b8309c00aa320edbba13fa32552202967f098288c">0xf83289bb…98288c</L>, more: "The only shared object." },
                    { name: "Source code", is: <L href={REPO}>github.com/Miracle656/Reef</L> },
                  ]}
                />
              </Chapter>

              <Chapter id="faq" name="Questions">
                <div className="-mt-5 md:-mt-7">
                  <Ask q="Does ReeF hold my money?">No. The key is a passkey on your device, and every transfer is signed there. We have no way to move or freeze it.</Ask>
                  <Ask q="What does it cost?">ReeF takes no fee, on swaps or on anything else. If you made your wallet through an invite, you pay 0.5% of what you swap to whoever invited you, for your first six months, and you see it before you confirm. Dollar sends cost no network fee at all. A swap pays DeepBook&apos;s pool fee and a small network fee in SUI. For naira, the rate and what arrives are shown before you say yes.</Ask>
                  <Ask q="Why is the feed on a test network?">So it can be changed and reset while it is a preview, without anyone&apos;s money depending on it. That is also why nothing on the feed shows a balance or moves a coin.</Ask>
                  <Ask q="Can I use my existing Sui wallet?">Not as your ReeF account: the account is the passkey. You can send to and from any Sui wallet as usual.</Ask>
                  <Ask q="Is there an iPhone app?">Not yet. The web app works in Safari with a passkey.</Ask>
                </div>
              </Chapter>
            </div>
          </div>
        </div>
      </div>

      {/* --------------------------------------------------------------------- the end */}
      <footer className={`${PAGE} pb-32 pt-16 md:pb-40 md:pt-32`}>
        <p className={`${BIG} text-[clamp(56px,16vw,96px)] md:text-[clamp(96px,11vw,172px)]`}>Now open it.</p>
        <div className="mt-7 flex flex-wrap items-center gap-x-8 gap-y-3 text-[17px] font-bold md:mt-12 md:text-[19px]">
          <a href="/" className="inline-flex h-16 items-center gap-3 rounded-full bg-ink px-8 text-[18px] text-on-ink transition-transform active:scale-95">
            Open ReeF
            <Glyph d={GLYPH.go} width={2.6} />
          </a>
          <a href="/pitch" className="flex h-11 items-center">
            Pitch
          </a>
          <a href={REPO} target="_blank" rel="noreferrer" className="flex h-11 items-center">
            Code
          </a>
          <a href="https://t.me/+hAmVJ0G74TA1MWVk" target="_blank" rel="noopener noreferrer" className="flex h-11 items-center">
            Telegram
          </a>
        </div>
        <Say className="mt-8">
          ReeF is made by Divinity Labs. Something wrong or missing here? <L href={`${REPO}/issues`}>Open an issue on GitHub</L>. Pictures on this page show example amounts.
        </Say>
      </footer>

      <DocsContents groups={GROUPS} />
    </main>
  );
}
