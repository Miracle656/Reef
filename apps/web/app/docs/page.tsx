import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ReefMark } from "@/components/reef-mark";

export const metadata: Metadata = {
  title: "ReeF docs",
  description: "How to use ReeF, and how to build a mini app that opens inside it.",
};

/**
 * The docs, as one page (intodreef.xyz/docs): using ReeF, building a mini app,
 * and how it works. Words only; it reads no wallet and calls nothing. The
 * builders' part is a shorter copy of docs/miniapps.md, which stays the full
 * spec: change that first, then this.
 */

const CSS = `
.dx{--ink:#fff;--soft:rgba(255,255,255,.74);--faint:rgba(255,255,255,.48);--blue:#14aeff;--sky:#7fd4ff;--deep:#06131f;--line:rgba(255,255,255,.13);--card:rgba(255,255,255,.055);
  background:var(--deep);color:var(--ink);font-family:var(--font-expose),system-ui,sans-serif;min-height:100dvh;position:relative}
.dx *{box-sizing:border-box}
.dx-glow{position:absolute;inset:0 0 auto 0;height:620px;pointer-events:none;background:radial-gradient(900px 480px at 62% -8%,rgba(20,112,200,.5),rgba(11,63,122,.2) 45%,transparent 75%)}
.dx-top{position:sticky;top:0;z-index:6;display:flex;align-items:center;justify-content:space-between;padding:14px clamp(18px,4vw,44px);background:rgba(6,19,31,.78);backdrop-filter:blur(14px);border-bottom:1px solid var(--line)}
.dx-top a{display:flex;align-items:center;gap:10px;color:#fff;text-decoration:none;font-weight:900;font-size:19px}
.dx-top span{font-family:var(--font-space-mono),monospace;font-size:11px;letter-spacing:.18em;color:var(--sky);text-transform:uppercase;margin-left:4px}
.dx-top nav{display:flex;gap:8px}
.dx-top nav a{font-size:14px;font-weight:700;padding:8px 15px;border-radius:999px;border:1px solid var(--line)}
.dx-top nav a.on{background:#fff;color:#06131f;border-color:#fff}
.dx-wrap{position:relative;display:grid;grid-template-columns:240px minmax(0,1fr);gap:clamp(28px,5vw,72px);max-width:1180px;margin:0 auto;padding:0 clamp(18px,4vw,44px) 120px}
.dx-side{position:sticky;top:76px;align-self:start;max-height:calc(100dvh - 90px);overflow:auto;padding:12px 0 20px}
.dx-side h4{font-family:var(--font-space-mono),monospace;font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:var(--sky);margin:22px 0 8px;font-weight:400}
.dx-side a{display:block;padding:6px 0;color:var(--soft);text-decoration:none;font-size:14.5px;font-weight:500}
.dx-side a:hover{color:#fff}
.dx-main{min-width:0;padding-top:34px}
.dx h1{font-weight:900;font-size:clamp(40px,6vw,76px);line-height:.96;letter-spacing:-.03em;margin:10px 0 0;scroll-margin-top:110px}
.dx h1 em,.dx h2 em{font-style:normal;color:var(--blue)}
.dx-lead{font-size:clamp(17px,1.6vw,21px);line-height:1.5;color:var(--soft);max-width:56ch;margin:20px 0 0;font-weight:500}
.dx-part{font-family:var(--font-space-mono),monospace;font-size:12px;letter-spacing:.22em;text-transform:uppercase;color:var(--sky);margin:84px 0 0;padding-top:28px;border-top:1px solid var(--line)}
.dx h2{font-weight:900;font-size:clamp(26px,3vw,38px);letter-spacing:-.02em;line-height:1.05;margin:44px 0 0;scroll-margin-top:90px}
.dx-part+h2{margin-top:14px}
.dx h3{font-weight:900;font-size:19px;margin:28px 0 0}
.dx p,.dx li{font-size:16.5px;line-height:1.62;color:var(--soft);font-weight:500}
.dx p{margin:14px 0 0;max-width:68ch}
.dx ul,.dx ol{margin:14px 0 0;padding-left:24px;max-width:68ch}
.dx ul{list-style:disc}
.dx ol{list-style:decimal}
.dx li::marker{color:var(--sky)}
.dx li{margin-top:7px}
.dx b,.dx strong{color:#fff;font-weight:700}
.dx a.l{color:var(--sky);text-decoration:underline;text-underline-offset:3px}
.dx code{font-family:var(--font-space-mono),monospace;font-size:.86em;background:rgba(255,255,255,.09);padding:2px 6px;border-radius:6px;color:#dff3ff}
.dx pre{margin:16px 0 0;padding:18px 20px;border-radius:18px;background:#030c15;border:1px solid var(--line);overflow:auto;max-width:100%}
.dx pre code{background:none;padding:0;font-size:13.5px;line-height:1.6;color:#cfe9ff;white-space:pre}
.dx-note{margin:18px 0 0;padding:15px 18px;border-radius:16px;border:1px solid rgba(20,174,255,.4);background:rgba(20,174,255,.09);max-width:68ch}
.dx-note p{margin:0;color:#e6f5ff;font-size:15.5px}
.dx-warn{border-color:rgba(255,170,90,.5);background:rgba(255,150,70,.09)}
.dx-warn p{color:#ffe9d6}
.dx-cards{display:grid;gap:14px;margin-top:26px;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr))}
.dx-cards a{display:block;border:1px solid var(--line);background:var(--card);border-radius:20px;padding:20px;text-decoration:none;color:#fff}
.dx-cards a b{display:block;font-weight:900;font-size:19px}
.dx-cards a span{display:block;margin-top:6px;font-size:14.5px;line-height:1.45;color:var(--soft);font-weight:500}
.dx-tw{margin-top:16px;overflow:auto;border:1px solid var(--line);border-radius:16px}
.dx table{border-collapse:collapse;width:100%;min-width:520px}
.dx th,.dx td{text-align:left;padding:11px 15px;font-size:14.5px;line-height:1.45;border-bottom:1px solid var(--line);vertical-align:top}
.dx th{font-family:var(--font-space-mono),monospace;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--sky);font-weight:400;background:rgba(255,255,255,.04)}
.dx td{color:var(--soft);font-weight:500}
.dx tr:last-child td{border-bottom:0}
.dx-foot{margin-top:90px;padding-top:26px;border-top:1px solid var(--line);font-size:14px;color:var(--faint)}
html:has(.dx){background:#06131f;scroll-behavior:smooth}
@media (max-width:860px){.dx-wrap{grid-template-columns:minmax(0,1fr)}.dx-side{position:static;max-height:none;padding:26px 0 0;display:grid;grid-template-columns:1fr 1fr;gap:0 18px}.dx-side h4{grid-column:1/-1}.dx-main{padding-top:10px}.dx-top span{display:none}}
`;

const NAV: [string, [string, string][]][] = [
  [
    "Using ReeF",
    [
      ["start", "Start here"],
      ["wallet", "Make a wallet"],
      ["money", "Send, receive, swap"],
      ["cashout", "Cash out to naira"],
      ["feed", "The feed"],
      ["apps", "Apps"],
      ["phone", "The phone app"],
      ["safety", "Keeping it safe"],
    ],
  ],
  [
    "Building",
    [
      ["quickstart", "Mini app in 5 minutes"],
      ["manifest", "The manifest"],
      ["sdk", "The SDK"],
      ["dappkit", "With dapp-kit"],
      ["rules", "What users see"],
      ["listed", "Getting listed"],
    ],
  ],
  [
    "Under the hood",
    [
      ["sui", "How ReeF uses Sui"],
      ["contracts", "Contracts"],
      ["faq", "Questions"],
    ],
  ],
];

function Code({ children }: { children: string }) {
  return (
    <pre>
      <code>{children}</code>
    </pre>
  );
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="dx-tw">
      <table>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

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

export default function DocsPage() {
  return (
    <main className="dx">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className="dx-glow" />
      <div className="dx-top">
        <a href="/" aria-label="ReeF home">
          <ReefMark size={26} tone="white" /> ReeF <span>Docs</span>
        </a>
        <nav>
          <a href="/pitch">Pitch</a>
          <a className="on" href="/">
            Open the app
          </a>
        </nav>
      </div>

      <div className="dx-wrap">
        <aside className="dx-side" aria-label="Contents">
          {NAV.map(([group, links]) => (
            <div key={group} style={{ display: "contents" }}>
              <h4>{group}</h4>
              {links.map(([id, label]) => (
                <a key={id} href={`#${id}`}>
                  {label}
                </a>
              ))}
            </div>
          ))}
        </aside>

        <article className="dx-main">
          <h1 id="start">
            ReeF, <em>explained.</em>
          </h1>
          <p className="dx-lead">ReeF is the Sui super app: a dollar wallet you open with a passkey, a feed where your posts are yours, and a way to open any Sui app with your wallet already in it.</p>
          <div className="dx-cards">
            <a href="#wallet">
              <b>I want to use it</b>
              <span>Make a wallet, send dollars, post, open apps.</span>
            </a>
            <a href="#quickstart">
              <b>I want to build on it</b>
              <span>Put your Sui app inside ReeF with one file and one script.</span>
            </a>
            <a href="#sui">
              <b>I want to know how it works</b>
              <span>What runs on Sui, and what does not.</span>
            </a>
          </div>

          {/* ------------------------------------------------------------ using */}
          <div className="dx-part">Part 1 · Using ReeF</div>

          <h2 id="wallet">Make a wallet</h2>
          <p>
            Your account is a <b>passkey</b>: the fingerprint, face or screen lock on your own device. There is no seed phrase, no password, and no account on our server.
          </p>
          <ol>
            <li>
              Open <a className="l" href="/">intodreef.xyz</a> and tap <b>Create my wallet</b>. Your device asks you to save a passkey.
            </li>
            <li>
              Tap <b>Check my passkey</b>. ReeF checks with the Sui network that your new passkey can really sign, before it shows you an address.
            </li>
          </ol>
          <p>
            To open the same wallet on another phone or computer, choose <b>I already have a wallet</b>. It takes two prompts, because a passkey never hands its key out twice and ReeF works it back from two signatures.
          </p>
          <div className="dx-note">
            <p>A passkey saved in Google Password Manager or iCloud Keychain follows you to a new phone. One saved only on a single device does not.</p>
          </div>

          <h2 id="money">Send, receive, swap</h2>
          <h3>Receive</h3>
          <p>
            Tap <b>Receive</b> to show your address as text and as a QR code. The wallet holds USDC, USDSUI and SUI on Sui mainnet.
          </p>
          <h3>Send</h3>
          <p>
            Type an address or a <code>.sui</code> name, or scan a QR code. Sending USDC or USDSUI costs <b>no network fee</b>, so you need no SUI to move dollars. The smallest send is 0.01.
          </p>
          <p>Before anything is signed, ReeF builds the transfer, tries it out on the network and shows you the result. Your passkey then signs exactly what you were shown.</p>
          <h3>Swap</h3>
          <p>Swap SUI into USDC on DeepBook, Sui&apos;s public order book. ReeF adds no fee. The pool sells SUI in steps of 0.1 with a minimum of 1 SUI, and the least you can receive is written into the transaction you sign.</p>

          <h2 id="cashout">Cash out to naira</h2>
          <p>Cash out turns USDC or USDSUI into naira in a Nigerian bank account, through our partner Linq.</p>
          <ol>
            <li>Enter the amount, pick your bank and type the account number. ReeF shows the name on the account so you can check it.</li>
            <li>Review the rate and what will arrive.</li>
            <li>Confirm. Your wallet sends the dollars itself to a one-time deposit address, and the bank payout follows.</li>
          </ol>
          <p>ReeF never holds your money on the way: there is no balance with us to withdraw from. Limits are $1 to $500 per cash-out.</p>

          <h2 id="feed">The feed</h2>
          <p>
            The feed is the tab beside your wallet. It uses the same passkey, so there is nothing new to sign up for: pick a handle and you are in.
          </p>
          <ul>
            <li>
              <b>Posting is free.</b> ReeF pays the network fee. Posting, following and editing your profile each take one passkey prompt.
            </li>
            <li>
              <b>Likes are quiet.</b> The first like asks your passkey once, then likes, reposts and bookmarks need no prompt for 30 days.
            </li>
            <li>
              <b>Your posts are yours.</b> A profile, a post and a follow list are objects on Sui that belong to your address.
            </li>
          </ul>
          <div className="dx-note dx-warn">
            <p>
              <b>The feed is a preview.</b> It runs on Sui&apos;s test network, so posts and profiles may be reset. It never touches your money: the wallet is separate.
            </p>
          </div>

          <h2 id="apps">Apps</h2>
          <p>
            <b>Apps</b> lists the apps on Sui, biggest first. Each one has a page with reviews.
          </p>
          <ul>
            <li>
              <b>Mini apps</b> open inside ReeF with your wallet ready. Nothing is shared with an app until you tap Connect, and nothing is signed until you tap Approve on a ReeF sheet that shows what the transaction will do.
            </li>
            <li>
              <b>Other listed apps</b> open on their own site. Being listed is not an endorsement: ReeF did not make these apps and has not checked them.
            </li>
            <li>
              <b>Reviews</b> are signed by a wallet, one per wallet per app. A <b>Used this app</b> badge appears only when the chain shows that wallet really used the app.
            </li>
          </ul>

          <h2 id="phone">The phone app</h2>
          <p>
            The Android app has the wallet, the feed and Apps. It is not in a store yet: download it from <b>Profile → About</b> on the web, and the app tells you when a newer build is out.
          </p>
          <p>On the phone, Apps is a browser. It opens any Sui site and puts ReeF in that site&apos;s wallet list, so apps work there even if their builders have never heard of ReeF.</p>

          <h2 id="safety">Keeping it safe</h2>
          <div className="dx-note dx-warn">
            <p>
              <b>There is no recovery yet.</b> If your passkey is deleted and was not synced, the money in that wallet cannot be reached, by you or by us. A backup passkey is the next thing we are building.
            </p>
          </div>
          <ul>
            <li>Save your passkey to a synced password manager (Google or iCloud), not to one device only.</li>
            <li>Read every approval sheet. It shows the coins leaving your wallet and the app asking.</li>
            <li>ReeF will never ask you for a seed phrase, because your wallet does not have one.</li>
            <li>Signing out only makes this browser forget the wallet. Your passkey and your money stay where they are.</li>
          </ul>

          {/* --------------------------------------------------------- building */}
          <div className="dx-part">Part 2 · Building</div>

          <h2 id="quickstart">A mini app in 5 minutes</h2>
          <p>A mini app is your own web page, opened inside ReeF. The person already has an account and a wallet, so you get a signed-in user with no wallet install and no seed phrase.</p>
          <p>It is an open protocol, not a list we control. If your site serves a manifest, anyone can open it in ReeF by typing its address.</p>
          <ol>
            <li>
              Serve a manifest at <code>/.well-known/reef-miniapp.json</code>.
            </li>
            <li>Add the SDK script to your page.</li>
            <li>Allow ReeF to frame your page.</li>
            <li>
              Open <a className="l" href="/apps">intodreef.xyz/apps</a>, type your site&apos;s address, and it runs.
            </li>
          </ol>
          <p>
            The sample app is one HTML file you can copy:{" "}
            <a className="l" href="https://reef-web-one.vercel.app/miniapp/hello.html" target="_blank" rel="noreferrer">
              Hello ReeF
            </a>{" "}
            (view its source).
          </p>

          <h2 id="manifest">The manifest</h2>
          <Code>{MANIFEST}</Code>
          <Table
            head={["Field", "Required", "Notes"]}
            rows={[
              [<code key="a">version</code>, "yes", <code key="b">&quot;1&quot;</code>],
              [<code key="a">name</code>, "yes", "Up to 40 characters."],
              [<code key="a">homeUrl</code>, "yes", "The page ReeF opens. Must be on the same site as the manifest."],
              [<code key="a">description</code>, "no", "Up to 200 characters."],
              [<code key="a">iconUrl</code>, "no", "A square image on the same site."],
              [<code key="a">category</code>, "no", "Free text: defi, games, social, tools."],
              [<code key="a">networks</code>, "no", "mainnet and/or testnet. Default mainnet. ReeF refuses a transaction for a network you did not list."],
              [<code key="a">developer.name</code>, "no", "Shown under the app's name."],
            ]}
          />
          <ul>
            <li>One app per site. Your site&apos;s address is the app&apos;s identity, and people see it on every approval.</li>
            <li>Https only. No redirects on the manifest, and it must be under 64 KB.</li>
            <li>
              Your page must allow being framed. Do not send <code>X-Frame-Options: DENY</code>, and if you set <code>frame-ancestors</code>, include ReeF:
            </li>
          </ul>
          <Code>{HEADER}</Code>

          <h2 id="sdk">The SDK</h2>
          <Code>{SDK}</Code>
          <p>
            Or as a module: <code>import &#123; reef &#125; from &quot;https://intodreef.xyz/miniapp/sdk.mjs&quot;</code>. Types are in <code>sdk.d.ts</code> beside it.
          </p>
          <Table
            head={["Call", "What happens", "Resolves"]}
            rows={[
              [<code key="a">reef.ready()</code>, "Tells ReeF your page is up.", "The context."],
              [<code key="a">reef.getContext()</code>, "", "host, network, networks, theme, user (null until connected)."],
              [<code key="a">reef.connect()</code>, "The person is asked once to share their address.", "address, publicKey"],
              [<code key="a">reef.signPersonalMessage(msg)</code>, "The person sees the message and signs.", "bytes, signature"],
              [<code key="a">reef.signTransaction(&#123;…&#125;)</code>, "The person reviews and signs. Nothing is sent.", "bytes, signature"],
              [<code key="a">reef.signAndExecuteTransaction(&#123;…&#125;)</code>, "The person reviews and signs, and ReeF sends it.", "digest, bytes, signature, effects"],
              [<code key="a">reef.openUrl(url)</code>, "Asks to open a link in a new tab.", ""],
              [<code key="a">reef.close()</code>, "Closes your app.", ""],
              [<code key="a">reef.on(event, fn)</code>, "accountChanged or themeChanged.", "An unsubscribe function."],
            ]}
          />
          <p>
            <code>transaction</code> is a <code>Transaction</code> from <code>@mysten/sui</code>, or its JSON. Leave the sender and gas unset: ReeF fills them in for the person.
          </p>
          <p>
            Outside ReeF, <code>reef.isInReef</code> is <code>false</code> and no wallet is registered, so the same page still works as a normal website.
          </p>
          <h3>Errors</h3>
          <p>
            Every rejection is an <code>Error</code> with a <code>code</code>:
          </p>
          <Table
            head={["Code", "Meaning"]}
            rows={[
              [<code key="a">not_in_reef</code>, "The page is not running inside ReeF."],
              [<code key="a">rejected</code>, "The person said no."],
              [<code key="a">no_account</code>, "Nobody is signed in to ReeF."],
              [<code key="a">not_connected</code>, "Call connect() first."],
              [<code key="a">simulation_failed</code>, "The network refused the transaction when ReeF tried it out. The message says why."],
              [<code key="a">execution_failed</code>, "It was signed but did not go through."],
              [<code key="a">busy</code>, "One request at a time."],
              [<code key="a">invalid_request</code>, "The request could not be read."],
            ]}
          />

          <h2 id="dappkit">With dapp-kit</h2>
          <p>
            Load the SDK script before your app starts. Inside ReeF, a wallet named <b>ReeF</b> appears in <code>useWallets()</code> and in the connect button. You write no ReeF-specific code.
          </p>
          <p>To skip the wallet picker when you are inside ReeF:</p>
          <Code>{DAPPKIT}</Code>

          <h2 id="rules">What users see, and what you can&apos;t do</h2>
          <ul>
            <li>
              <b>Every signature is a device prompt.</b> The account is a passkey, so ask for as few as you can.
            </li>
            <li>
              <b>Transactions are tried first.</b> ReeF builds the transaction for the person&apos;s own address, runs it on the network, and shows the coins that would leave or arrive and the fee. One that fails the trial is never offered for signing.
            </li>
            <li>
              <b>A transaction naming another sender is refused.</b>
            </li>
            <li>
              <b>Gas:</b> the person pays their own, in SUI, unless you pay it. Sending USDC or USDSUI with <code>0x2::balance::send_funds</code> alone costs no gas.
            </li>
            <li>
              <b>Sponsored transactions:</b> pass the sponsor&apos;s finished transaction to <code>signTransaction</code>. ReeF signs those exact bytes and returns the signature, and you send it with the sponsor&apos;s.
            </li>
            <li>Your page runs in a sandboxed frame on your own site. It cannot read anything of ReeF&apos;s.</li>
          </ul>

          <h2 id="listed">Getting listed</h2>
          <p>
            Opening by address needs nobody&apos;s permission. To appear in the Apps list, open a pull request adding your site to{" "}
            <a className="l" href="https://github.com/Miracle656/Reef/blob/main/apps/web/lib/miniapps.json" target="_blank" rel="noreferrer">
              miniapps.json
            </a>
            . An on-chain registry is planned to replace that file.
          </p>
          <p>
            The full spec, including the wire format if you would rather not use the SDK, is in{" "}
            <a className="l" href="https://github.com/Miracle656/Reef/blob/main/docs/miniapps.md" target="_blank" rel="noreferrer">
              docs/miniapps.md
            </a>
            .
          </p>

          {/* ------------------------------------------------------------- hood */}
          <div className="dx-part">Part 3 · Under the hood</div>

          <h2 id="sui">How ReeF uses Sui</h2>
          <Table
            head={["What ReeF needs", "The Sui primitive"]}
            rows={[
              ["An account with no seed phrase", "Passkey signatures (SIP-9, secp256r1)"],
              ["Free dollar transfers", "Gasless stablecoin transfers (0x2::balance::send_funds)"],
              ["SUI into dollars", "DeepBook v3's SUI/USDC pool"],
              ["Posts that belong to their author", "Owned Move objects"],
              ["A feed with no fee", "Sponsored transactions"],
              ["Pictures", "Walrus blobs"],
              ["Connecting to other apps", "The Wallet Standard"],
              ["History, and the Used this app badge", "Sui's GraphQL service"],
            ]}
          />
          <ul>
            <li>
              <b>Owned objects first.</b> Profiles, posts and follow lists are owned by the person acting, so their transactions skip consensus and run in parallel. The only shared object is the registry of handles.
            </li>
            <li>
              <b>Reactions stay off the chain.</b> A like is a signed message the server verifies and counts, not an object. That avoids the state bloat that pushes social apps onto their own chains.
            </li>
            <li>
              <b>One address on both networks.</b> A passkey gives the same Sui address on mainnet and testnet, so the wallet and the feed are one account.
            </li>
            <li>
              <b>Sign what was shown.</b> Sends, swaps and mini app requests follow one path: build, try it out, show the result, sign those exact bytes.
            </li>
          </ul>

          <h2 id="contracts">Contracts</h2>
          <p>The feed&apos;s Move package is on Sui testnet. The wallet needs no contract of ours: it calls Sui&apos;s own transfer function and DeepBook.</p>
          <Table
            head={["What", "Where"]}
            rows={[
              [
                "Feed package (registry, profile, post, follow)",
                <a key="a" className="l" href="https://suiscan.xyz/testnet/object/0x9612f59baaf98921f71721f44123af3b7b3ddda2aa834838b9725193102cff3b" target="_blank" rel="noreferrer">
                  0x9612f59b…2cff3b
                </a>,
              ],
              [
                "Registry, the only shared object",
                <a key="a" className="l" href="https://suiscan.xyz/testnet/object/0xf83289bbbd03c4feca72254b8309c00aa320edbba13fa32552202967f098288c" target="_blank" rel="noreferrer">
                  0xf83289bb…98288c
                </a>,
              ],
              [
                "Source code",
                <a key="a" className="l" href="https://github.com/Miracle656/Reef" target="_blank" rel="noreferrer">
                  github.com/Miracle656/Reef
                </a>,
              ],
            ]}
          />

          <h2 id="faq">Questions</h2>
          <h3>Does ReeF hold my money?</h3>
          <p>No. The key is a passkey on your device, and every transfer is signed there. We have no way to move or freeze it.</p>
          <h3>Why is the feed on a test network?</h3>
          <p>So it can be changed and reset while it is a preview, without anyone&apos;s money depending on it. That is also why nothing on the feed shows a balance or moves a coin.</p>
          <h3>Can I use my existing Sui wallet?</h3>
          <p>Not as your ReeF account: the account is the passkey. You can send to and from any Sui wallet as usual.</p>
          <h3>Is there an iPhone app?</h3>
          <p>Not yet. The web app works in Safari with a passkey.</p>
          <h3>What does it cost?</h3>
          <p>ReeF adds no fee to sends or swaps. Dollar sends cost no network fee at all. A swap pays DeepBook&apos;s pool fee and a small network fee in SUI.</p>

          <div className="dx-foot">ReeF is made by Divinity Labs. Something wrong or missing here? Open an issue on GitHub.</div>
        </article>
      </div>
    </main>
  );
}
