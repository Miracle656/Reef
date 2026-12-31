<h1 align="center">ReeF</h1>

<p align="center">
  <b>The Sui super app.</b><br>
  A dollar wallet you open with a passkey, a social feed where your posts are yours,<br>
  and a way into Sui's apps.
</p>

<p align="center">
  <a href="https://intodreef.xyz"><b>Try it at intodreef.xyz</b></a> ·
  <a href="https://intodreef.xyz/api/app-release">Android build</a> ·
  <a href="docs/miniapps.md">Build a mini app</a> ·
  <a href="CLAUDE.md">Architecture and decisions</a>
</p>

> ReeF was first called ATLANTIS (a dApp discovery project), and the codename in the code is
> still **`umbra`**: the `@umbra/*` packages, env vars like `UMBRA_PACKAGE_ID`, and the mobile
> bundle id. The rename isn't finished, so the commands below use the `umbra` names.

## The problem

Someone in Lagos gets paid in crypto. To use it they need a wallet app, a seed phrase written on
paper, a gas token they have to buy first, and a way to turn dollars into naira that usually means
trusting a stranger on a peer-to-peer market.

Sui already has the parts that remove each of those steps: passkey accounts, stablecoin transfers
that cost nothing, an order book anyone can trade against, and storage for media. But each part is
its own app, with its own sign-in, and most were built for people who already hold a wallet.

**ReeF puts them behind one passkey.** You make a wallet with your fingerprint or face. You hold
dollars, send them for free, put them in a link for someone who has no wallet yet, and move between
them and naira in a Nigerian bank account. The same passkey signs your posts on the feed, and
connects you to other Sui apps, with every transaction shown to you before it is signed.

## What it does

### Wallet (Sui mainnet, real money)

- **A passkey is the account.** No seed phrase, no Google sign-in, no server account. The passkey's
  public key gives the Sui address and the passkey signs every transaction. Making a wallet is two
  taps: the first makes the passkey, the second signs a check message that a Sui node verifies, so
  a browser that hands back a key it can't sign with is caught before any money is sent there.
- **Dollars move for free.** USDC and USDSUI are sent with Sui's gasless stablecoin transfer, so
  nobody needs SUI to send dollars, and ReeF runs no sponsor for it.
- **Review, then sign.** A send is built, tried out on the network, and shown as what it will
  change. The passkey then signs exactly those bytes.
- **Money in a link.** Dollars, SUI or both, on a card for the day, opened in any chat. Whoever opens
  it can make a wallet on the spot and take the money, and until someone does the sender can take it
  back. No contract and no server holds it. See [`docs/claim-links.md`](docs/claim-links.md).
- **Swap SUI and dollars** (USDC or USDSUI), either way, straight against DeepBook v3's public pool, with no account with
  anyone. ReeF takes no fee. The least the swap may pay out is inside the signed transaction.
- **Cash out to naira.** Through Linq, to a Nigerian bank account, without custody: the wallet
  sends the dollars itself to a one-time deposit address, and the payout follows what really
  arrived.
- **Add money.** Also through Linq: pay naira by bank transfer to an account made for that one
  order, and Linq delivers USDC straight to the wallet that asked.
- **Earn on dollars.** Lend USDC or USDSUI on NAVI for a rate that moves. The wallet deposits and
  withdraws itself, and the page says what can go wrong.
- **Be a shop.** A public page with your prices, or a code for an exact amount. An order says paid
  only when the chain does, and the money goes straight to the shop's wallet.
- **Invite people.** Every wallet has its own short link. Whoever makes a wallet through it is counted
  once, and the inviter sees how many joined, not who. For six months 0.5% of what they swap goes to the
  inviter, taken inside the swap and shown before it is signed. ReeF keeps none of it, and somebody who
  came without an invite doesn't pay it. The code gives away neither the wallet's address nor what is
  in it.
- **Also:** receive with a QR code, scan a code to fill in "To", an activity list read from the
  chain, a price chart for each coin, SUI counted in the total at the order book's mid price, a
  quantum-safe second key (a preview), and a dark mode.

### Feed (Sui testnet, a preview)

- **Profiles, posts and follows are Sui objects** that the person owns. Posting touches no shared
  object, so two people posting never wait on each other.
- **No fee and no gas token.** A sponsor pays the gas and the passkey signs: one prompt to post,
  follow or edit a profile.
- **Likes, reposts and bookmarks are signed messages**, not transactions. The passkey signs once to
  allow a key kept on the device to react for 29 days. That key can't post, follow or move money.
- **Images are stored on Walrus.**
- Replies, quotes, mentions, everyone's posts or only the people you follow, notifications and search.

The feed sits beside a wallet that holds real money, so the rule is strict: nothing on the feed's
side shows a balance or moves a coin, and every feed page says it is a preview on the test network.

### Apps

- **An open mini app protocol.** A site publishes a manifest at `/.well-known/reef-miniapp.json`,
  adds one script, and ReeF appears in its wallet list through the Wallet Standard. An app built
  with dapp-kit needs no ReeF-specific code. See [`docs/miniapps.md`](docs/miniapps.md).
- **Nothing is signed without a tap on a ReeF button.** A mini app's transaction is built for the
  user's own address, tried out on the network, and shown as coin changes, the fee and the Move
  calls. A transaction that names another sender is refused.
- **A directory of the apps on Sui**, biggest first, from DefiLlama's public list.
- **Reviews signed by a wallet.** One review per wallet per app, 1 to 5 stars. The "Used this app"
  badge is never claimed: the server asks the chain whether that address ever called the app's
  contracts.
- **On the phone, ReeF is a browser for Sui apps.** It opens any site in its own web view and puts
  the wallet in, so the app doesn't have to add anything.

<details>
<summary><b>Built, but switched off for now</b></summary>

These were built for the earlier Google sign-in and are hidden until they are moved to the passkey:

- **Trade:** gasless DeepBook v3 market swaps on testnet.
- **Predict:** DeepBook Predict BTC markets (up/down and range).
- **Messages:** end-to-end encrypted DMs and groups on the Sui Stack Messaging SDK (Seal + Walrus).
- **Creator coins:** a per-creator coin template (`packages/creator-coin`).

</details>

## How ReeF uses Sui

| What ReeF needs | The Sui primitive | Where in the code |
|---|---|---|
| An account with no seed phrase | Passkey signatures (SIP-9, secp256r1) | [`packages/core/src/passkey`](packages/core/src/passkey) |
| Free dollar transfers | Gasless stablecoin transfers (`0x2::balance::send_funds`) | [`packages/core/src/wallet`](packages/core/src/wallet) |
| Money in a link | An address two keys can open, either one alone (multisig) | [`packages/core/src/claim-link`](packages/core/src/claim-link) |
| SUI into dollars, and back | DeepBook v3's SUI/USDC pool | [`packages/core/src/wallet/swap.ts`](packages/core/src/wallet/swap.ts) |
| A rate on dollars | NAVI's lending pools | [`packages/core/src/earn`](packages/core/src/earn) |
| A second, quantum-safe key | ML-DSA-65 beside the passkey, through address aliases | [`packages/core/src/passkey/quantum.ts`](packages/core/src/passkey/quantum.ts) |
| Posts that belong to their author | Owned Move objects | [`packages/move`](packages/move) |
| A feed with no fee | Sponsored transactions (Enoki, or a self-run sponsor) | [`packages/core/src/auth`](packages/core/src/auth) |
| Pictures | Walrus blobs | [`packages/core/src/walrus`](packages/core/src/walrus) |
| Connecting to other apps | The Wallet Standard | [`apps/web/public/miniapp/sdk.js`](apps/web/public/miniapp/sdk.js) |
| History and "Used this app" | Sui's GraphQL service | [`packages/core/src/apps`](packages/core/src/apps) |

A few choices worth knowing:

- **Owned objects first.** `Profile`, `Post` and `FollowSet` are owned by the person acting, so
  their transactions skip consensus and run in parallel. The only shared object is `Registry`, and
  it is touched only when a profile is made or a handle changes.
- **Reactions stay off the chain.** One object per like is the state bloat that pushes social apps
  onto their own chains. A like is a signed message that the server verifies and counts. A post's
  id is stable, so reactions could be settled on-chain later without moving posts.
- **The same address on both networks.** A passkey gives one Sui address on mainnet and testnet, so
  the wallet and the feed are one account with no linking step.
- **Sign what was shown.** Sends, swaps and mini app requests all follow one path: build, try it
  out, show the result, sign those exact bytes.
- **Minimums are enforced in the transaction.** DeepBook reports a swap under the pool's minimum as
  a success that does nothing, and skips its own minimum-out check when that happens. ReeF's swap
  checks the bought amount itself and aborts if it is short.

## How a mini app talks to ReeF

```
 the app (its own site, in a frame or the phone's web view)
        │  connect / signPersonalMessage / signTransaction
        ▼
 ReeF host ── checks the frame is the manifest's origin, one request at a time
        │
        ├─ builds the transaction for the user's own address
        ├─ tries it out on the network: coin changes, fee, Move calls
        ▼
 a ReeF sheet over the page: [ Close ]  [ Approve ]
        │  the tap
        ▼
 the passkey signs exactly those bytes ──▶ Sui
```

- The app's origin is its identity, and it is shown on every approval.
- An app learns the wallet's address only after the person connects.
- ReeF never frames a page from its own origin, because that page would share the wallet's storage.
- On the phone, the script goes into the page's top frame only, and requests must carry a token
  that frames inside the site don't have.

The sample app is one HTML file: [`apps/web/public/miniapp/hello.html`](apps/web/public/miniapp/hello.html).

## Proof on Sui

### Mainnet

| What | Link |
|---|---|
| The wallet | [intodreef.xyz](https://intodreef.xyz) |
| USDC, the dollar the wallet sends | [`0xdba3…::usdc::USDC`](https://suiscan.xyz/mainnet/coin/0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC) |
| DeepBook v3, where the swap trades | [deepbook.tech](https://deepbook.tech) |

### Testnet (the feed)

| What | Link |
|---|---|
| The feed's Move package (`registry`, `profile`, `post`, `follow`) | [`0x9612f59b…2cff3b`](https://suiscan.xyz/testnet/object/0x9612f59baaf98921f71721f44123af3b7b3ddda2aa834838b9725193102cff3b) |
| `Registry`, the only shared object | [`0xf83289bb…98288c`](https://suiscan.xyz/testnet/object/0xf83289bbbd03c4feca72254b8309c00aa320edbba13fa32552202967f098288c) |
| The publish transaction | [`2smQNw1B…HATQg`](https://suiscan.xyz/testnet/tx/2smQNw1Bt6Ym3swKNbTsEFrkpPxotW6SSk926VmHATQg) |
| A passkey-signed, sponsored transaction through production | [`4pdbF77K…tuN1`](https://suiscan.xyz/testnet/tx/4pdbF77K3Ras5CDWBUDJj9jKDzZMxow5Xt7bBaTVtuN1) |

### Checks anyone can run

These read from the live networks and move nothing:

```bash
pnpm --filter @umbra/indexer wallet:probe mainnet <address>   # balances, and that a dollar send is gasless
pnpm --filter @umbra/indexer passkey:probe mainnet            # a node accepts the app's passkey signatures
pnpm --filter @umbra/indexer swap:probe <address> <amount>    # simulates the app's exact swap, the inviter's part included
pnpm --filter @umbra/indexer invite:probe                     # reads what inviters earned, and tries payouts to them
```

## What is and isn't proven

We would rather say this plainly than have someone find out.

| Area | State |
|---|---|
| Wallet on the web | Live on mainnet, with real passkeys and real money. |
| Money links | Live on mainnet. A real one has been made and collected. |
| Invite links | Live on the web. They count who joins and what inviters earned. Payouts have been built and tried against mainnet, and no real one has been made yet. |
| Add money | Live on the web, through Linq. The owner has added money with it. |
| Cash-out | Live on the web, through Linq. A real one has been sent from the app. |
| Swap | Live on mainnet. Simulated there against wallets of every shape (SUI in coins, in the address balance, in both). |
| Feed on the web | Live on testnet as a preview. The sponsor is on, and a profile has been made with a real passkey. |
| Mini apps | Connect and sign a message work on production. A transaction has been taken as far as the trial run, not approved and sent. |
| Phone app | Android build 0.4.0 has the wallet, the feed, the apps browser and reviews. In no store yet, and tested on few devices. The next build has every screen drawn again, with Add money and money links in it: that is in the code and has been tried on an emulator, and isn't out yet. |
| Quantum-safe key | A preview, on the web and the phone. Not yet proven with a real phone's passkey. |
| Recovery | None yet. A deleted passkey is lost money. A synced passkey (Google Password Manager, iCloud Keychain) survives a lost phone, and a backup passkey is planned. |
| Walrus renewal | The renewal job exists but isn't running in production, so pictures expire after about 53 days. |

Not built: SuiNS names for handles, Seal-gated content, per-post coins, an iOS build, and an
on-chain registry for the app list.

## Repo layout

| Path | What it is |
|---|---|
| [`apps/web`](apps/web) | Next.js 15 web app, on Vercel. Also holds the feed's server (`/api/social`), cash-out, add money, shops, money links, reviews and the mini app host. |
| [`apps/mobile`](apps/mobile) | Expo SDK 54 app: wallet, feed, and the browser for Sui apps. |
| [`packages/move`](packages/move) | The feed's Move contracts, with 16 tests. |
| [`packages/core`](packages/core) | Everything both apps share: the Sui client, transaction builders, passkey, wallet, swap, money links, shops, invites, the rules for naira in and out, apps and reviews. 708 tests. |
| [`packages/ui`](packages/ui) | Design tokens and the Tailwind v4 theme. |
| [`packages/creator-coin`](packages/creator-coin) | A creator-coin template. |
| [`services/indexer`](services/indexer) | The feed's server as a standalone service for local work: events into Postgres, a tRPC API, the sponsor endpoint. 36 tests. |
| [`docs`](docs) | The mini app guide, sponsorship, passkey recovery, and research. |

pnpm workspaces and Turborepo. TypeScript strict throughout.

**SDKs:** `@mysten/sui` 2.39 (gRPC), `@mysten/deepbook-v3` 2.12, `@mysten/walrus` 1.2,
`@mysten/enoki` 1.3, `@mysten/seal` 1.5. Needs Node 22 or later.

## Run it

```bash
pnpm install

# contracts (needs the sui CLI)
pnpm move:build
pnpm move:test

# tests and types
pnpm --filter @umbra/core test
pnpm --filter @umbra/indexer test
pnpm typecheck

# the web app, on :3000
pnpm --filter web dev

# the phone app
pnpm --filter mobile start
```

Copy `.env.example` to `apps/web/.env.local` and fill it in. What matters most:

| Variable | What it does |
|---|---|
| `NEXT_PUBLIC_SUI_NETWORK` | `mainnet` or `testnet`: the network the wallet runs on. |
| `NEXT_PUBLIC_PASSKEY_RP_ID` | The web address passkeys are tied to. Must be set on purpose on mainnet, because a passkey is tied to it for good. |
| `NEXT_PUBLIC_UMBRA_PACKAGE_ID`, `NEXT_PUBLIC_UMBRA_REGISTRY_ID` | The feed's contracts on testnet. |
| `DATABASE_URL` | Postgres, for the feed, reviews, shops, short links, invites and naira orders. **Without a dead or local address here, a local copy talks to whatever database the env file names.** |
| `ENOKI_PRIVATE_API_KEY` or `SPONSOR_SECRET_KEY` | The feed's gas sponsor. Server only. Without one the feed is read-only, and says so. |
| `LINQ_API_KEY` | Cash-out and add money. Server only. `CASHOUT_MODE=mock` and `ONRAMP_MODE=mock` run a rehearsal without it. |
| `INVITE_POT_KEY` | The wallet inviters are paid from. Server only. Without it what they earned is shown, and waits. |

To walk through the passkey screens with no device prompt, paste
[`apps/web/dev/soft-passkey.js`](apps/web/dev/soft-passkey.js) into the console on a local page: a
software passkey answers the browser, and everything else is the app's real code.

## Docs

- [`CLAUDE.md`](CLAUDE.md): the object model, every decision (D-1 to D-33) with its reasons, and the open work.
- [`docs/miniapps.md`](docs/miniapps.md): the mini app protocol, for builders.
- [`docs/claim-links.md`](docs/claim-links.md): how a money link is made, and how to open one without ReeF.
- [`docs/sponsorship.md`](docs/sponsorship.md): how the feed's gas is paid.
- [`docs/passkey-recovery.md`](docs/passkey-recovery.md): the plan for a backup passkey.
- [`DEPLOY.md`](DEPLOY.md): deploying the web app and the server.
- [`apps/mobile/CONTRIBUTING.md`](apps/mobile/CONTRIBUTING.md): working on the phone app.

## Security

- No secret is in this repo. The sponsor key, the Linq key and the database address live only on
  the server.
- The wallet has no custody: keys are passkeys on the person's own device, and cash-out is a
  transfer the wallet signs itself.
- Every server answer that tells the wallet where to send money is checked first: the chain, the
  coin, a real address that isn't the user's own, and an amount within the limit.
- Found a problem? Please open an issue without the details and ask for a private channel.

Made by Divinity Labs.
