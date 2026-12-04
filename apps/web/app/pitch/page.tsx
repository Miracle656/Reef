import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ReefMark } from "@/components/reef-mark";
import { DeckKeys } from "./keys";

export const metadata: Metadata = {
  title: "ReeF: the pitch",
  description: "ReeF is the Sui super app: a passkey dollar wallet, a feed of posts you own, and every Sui app, behind one passkey.",
};

/**
 * The pitch deck, as a page (intodreef.xyz/pitch). Words only: it reads no
 * wallet and calls nothing. Every claim here is one the README also makes;
 * keep the two in step, and keep "what isn't proven" on the proof slide.
 */

const CSS = `
.pd{--ink:#fff;--soft:rgba(255,255,255,.72);--faint:rgba(255,255,255,.46);--blue:#14aeff;--sky:#7fd4ff;--deep:#06131f;--line:rgba(255,255,255,.14);--card:rgba(255,255,255,.06);
  background:var(--deep);color:var(--ink);font-family:var(--font-expose),system-ui,sans-serif;min-height:100dvh}
.pd *{box-sizing:border-box}
.pd-slide{position:relative;min-height:100dvh;display:flex;flex-direction:column;justify-content:center;padding:clamp(72px,9vh,110px) clamp(22px,7vw,120px) clamp(64px,8vh,96px);overflow:hidden;border-bottom:1px solid var(--line);scroll-snap-align:start}
.pd-slide>*{position:relative;z-index:1;max-width:1180px;width:100%;margin-inline:auto}
.pd-glow{position:absolute!important;inset:0;z-index:0!important;max-width:none!important;pointer-events:none;background:radial-gradient(70vw 60vh at var(--gx,70%) -10%,rgba(20,112,200,.55),rgba(11,63,122,.25) 40%,transparent 72%)}
.pd-bed{position:absolute!important;left:0;right:0;bottom:-6vh;height:44vh;z-index:0!important;max-width:none!important;background:url(/reef-bed.webp) center bottom/cover no-repeat;-webkit-mask-image:linear-gradient(180deg,transparent,#000 55%);mask-image:linear-gradient(180deg,transparent,#000 55%);opacity:.9}
.pd-k{font-family:var(--font-space-mono),monospace;font-size:clamp(11px,1vw,13px);letter-spacing:.22em;text-transform:uppercase;color:var(--sky)}
.pd h1{font-weight:900;font-size:clamp(44px,8.4vw,128px);line-height:.94;letter-spacing:-.03em;margin:18px 0 0}
.pd h2{font-weight:900;font-size:clamp(32px,5.2vw,76px);line-height:.98;letter-spacing:-.025em;margin:16px 0 0;max-width:18ch}
.pd em{font-style:normal;color:var(--blue)}
.pd-lead{font-size:clamp(17px,1.75vw,25px);line-height:1.42;color:var(--soft);max-width:44ch;margin:26px 0 0;font-weight:500}
.pd-grid{display:grid;gap:clamp(12px,1.4vw,20px);margin-top:clamp(28px,5vh,56px);grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr))}
.pd-card{border:1px solid var(--line);background:var(--card);border-radius:24px;padding:clamp(18px,2vw,28px);backdrop-filter:blur(8px)}
.pd-card b{display:block;font-weight:900;font-size:clamp(19px,1.7vw,25px);letter-spacing:-.01em}
.pd-card p{margin:9px 0 0;font-size:clamp(14.5px,1.12vw,17px);line-height:1.5;color:var(--soft);font-weight:500}
.pd-n{font-family:var(--font-space-mono),monospace;font-size:12px;color:var(--sky);letter-spacing:.14em;margin-bottom:12px;display:block}
.pd-tag{display:inline-block;font-family:var(--font-space-mono),monospace;font-size:11px;letter-spacing:.12em;text-transform:uppercase;padding:5px 10px;border-radius:999px;border:1px solid var(--line);color:var(--sky);margin-top:14px}
.pd-tag.on{background:var(--blue);border-color:var(--blue);color:#04121f}
.pd-big{font-weight:900;font-size:clamp(40px,5vw,72px);letter-spacing:-.03em;line-height:1;color:var(--blue)}
.pd-rows{margin-top:clamp(24px,4vh,48px);border-top:1px solid var(--line)}
.pd-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);gap:18px;padding:clamp(11px,1.5vh,17px) 0;border-bottom:1px solid var(--line);font-size:clamp(14.5px,1.25vw,19px);line-height:1.4}
.pd-row span:first-child{color:var(--soft);font-weight:500}
.pd-row span:last-child{font-weight:700}
.pd-flow{display:flex;flex-wrap:wrap;align-items:stretch;gap:10px;margin-top:clamp(28px,5vh,52px)}
.pd-step{flex:1 1 180px;border:1px solid var(--line);background:var(--card);border-radius:20px;padding:18px 20px;font-size:clamp(14px,1.1vw,16.5px);line-height:1.45;color:var(--soft);font-weight:500}
.pd-step b{display:block;color:#fff;font-weight:900;font-size:clamp(16px,1.35vw,20px);margin-bottom:6px}
.pd-step.hot{background:var(--blue);border-color:var(--blue);color:#04121f}
.pd-step.hot b{color:#04121f}
.pd-top{position:fixed;top:0;left:0;right:0;z-index:5;display:flex;align-items:center;justify-content:space-between;padding:16px clamp(18px,4vw,44px);pointer-events:none}
.pd-top a{pointer-events:auto;display:flex;align-items:center;gap:10px;color:#fff;text-decoration:none;font-weight:900;font-size:19px;letter-spacing:-.01em}
.pd-top .pd-go{font-size:14px;font-weight:700;padding:9px 17px;border-radius:999px;background:#fff;color:#06131f}
.pd-count{position:fixed;right:clamp(18px,4vw,44px);bottom:18px;z-index:5;font-family:var(--font-space-mono),monospace;font-size:12px;letter-spacing:.14em;color:var(--faint)}
.pd-links{display:flex;flex-wrap:wrap;gap:12px;margin-top:clamp(26px,4vh,44px)}
.pd-links a{font-weight:700;font-size:clamp(15px,1.25vw,18px);padding:13px 24px;border-radius:999px;border:1.5px solid rgba(255,255,255,.3);color:#fff;text-decoration:none}
.pd-links a.on{background:#fff;color:#06131f;border-color:#fff}
.pd-note{margin-top:22px;font-size:13.5px;line-height:1.5;color:var(--faint);max-width:70ch;font-weight:500}
html:has(.pd){scroll-snap-type:y proximity;background:#06131f}
@media (max-width:640px){.pd-row{grid-template-columns:1fr;gap:3px}.pd-bed{height:30vh}}
@media print{.pd-top,.pd-count{display:none}.pd-slide{break-after:page;min-height:100vh}}
`;

function Slide({ k, glow = "70%", children }: { k: string; glow?: string; children: ReactNode }) {
  return (
    <section data-slide className="pd-slide">
      <div className="pd-glow" style={{ ["--gx" as string]: glow }} />
      <div>
        <div className="pd-k">{k}</div>
        {children}
      </div>
    </section>
  );
}

function Card({ n, title, children, tag, on }: { n?: string; title: string; children: ReactNode; tag?: string; on?: boolean }) {
  return (
    <div className="pd-card">
      {n ? <span className="pd-n">{n}</span> : null}
      <b>{title}</b>
      <p>{children}</p>
      {tag ? <span className={`pd-tag${on ? " on" : ""}`}>{tag}</span> : null}
    </div>
  );
}

const TOTAL = 10;

export default function PitchPage() {
  return (
    <main className="pd">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className="pd-top">
        <a href="/" aria-label="ReeF home">
          <ReefMark size={26} tone="white" /> ReeF
        </a>
        <a className="pd-go" href="/">
          Open the app
        </a>
      </div>
      <DeckKeys total={TOTAL} />

      {/* 1 */}
      <section data-slide className="pd-slide">
        <div className="pd-glow" style={{ ["--gx" as string]: "60%" }} />
        <div className="pd-bed" />
        <div>
          <div className="pd-k">The Sui super app · ex ATLANTIS</div>
          <h1>
            Your money.
            <br />
            Your posts.
            <br />
            <em>One passkey.</em>
          </h1>
          <p className="pd-lead">A dollar wallet you open with your fingerprint, a feed where your posts are yours, and every Sui app with your wallet already in it.</p>
        </div>
      </section>

      {/* 2 */}
      <Slide k="01 · The problem" glow="20%">
        <h2>
          Sui has every part. <em>Nobody put them together.</em>
        </h2>
        <div className="pd-grid">
          <Card n="STEP 1" title="A seed phrase">
            Twelve words on paper before you can receive a single dollar. Most people stop here.
          </Card>
          <Card n="STEP 2" title="A gas token">
            You must buy SUI before you can send the dollars you already hold.
          </Card>
          <Card n="STEP 3" title="A site for every app">
            Each one has its own address, its own wallet connection, and no way to know which to trust.
          </Card>
          <Card n="STEP 4" title="No way home">
            Someone paid in Lagos still has to trust a stranger on a peer-to-peer market to reach naira.
          </Card>
        </div>
      </Slide>

      {/* 3 */}
      <Slide k="02 · The answer" glow="80%">
        <h2>
          One account. <em>Everything plugs into it.</em>
        </h2>
        <p className="pd-lead">The passkey on your phone is the account. It makes the wallet, signs your posts, and connects you to other apps. There is no seed phrase, no password, and ReeF never holds a key.</p>
        <div className="pd-grid">
          <Card n="MONEY" title="Wallet" tag="Live on mainnet" on>
            Hold dollars, send them free, swap, earn, and cash out to a bank.
          </Card>
          <Card n="PEOPLE" title="Feed" tag="Preview on testnet">
            Profiles, posts and follows that are objects you own.
          </Card>
          <Card n="EVERYTHING ELSE" title="Apps" tag="Live">
            Any Sui app opens with ReeF as its wallet, and shows you what it will do before you sign.
          </Card>
        </div>
      </Slide>

      {/* 4 */}
      <Slide k="03 · Wallet" glow="30%">
        <h2>
          Dollars that move <em>for free.</em>
        </h2>
        <div className="pd-grid">
          <Card title="Two taps to a wallet">
            The first makes the passkey. The second proves to a Sui node that it can sign, before any money is sent there.
          </Card>
          <Card title="$0.00 to send">
            USDC and USDSUI go by Sui&apos;s gasless stablecoin transfer. No SUI needed, and no sponsor to run.
          </Card>
          <Card title="SUI into dollars">
            A swap straight against DeepBook&apos;s public pool. No ReeF fee, and the least it may pay is inside the signed transaction.
          </Card>
          <Card title="Out to naira">
            Cash out to a Nigerian bank through Linq, without custody: the wallet sends the dollars itself.
          </Card>
        </div>
        <p className="pd-note">Every send and swap follows one path: build it, try it on the network, show the result, then sign exactly those bytes.</p>
      </Slide>

      {/* 5 */}
      <Slide k="04 · Feed" glow="75%">
        <h2>
          Posts you own. <em>No fee to post.</em>
        </h2>
        <div className="pd-grid">
          <Card title="Owned objects">
            A profile, a post and a follow list are Move objects held by the person. Posting touches no shared state, so nobody waits on anybody.
          </Card>
          <Card title="Sponsored gas">
            A sponsor pays and the passkey signs. One prompt to post, follow or edit a profile.
          </Card>
          <Card title="Likes stay off-chain">
            A like is a signed message, not an object. That is how a social app avoids the state bloat that pushes others onto their own chain.
          </Card>
          <Card title="Media on Walrus">
            Pictures are stored as Walrus blobs, not on a server we could switch off.
          </Card>
        </div>
        <p className="pd-note">The feed runs beside real money, so the rule is strict: nothing on its side shows a balance or moves a coin.</p>
      </Slide>

      {/* 6 */}
      <Slide k="05 · Apps" glow="50%">
        <h2>
          An open protocol, <em>not a private list.</em>
        </h2>
        <p className="pd-lead">A builder adds one manifest and one script. ReeF then appears in their wallet list through the Wallet Standard, with no ReeF-specific code.</p>
        <div className="pd-flow">
          <div className="pd-step">
            <b>1. The app asks</b>Connect, sign a message, or sign a transaction.
          </div>
          <div className="pd-step">
            <b>2. ReeF tries it</b>Built for your own address and run on the network first.
          </div>
          <div className="pd-step">
            <b>3. You see it</b>Coin changes, the fee and the Move calls, on a ReeF sheet.
          </div>
          <div className="pd-step hot">
            <b>4. You tap</b>The passkey signs exactly those bytes. Nothing is signed without a tap.
          </div>
        </div>
        <div className="pd-grid">
          <Card title="A directory with honest reviews">
            Reviews are signed by wallets. The &quot;Used this app&quot; badge is read from the chain, never claimed.
          </Card>
          <Card title="On the phone, a browser">
            ReeF opens any Sui site and puts the wallet in, so apps work before their builders add anything.
          </Card>
        </div>
      </Slide>

      {/* 7 */}
      <Slide k="06 · Why Sui" glow="25%">
        <h2>
          Only possible <em>here.</em>
        </h2>
        <div className="pd-rows">
          {[
            ["An account with no seed phrase", "Passkey signatures (SIP-9)"],
            ["Free dollar transfers", "Gasless stablecoin transfers"],
            ["SUI into dollars, no middleman", "DeepBook v3"],
            ["Posts that never contend", "Owned Move objects"],
            ["A feed with no fee", "Sponsored transactions"],
            ["Pictures that outlive us", "Walrus"],
            ["One wallet in every app", "The Wallet Standard"],
          ].map(([need, how]) => (
            <div className="pd-row" key={need}>
              <span>{need}</span>
              <span>{how}</span>
            </div>
          ))}
        </div>
      </Slide>

      {/* 8 */}
      <Slide k="07 · Who it is for" glow="78%">
        <h2>
          Lagos first. <em>Mobile first.</em>
        </h2>
        <div className="pd-grid">
          <Card n="USERS" title="People paid in dollars">
            Freelancers and creators who earn stablecoins and need them to behave like money: hold, send, spend in naira.
          </Card>
          <Card n="USERS" title="People new to crypto">
            Anyone who would use Sui if it never asked them to learn what a seed phrase or a gas token is.
          </Card>
          <Card n="BUILDERS" title="Sui teams">
            Distribution to those people. Add one script and your app opens inside a wallet they already have money in.
          </Card>
        </div>
        <p className="pd-lead">Money brings people in. People bring their friends. Apps give them a reason to stay. That is the order we built it in.</p>
      </Slide>

      {/* 9 */}
      <Slide k="08 · Proof" glow="40%">
        <h2>
          Shipped, <em>and said plainly.</em>
        </h2>
        <div className="pd-grid">
          <div className="pd-card">
            <div className="pd-big">324</div>
            <p>automated tests: 276 in the shared core, 32 in the server, 16 in Move.</p>
          </div>
          <div className="pd-card">
            <div className="pd-big">3</div>
            <p>surfaces live: the web app on mainnet, the feed on testnet, and an Android build.</p>
          </div>
          <div className="pd-card">
            <div className="pd-big">22</div>
            <p>recorded design decisions, each with its reason, in the open repo.</p>
          </div>
        </div>
        <div className="pd-rows">
          {[
            ["Wallet, web", "Live on mainnet. A real passkey has made a wallet and signed on production."],
            ["Feed, web", "Live on testnet with sponsored posting."],
            ["Mini apps", "Connect and sign work on production. A full transaction is not yet proven end to end."],
            ["Android", "Built with wallet, feed and app browser. Not yet tested on a device."],
            ["Recovery", "None yet. A backup passkey is the next thing we build."],
          ].map(([what, state]) => (
            <div className="pd-row" key={what}>
              <span>{what}</span>
              <span>{state}</span>
            </div>
          ))}
        </div>
      </Slide>

      {/* 10 */}
      <section data-slide className="pd-slide">
        <div className="pd-glow" style={{ ["--gx" as string]: "55%" }} />
        <div className="pd-bed" />
        <div>
          <div className="pd-k">09 · Next</div>
          <h2>
            Come <em>into the reef.</em>
          </h2>
          <div className="pd-grid">
            <Card n="NOW" title="Make it safe">
              A backup passkey, so a lost phone is never lost money. The Android app tested on real devices.
            </Card>
            <Card n="NEXT" title="Open it up">
              An on-chain registry for the app list, and Sui teams adding the ReeF script.
            </Card>
            <Card n="THEN" title="Take the feed to mainnet">
              Tips and creator coins beside real money, and an iOS build.
            </Card>
          </div>
          <div className="pd-links">
            <a className="on" href="/">
              Try it: intodreef.xyz
            </a>
            <a href="https://github.com/Miracle656/Reef" target="_blank" rel="noreferrer">
              Read the code
            </a>
            <a href="https://github.com/Miracle656/Reef/blob/main/docs/miniapps.md" target="_blank" rel="noreferrer">
              Build a mini app
            </a>
          </div>
          <p className="pd-note">ReeF is made by Divinity Labs.</p>
        </div>
      </section>
    </main>
  );
}
