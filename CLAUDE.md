# ReeF — CLAUDE.md

> **ReeF** (codename in code: `umbra`). A Sui-native decentralized social superapp.
> Identity, the social graph, content, payments, and messaging are native Sui
> primitives. Target users: mainstream, mobile-first, **Lagos-first** — so
> walletless onboarding and gasless UX are hard product requirements.

**Current phase:** Phase 1 (identity → on-chain graph → storage → indexer → feed).
**Network:** the wallet runs on `NEXT_PUBLIC_SUI_NETWORK` (`mainnet` in
production: real money). The feed (profiles, posts, follows, likes) runs on Sui
**testnet** beside it, as a preview, in every build (D-18). One account does
both: a passkey (D-15). Google sign-in is gone. Trade, predict and messages are
hidden until they are moved to the passkey.
**Status:** contracts published to testnet; `@umbra/core`, the indexer, the web
app and the mobile app are built. See `README.md` for the current status table.

---

## Capability → Sui primitive

| Capability | Primitive / tool |
|---|---|
| Identity (walletless) | zkLogin via **Enoki** (Google → self-custodial address) on the testnet app; a **passkey** on the mainnet wallet (D-15) |
| Gasless tx | **Enoki sponsored transactions** (backend-signed) |
| Handles | app-level registry now; **SuiNS** link reserved (see decision D-3) |
| Profiles / posts / follows | **Sui Move objects** (owned-first for parallelism) |
| Media storage | **Walrus** blobs (epoch-based; renewal logic required) |
| Gated content | **Seal** (Phase 2) |
| DMs / groups | **Messaging SDK** (Phase 3) |
| Creator coins | per-creator `Coin` + **DeepBook v3** (Phase 2) |
| Tips | native **USDC** + Enoki sponsorship (Phase 2) |
| Wallet / cash-out | **gasless stablecoin transfers** (`0x2::balance::send_funds`); naira offramp via Linq (D-13) |
| Feed / discovery | **off-chain indexer → Postgres → tRPC API** |
| AI agents | **Nautilus** TEE + Messaging (Phase 4) |

Durable/valuable state lives on-chain (profiles, follows, posts). High-frequency
low-value actions (likes/reactions) are **off-chain**, aggregated by the indexer
— this is the deliberate avoidance of the state-bloat wall (D-2).

---

## Monorepo layout

```
reef/
├── apps/web/                Next.js 15 web app (Vercel)
├── apps/mobile/             Expo SDK 54 app
├── packages/move/           Sui Move package + tests (published to testnet)
├── packages/creator-coin/   creator-coin template ($SULTAN)
├── packages/core/           Sui client, tx builders, sponsor client, Walrus, DeepBook, schemas
├── packages/ui/             design tokens + Tailwind v4 theme
└── services/indexer/        event poller + tRPC API + sponsor endpoint + faucet
```

Tooling: pnpm workspaces + Turborepo, TypeScript strict everywhere.

---

## Locked SDK versions (verified against npm registry, 2026-11-13)

| Package | Version | Used in |
|---|---|---|
| `@mysten/sui` | 2.39.1 | core (web + mobile + indexer). Needs Node 22+ |
| `@mysten/dapp-kit` | 1.1.17 | web (deprecated upstream; migration plan in D-12) |
| `@mysten/enoki` | 1.3.4 | auth + sponsor |
| `@mysten/walrus` | 1.2.1 | storage |
| `@mysten/seal` | 1.5.4 | chat encryption (messaging peer) |
| `@mysten/suins` | 1.2.1 | handles link |
| `@mysten/deepbook-v3` | 2.12.0 | trade (spot only; the 2.0 break was margin/Pyth) |
| `@mysten/sui-stack-messaging` | 0.0.2 | chat (P3) |
| `@mysten/sui-groups` | 0.0.1 | chat (P3) |
| `@tanstack/react-query` | ^5.90 | web/mobile data |

Toolchain present: Sui CLI **1.60.0**, Node **24** (22+ required), pnpm **10.20**.

> Note: `@mysten/sui` is on the **2.x** line and `@mysten/dapp-kit` on **1.x** —
> several older reference apps in `C:\Users\HP\Documents\sui\*` pin 1.x/0.x. We
> target the current majors. Verify APIs against the 2.x docs before importing.

---

## On-chain object model & decisions

### D-1 — Owned-object-first

`Profile`, `Post`, and `FollowSet` are **owned objects** held by the acting user.
Owned-object transactions skip consensus and execute in parallel, so two users
posting (or following) never contend. The only **shared** object is `Registry`,
and it is touched on just two cold paths: profile creation and handle change.

| Object | Ownership | Why |
|---|---|---|
| `Registry` | shared | Global invariants need a single point of truth: one profile/address, unique handles. Low write frequency, so serialization is cheap. |
| `Profile` | owned by user | Only the user edits their profile → parallel. |
| `Post` | owned by author | Posting touches no shared state → fully parallel. **Owned + editable/deletable** (D-7): `edit_post`/`delete_post`, author-gated, emit `PostEdited`/`PostDeleted`. |
| `FollowSet` | owned by follower | Each user mutates only their own follow set → parallel. Edges are dynamic fields keyed by followee for O(1) dup-detection. |

The hot paths (`create_post`, `follow`, `unfollow`) **never read or write a
shared object** (not even `Registry` or the followee's profile) — that is what
keeps them parallel. Validation that a followee exists is left to the indexer.

### D-2 — Reactions are off-chain

Likes/reposts are **not** modeled on-chain. One object per reaction is the exact
state-bloat that forces app-chains. Instead: clients sign reaction messages
off-chain, the indexer verifies the signature and aggregates counts. The Post
`post_id` is stable, so reactions **could** be settled on-chain later without
migrating posts.

### D-3 — Handles: free auto-minted SuiNS leaf-subname under an app parent *(decided)*

Every user gets a real SuiNS name from day one **for free**: an app-owned parent
name `umbra.sui` mints each user a **leaf subname** `<handle>.umbra.sui` pointing
at their zkLogin address. Leaf subnames are the right tool — the parent owner
creates/controls them, the user owns nothing and pays nothing, and the backend
(holder of the parent name) sponsors creation.

Our shared `Registry` still owns the fast invariants (one profile/address; label
uniqueness + quick reverse lookup); SuiNS enforces global subname uniqueness
on-chain as a backstop. `Profile.handle` = the label (`alice`);
`Profile.suins_name` = the full subname (`alice.umbra.sui`), recorded at creation.

**Onboarding is two transactions** (both gasless to the user):
1. **Backend-signed tx** — backend owns the `umbra.sui` parent `SuinsRegistration`
   and creates the leaf subname `<handle>.umbra.sui` → user address. (Must be a
   separate tx: the parent NFT is owned by the backend, so it can't be referenced
   inside a user-signed PTB.)
2. **User sponsored PTB** — `create_profile(... suins_name: "alice.umbra.sui")` +
   `create_follow_set()`.

> TODO before wiring `@umbra/core`: verify the `@mysten/suins` 1.2.1 leaf-subname
> creation API and the testnet parent-name registration flow, and register/fund
> the `umbra.sui` (or chosen) parent name on testnet. Fallback if leaf subnames
> are impractical on testnet: app-registry handle only, link SuiNS later via
> `set_suins_name`.

### Move module interfaces (Phase 1)

`registry` (shared `Registry`):
- `register(reg, handle, owner, profile_id)` — `public(package)`; aborts on dup handle/profile.
- `change_handle(reg, old, new, owner)` — `public(package)`.
- views: `has_profile`, `handle_taken`, `profile_of`.

`profile` (owned `Profile { owner, handle, display_name, bio, avatar_blob_id, suins_name, created_at_ms, updated_at_ms }`):
- `create_profile(reg, handle, display_name, bio, avatar_blob_id: Option, suins_name: Option, clock, ctx)`
- `update_profile(profile, display_name, bio, avatar_blob_id, clock, ctx)`
- `change_handle(reg, profile, new_handle, clock, ctx)`
- `set_suins_name(profile, suins_name, clock, ctx)`
- Events: `ProfileCreated` (incl. `suins_name`), `ProfileUpdated`. Handles normalized to `[a-z0-9_]`, 3–20 chars.

`post` (owned `Post { author, text, media: vector<String>, reply_to: Option<ID>, created_at_ms, updated_at_ms }`):
- `create_post(text, media: vector<vector<u8>>, reply_to: Option<ID>, clock, ctx)` — text ≤560, media ≤4, non-empty.
- `edit_post(post, text, media, clock, ctx)` — author-gated; preserves `created_at_ms` + reply linkage.
- `delete_post(post, ctx)`
- Events: `PostCreated`, `PostEdited`, `PostDeleted`.

`follow` (owned `FollowSet { owner, following_count }` + dynamic-field edges):
- `create_follow_set(ctx)` — once at onboarding (same PTB as `create_profile`).
- `follow(set, followee, clock, ctx)` / `unfollow(set, followee, ctx)` — dup/self-follow guarded.
- Events: `Followed`, `Unfollowed`.

All entry points are `public fun` (not `entry`) so they compose freely inside
PTBs — required for batching onboarding and for Enoki sponsorship.

---

## Enoki sponsored-transaction flow (plan — for review)

Goal: user signs in with Google, never sees a wallet prompt, never pays gas.

```
┌── client (web dapp-kit / mobile @mysten/sui) ───────────────┐
│ 1. zkLogin via Enoki (Google OAuth) → user's Sui address    │
│ 2. build PTB (e.g. create_profile + create_follow_set)      │
│ 3. tx.build({ onlyTransactionKind: true }) → kindBytes      │
└───────────────┬─────────────────────────────────────────────┘
                │ POST { transactionKindBytes, sender } 
                ▼
┌── sponsor endpoint (services/indexer, server-only key) ─────┐
│ 4. Enoki createSponsoredTransaction(kindBytes, sender,      │
│    network) → { bytes, digest } (Enoki funds + signs gas)   │
└───────────────┬─────────────────────────────────────────────┘
                │ { bytes, digest }
                ▼
┌── client ──────────────────────────────────────────────────┐
│ 5. user signs `bytes` with zkLogin (their key, gasless)     │
└───────────────┬─────────────────────────────────────────────┘
                │ POST { digest, signature }
                ▼
┌── sponsor endpoint ────────────────────────────────────────┐
│ 6. Enoki executeSponsoredTransaction(digest, signature)     │
│    → executed on-chain; return effects                      │
└─────────────────────────────────────────────────────────────┘
```

- `ENOKI_PRIVATE_API_KEY` lives **only** on the server (sponsor endpoint). The
  client uses the public key for zkLogin.
- The sponsor endpoint co-locates in `services/indexer` for Phase 1 (one service
  to run); it can be split into its own route/service later with no client change.
- Exact API surface (`@mysten/enoki` 1.1.1: `EnokiClient`, `createSponsoredTransaction`,
  etc.) to be confirmed against docs.enoki.mystenlabs.com before wiring `@umbra/core/auth`.

---

## Indexer API choice — **tRPC** (decided)

tRPC over REST: end-to-end TypeScript types across the monorepo (the indexer and
both apps share `@umbra/core` Zod schemas), zero codegen, and the feed/profile/
graph procedures stay type-safe into the React Query layer we already use. REST
would need a separate schema/codegen step for the same safety. ORM: **Prisma**
(mature migrations + Postgres). Endpoints: `feed`, `profile(handle)`, `post(id)`,
`followers/following`, `reactions` (verify + aggregate signed messages).

---

## How to run / verify

```bash
# Move contracts (works today)
pnpm move:build
pnpm move:test          # 16 tests, all passing
pnpm move:publish       # testnet; needs a funded sui client (see below)

# Monorepo (shells only until apps are built)
pnpm install
```

Publish prereqs (the local `~/.sui/sui_config/client.yaml` is currently empty/
corrupt — recreate it):
```bash
sui client new-env --alias testnet --rpc https://fullnode.testnet.sui.io:443
sui client switch --env testnet
sui client new-address ed25519        # then fund at https://faucet.sui.io
```

---

## Decisions log

- **D-1** Owned-object-first; `Registry` the only shared object. Hot paths touch no shared state.
- **D-2** Reactions off-chain, indexer-aggregated; stable `post_id` keeps on-chain settlement open.
- **D-3** Handles = free auto-minted SuiNS **leaf-subname** `<handle>.umbra.sui` under an app-owned parent, recorded on `Profile.suins_name`. Onboarding is 2 gasless txs (backend mints subname; user PTB creates profile+follow set). *Decided.*
- **D-4** Indexer API = tRPC + Prisma + Postgres.
- **D-5** Framework dep: no pinned git `framework/testnet` rev (it outran CLI 1.60 and broke the build); rely on the CLI's bundled system packages.
- **D-6** Sponsor endpoint co-located in `services/indexer` for Phase 1.
- **D-7** Posts are owned + **editable/deletable** (`edit_post`/`delete_post`), not frozen. *Decided.*
- **D-8** `@mysten/sui` v2 API notes (verified): RPC client is `SuiJsonRpcClient` from `@mysten/sui/jsonRpc` (`new SuiJsonRpcClient({ url, network })`); `@mysten/sui/client` exports the `ClientWithCoreApi` interface; sig verify via `@mysten/sui/verify`. Core uses extensionless imports (moduleResolution: Bundler).
- **D-9** Indexer ingests via `queryEvents` polling per MoveModule with a persisted cursor (not raw checkpoint streaming) — simpler + resumable for Phase 1; swappable later.
- **D-11** (2026-11) Sui shut JSON-RPC off on public endpoints (Mysten Aug 2026, publicnode Oct 2026). `createSuiClient` now returns `SuiGrpcClient` (`@mysten/sui/grpc`, gRPC-web to `fullnode.<net>.sui.io:443`); code uses the core API (`listOwnedObjects`, `getBalance().balance.balance`, `simulateTransaction` instead of devInspect). The indexer ingests events over **GraphQL** (gRPC has no event query); GraphQL cursors are stored tagged `eventSeq="gql"`, and an untagged legacy cursor triggers a safe full replay. Web: dapp-kit 1.x gets the gRPC client via `createClient`; read it with `useChainClient()` (`apps/web/lib/sui-client.ts`). Supersedes the RPC parts of D-8/D-9.
- **D-10** `@umbra/core` split entrypoints: client-safe `@umbra/core` vs server-only `@umbra/core/server` (Enoki private key), so the key can't be bundled into apps.
- **D-12** (2026-11, #18) **`@mysten/dapp-kit` → `@mysten/dapp-kit-react`: migrate, but as its own change.** npm marks dapp-kit 1.x deprecated ("only supports the deprecated Sui JSON-RPC API and will not receive further updates"), so web should move. It is not a hook rename, for three reasons:
  1. `useWallets()` returns `UiWallet` handles (`@wallet-standard/ui`), not raw wallet-standard wallets. `isEnokiWallet()` and Enoki's `getSession(wallet)` take the raw wallet, so they need `getWalletFeature` from `@wallet-standard/ui-features` (add it as a direct dep) or a `features.includes("enoki:getMetadata")` check.
  2. `dAppKit.signTransaction` / `signPersonalMessage` take an optional `account` but sign through the *connected* wallet. ReeF's rule is that the zkLogin wallet signs even while a linked Slush wallet is connected (`lib/gasless.ts`), so keep calling the Enoki wallet's feature directly, via `getWalletFeature(enokiUiWallet, "sui:signTransaction")`.
  3. Enoki 1.3 ships `enokiWalletsInitializer` for `createDAppKit({ walletInitializers })`, but the Google `redirectUrl` uses `window.location.origin`, which doesn't exist when Next renders on the server. Keep registering Enoki wallets in a client-only effect (`registerEnokiWallets({ client: useCurrentClient(), network: useCurrentNetwork() })`), or create the kit lazily on the client.

  Mapping: `useSuiClient` → `useCurrentClient` (this removes the `useChainClient()` cast), `useSuiClientContext` → `useCurrentClient` + `useCurrentNetwork`, `useConnectWallet`/`useDisconnectWallet`/`useSignPersonalMessage` → `useDAppKit().connectWallet/disconnectWallet/signPersonalMessage` (wrap in `useMutation` where `isPending` is shown), `useCurrentWallet().currentWallet` → `useCurrentWallet()`. Add the `Register` module augmentation for typed hooks. Touches 11 files in `apps/web`. **Gate:** test Google sign-in, onboarding, likes, and link/unlink of a Slush wallet on the production URL before merging, since none of that can be tested on preview or localhost.
- **D-13** (2026-11) **On mainnet the app is the wallet alone, and stablecoin sends are gasless.** The owner wants production on mainnet showing only the wallet (with cash-out), and everything else kept testnet-only and hidden until it is ready. `NEXT_PUBLIC_SUI_NETWORK` is the one switch: `testnet` is the full app on test money; `mainnet` is the wallet only (`WALLET_ONLY` in `apps/web/lib/config.ts`). In that mode `apps/web/middleware.ts` sends every page that isn't on its short allowlist to `/wallet`, the nav is Wallet + Settings, the home page is a wallet landing, and nothing calls the (testnet) indexer. A zkLogin or passkey address is the same on both networks, so it is the same account. On testnet the wallet is opt-in (`NEXT_PUBLIC_WALLET_NETWORK=testnet`). Never show a mainnet wallet next to testnet features: real money and test money must not share a screen.
  - `@umbra/core`'s `wallet` namespace holds the coin list (mainnet USDC + USDSUI + SUI; testnet Circle test USDC + SUI), exact bigint amount math and `buildSendTx`.
  - USDC and USDSUI are sent with `0x2::balance::send_funds` alone. Sui runs that shape with gas price 0 ("gasless stablecoin transfers": mainnet since May 2026, also on testnet), so users need no SUI and there is no sponsor. The SDK detects it when the tx is built with a gRPC client. Minimum 0.01; the recipient is credited in its **address balance**, not a new `Coin` object. SUI is sent the ordinary way and pays its own gas.
  - The wallet always runs on the app's own network, so there is one account and one sign-in: a passkey on the wallet-only app (D-15), Google on the full testnet app.
  - The send flow builds and dry-runs first, shows that result for review, then signs exactly those bytes.
  - **History** ("Activity" on the wallet home) is read from Sui's public GraphQL service by `/api/activity` (`activity` in `@umbra/core`): the last 20 transactions that touched the address, turned into Received / Sent / Swapped lines from their balance changes. gRPC can't list an address's transactions, and the indexer is testnet. Display only; fee-only transactions are left out.
  - The wallet-only app has a dark mode (`.dark` on `<html>`, set before paint from `reef:theme` or the device's setting; `apps/web/lib/theme.ts`). The full testnet app is not switched.
  - Live check, read-only: `pnpm --filter @umbra/indexer wallet:probe <mainnet|testnet> <address>`.
- **D-14** (2026-11) **Naira cash-out runs in the web app, through Linq, without custody.** Linq's B2B offramp API takes USDC/USDSUI on Sui and pays a Nigerian bank account. It is mainnet only and has no sandbox.
  - **Where it runs:** Next route handlers in `apps/web` (`/api/cashout`, `/api/webhooks/linq`), not the indexer, so cash-out doesn't depend on the indexer host. They are thin: the rules are `createCashoutService` in `@umbra/core/server` (`packages/core/src/cashout`), with Linq, the store and signature verification injected, so the whole flow is unit-tested.
  - **No custody.** The server asks Linq for an order; the wallet then sends the dollars (a gasless transfer, D-13) straight to that order's one-time deposit address. `manualDeposit: true` is hard-coded in the Linq client: users hold their own keys, so the payout must follow what really arrived.
  - **Auth without a login:** the wallet proves who it is by signing a personal message, verified on the wallet's network. Either each request carries its own signature (`cashout.canonicalCashoutBytes`), or the wallet signs once to open a 30-minute **session** (`cashout.canonicalCashoutSessionBytes`) and sends that with every request. The web app uses a session, because a passkey shows a prompt for every signature: one cash-out is then two prompts (the session, and the transfer) instead of five or more. A session only opens this API for its own wallet; money moves by a transaction signed separately. Every request must still be fresh within 5 minutes, and an order can be read or changed only by the address that made it. **The one request that needs no proof is the bank-account lookup**: the name on an account says nothing about a wallet, and a passkey prompt just to check an account number was friction with nothing behind it (the owner's first complaint on trying it). It is throttled instead: 10 a minute per wallet named, 20 per caller address, 60 for everyone, counted in the instance's memory, with found names kept for 10 minutes so checking and then ordering asks Linq once.
  - **Linq's answers are checked** before the app is told where to send: chain, coin type, a real Sui address that isn't the user's own, an amount within the limit, numbers that add up. The account name comes from our own bank lookup, never from the client. Linq sends the bank's name EMPTY for some banks (OPay, 2026-11-20), so that field is optional and filled from our own bank list. A Linq answer that can't be read is reported as "couldn't check right now" and logged, never as "account not found": only Linq's own 4xx means that.
  - **Order ids are chosen by the client** and double as Linq's idempotency key, so a retry can't create a second order. 3 orders per 10 minutes and 20 a day per wallet; $1 to $500 per order by default.
  - **Status** comes from polling Linq when the app asks; Linq's webhook (HMAC-verified on the raw body) only speeds it up, since Linq sends each event once. A status only moves forward and `paid` is final.
  - **Storage:** one Postgres table, `CashoutOrder`, plain SQL over Neon's HTTP driver; the full account number is never stored. The table is also in the Prisma schema so `db push` keeps it, and the SQL is tested against a real in-process Postgres (PGlite).
  - **Rehearsal mode** (`CASHOUT_MODE=mock`) replaces Linq with a stand-in so the flow can be run with test USDC. `pnpm --filter @umbra/indexer cashout:smoke <url> [webhook secret]` drives a rehearsal deployment end to end. On mainnet a rehearsal moves real dollars to the rehearsal address, so it runs only for the wallets named in `CASHOUT_MOCK_ALLOWED_OWNERS`.
- **D-15** (2026-11) **On the mainnet wallet the account is a passkey.** Enoki's mainnet access is a paid plan, so the wallet-only app has no Google sign-in and no Enoki at all (owner's decision, 2026-11-20). The passkey's secp256r1 public key gives the Sui address and the passkey signs every transaction (SIP-9; `passkey_auth` is on for mainnet). There is no server account, and what the browser remembers (public key + credential id) is not secret. The rules are `passkey` in `@umbra/core` (unit-tested with a software authenticator); the WebAuthn calls are `apps/web/lib/passkey.ts`.
  - **Making a wallet is two taps.** The first creates the passkey. The second signs a fixed check message, and the app asks a Sui node (`SignatureVerificationService.VerifySignature`) whether that signature belongs to the new address. Only then is the wallet remembered and its address shown. A browser or password manager that hands back a key it can't sign with is caught before any money is sent there.
  - **Opening a wallet again is two taps too**, with nothing stored anywhere. A passkey never gives its public key out again, so it is worked back from signatures: one signature fits two possible keys, a second from the same passkey leaves one. The second prompt is held to the passkey picked in the first. Signing out only makes the browser forget the wallet.
  - **Every signature is a prompt, and a prompt must follow a tap** (Safari enforces it). So each prompt has its own button, nothing signs from an effect or a timer, and cash-out signs once per session (D-14).
  - **A passkey is tied to its web address for good** (the WebAuthn RP ID). On mainnet `NEXT_PUBLIC_PASSKEY_RP_ID` must be set on purpose or no wallet can be made, so a wallet is never bound to a preview URL. Moving to another domain later means either keeping the old address alive or serving `/.well-known/webauthn` from it (Related Origin Requests), so choose the address before real users arrive (#9).
  - **No recovery yet.** If the passkey is deleted the money can't be reached; a synced passkey (Google Password Manager, iCloud Keychain) survives a lost phone. A second passkey through `address_alias` (as #10 does for Google accounts) is the planned backup.
  - `NEXT_PUBLIC_WALLET_ONLY=1` shows the wallet-only app on testnet, to try all of this with test money.
  - To walk through the passkey screens without a device prompt (or from a script), paste `apps/web/dev/soft-passkey.js` into the console on a local dev page: a software passkey answers `navigator.credentials`, and everything else is the app's real code.
  - Live check, read-only: `pnpm --filter @umbra/indexer passkey:probe <mainnet|testnet>` (a node accepts the app's passkey signatures and refuses wrong ones). A passkey-signed transaction really executing is covered on testnet by `sponsor:smoke`.
- **D-16** (2026-11) **The wallet swaps SUI for USDC on DeepBook, and counts SUI in its total.** People get paid in SUI, but the wallet is about dollars and cash-out only takes dollars.
  - The swap trades straight against DeepBook v3's public SUI/USDC pool, with no account with anyone. (ReeF takes no fee. What goes to an inviter is D-33.) Mainnet only (the testnet DeepBook trades its own test dollar, not the wallet's test USDC). The rules are `swap` in `@umbra/core` (`packages/core/src/wallet/swap.ts`).
  - Measured on mainnet 2026-11-20: the pool sells SUI in steps of 0.1 with a 1 SUI minimum, and takes a 0.025% fee out of the SUI going in, so no DEEP is needed. The wallet therefore hands over the typed quantity plus that fee (`offerFor`), and keeps 0.05 SUI back as the gas budget (`SWAP_FEE_RESERVE`; the SDK's own default budget of 0.25 SUI is more than a small wallet holds).
  - Same flow as sending: quote, build, dry-run, show that result, sign exactly those bytes. The least the swap may pay out (the quote less 1%) is inside the signed transaction.
  - **A swap under the pool's minimum "succeeds" and does nothing, and the pool skips its own minimum-out check when that happens.** So `buildSwapTx` enforces the minimum itself: it takes `minOut` out of the bought coin and puts it back, which aborts if the coin holds less. It also merges unsold SUI back into the gas coin and destroys the empty DEEP coin, so a swap leaves one new object, the USDC.
  - The total adds SUI at its market price (`wallet.walletValue`). The price is the mid of the same order book, read by `/api/prices` on the server (CDN-cached for 30 seconds), so a phone doesn't download the DeepBook SDK to see a balance; the swap screen is loaded on demand for the same reason. A book whose two sides are more than 2% apart gives no price, and the page then says SUI isn't counted. The price is for display only: no amount that moves money is worked out from it. (Pyth's public Hermes API has needed a key since 2026, which is why it isn't the source.)
  - The swap screen is laid out the way swap screens usually are: what you give on top with 25% / 50% / Max, an arrow, what you get underneath, estimated from the market as you type. A percent button fills in that share of the balance in whole steps (`swap.swapShare`) and is off when the share is under the pool's minimum, so a wallet with 1.5 SUI can only use Max.
  - **A swap is built against the wallet's SUI at that instant.** Checked on mainnet 2026-11-20 by simulating the app's swap for other people's wallets: SUI in many coin objects, SUI only in the address balance, and SUI split across both all swap their maximum. When the wallet has an address balance, the fee payment the node picks reserves all of it, down to the last unit. So a wallet that spends between build and execution is refused ("Invalid withdraw reservation: Insufficient address balance"): trading bots hit this every few tries, a person with one phone does not. The screen then says the balance changed and to try again, not that there isn't enough. A wallet with more than 256 SUI coin objects can't be built at all ("maximum number of gas payment objects is 256").
  - **The arrow turns the swap round: USDC for SUI** (2026-12-07; the owner took the arrow that didn't do anything for a bug). Same pool, same flow, `side: "buy"` on the market (`swap.flipMarket`). The pool still deals in whole steps of SUI, so it spends as much of the dollars typed as buys whole steps (at least 1 SUI) and hands the rest back as a USDC coin; what was really spent is read from the dry run. The network fee is still SUI and can't come out of the SUI being bought, so the wallet must already hold `SWAP_FEE_RESERVE` (0.05 SUI): a wallet with dollars and no SUI at all can't use it (that would need a sponsor). Simulated on mainnet with a large holder's wallet; not yet signed by a real passkey, and not simulated for a wallet whose SUI or USDC is only in its address balance.
  - Live check, read-only: `pnpm --filter @umbra/indexer swap:probe [address] [SUI amount] [USDC amount]` simulates the app's exact swap on mainnet, both ways.
- **D-17** (2026-11) **Scanning a code only fills in "To", and an app update is a new file to download.**
  - Send has a QR scanner on web (`components/qr-scanner.tsx`, jsQR, frames read in the browser) and phone (`expo-camera`). What a code may put in "To" is one rule, `wallet.recipientFromScan`: a full Sui address or a `.sui` name, taken out of a `sui:` link if there is one. Never an amount, and a code for another network is refused. The address is still reviewed before signing.
  - Receive is a page of its own on both apps, with the bare address as the QR code.
  - Anything that is loading shows a skeleton (`components/skeleton.tsx` in each app); a button busy with what was just tapped keeps its spinner.
  - **About** (Profile > About). The phone app isn't in a store, so the web lists the newest build in `apps/web/lib/app-release.json` (served at `/api/app-release`); the app compares that `build` with its own Android version code and offers "Install update", which opens the download. Putting out a build: `eas build --profile wallet` (the profile auto-increments the version code), then set `build`, `url`, `version` and `notes` in that file and deploy the web. Bump `version` in `apps/mobile/app.json` when native modules change. The web's About compares the build it was loaded with to `/api/version` and offers a reload.
  - On the phone a new passkey's public key is read three ways (ready-made, from the attestation, from the authenticator data), because password managers differ, and an error the app doesn't know is shown with what the phone said.
- **D-18** (2026-11-30) **The feed runs on testnet beside the mainnet wallet, signed by the same passkey, with its server inside the web app.** The owner's decision; it replaces D-13's "never show a mainnet wallet next to testnet features" with a narrower rule: **nothing on the feed's side may show a balance or move a coin.** Tips, creator coins, trade and predict stay off until they can run on mainnet.
  - **Modes** (`apps/web/lib/mode.ts`): `FEED` is on unless `NEXT_PUBLIC_FEED=0` (then `WALLET_ONLY`, the wallet alone). `SOCIAL_EXTRAS` (`NEXT_PUBLIC_SOCIAL_EXTRAS=1`) shows trade, predict and messages, which still sign with the Google account that no longer exists, so leave it off. `middleware.ts` is an allowlist: wallet pages, feed pages, everything else to `/wallet`.
  - **The wallet is home** (`/` sends a signed-in person to `/wallet`); the feed is the tab beside it at `/feed`. Signed out, `/` is the landing page (`components/landing.tsx`): it describes the wallet and the feed as they are, with the passkey sign-in in the hero. The only price on it is the live naira rate from `/api/cashout`; when that can't be read it says NAIRA instead, never an old or made-up number. Its sample screens and post are labelled as examples. The feed, and the page where a name is picked, carry a note that posts may be reset and that the wallet is separate (`FeedPreviewNote`); the feed's other pages say "Preview · Sui testnet".
  - **One account.** `SIGN_IN` is always `passkey`; `useSocialAccount()` is the passkey wallet. A passkey gives the same address on testnet and mainnet. Profiles made with Google before this belong to addresses nobody can sign for any more.
  - **Signing** (`apps/web/lib/gasless.ts`). Posting, following and profile edits: the sponsor pays gas, the passkey signs the sponsored bytes, one prompt each, on the feed's own testnet client (`lib/social-client.ts`, never the wallet's). Likes, reposts and bookmarks: the passkey signs once to grant a key kept in the browser 29 days of reacting (a day less than the server takes, for clocks that differ; `ReactionSession` in core; `verifyReaction` in the indexer checks grant, expiry and the device key's signature). That key is not the account's: it can't post, follow or move money. The first like on a browser asks from the press itself, whether or not the post's numbers have loaded; until they have, a press means on. No other prompt opens once the page it was asked for on has been left (`Left`, `useLeft` in `lib/here.ts`): over the wallet it would look like money.
  - **The server** is the indexer's own Hono app mounted at `/api/social` (`apps/web/app/api/social/[[...path]]/route.ts`, `createServer(env, { basePath })`), so there is no separate host to find suspended (#6). There is no background poller there: a tRPC read first catches the database up with the chain (`pollOnce`, at most every 4 seconds, waiting at most 2.5). It uses the web's `DATABASE_URL` (the same Neon database) and needs `ENOKI_PRIVATE_API_KEY` or `SPONSOR_SECRET_KEY` in Vercel; without one `/api/social/health` says `sponsor: null` and the feed is read-only, which the screens say. `NEXT_PUBLIC_INDEXER_URL` and `NEXT_PUBLIC_SPONSOR_API_URL` are no longer read (`NEXT_PUBLIC_SOCIAL_API_URL` overrides the default `/api/social`). `services/indexer` still runs standalone for local work.
  - Not done: SuiNS names for handles, Walrus renewal from Vercel, and moving messages/trade/predict to the passkey.
- **D-19** (2026-12-03) **Mini apps are an open protocol: a manifest, window messages, and ReeF as the wallet.** The owner's direction: ReeF is the Sui super app (it takes in ATLANTIS, the owner's dApp discovery project; the public name is "ReeF (ex ATLANTIS)"), and other people's apps run inside it the way Farcaster mini apps do, by a published protocol rather than a private list. The spec builders read is `docs/miniapps.md`; keep it, the SDK and the host in step.
  - **Manifest:** `/.well-known/reef-miniapp.json` on the app's own site (`lib/miniapp.ts` checks it). One app per origin; the origin is the app's identity and is shown on every approval. `/api/miniapp/manifest` fetches it server-side, narrowly: https, a public host name, no redirects, 5 seconds, 64 KB.
  - **SDK:** `apps/web/public/miniapp/sdk.js`, hand-written with no dependencies and no build step, served to other sites (CORS header in `next.config.ts`). It wraps the messages and registers ReeF through the Wallet Standard, so a dapp-kit app needs no ReeF-specific code. It answers only a host origin it trusts (`https://intodreef.xyz`, or local to local).
  - **Host:** `components/miniapp-host.tsx` at `/apps/run?app=<origin>`. It listens only to the frame it opened, and only while that frame is on the manifest's origin. An app learns the address only after the user connects (remembered per wallet and app in the browser). **Nothing is signed without a tap on a ReeF button**: a transaction is built for the user's address, tried out on the network, shown as coin changes plus the fee and the Move calls, and exactly those bytes are signed by the passkey. A transaction naming another sender or gas owner is refused, as is one for a network the manifest doesn't list. One request at a time.
  - **ReeF's own confirmations are not for apps.** Showing who you are to ReeF's server is a signed message with a line that starts with `reef:` (`umbra:` in the older ones). An app that got one signed could act as the person, so both hosts refuse to sign any (`apps.isReefMessage`).
  - **ReeF never frames a page from its own origin**: it would share the wallet's browser storage. That is why the sample app ("Hello ReeF", `public/miniapp/hello.html`) is listed at the deployment's other address, `reef-web-one.vercel.app`. Don't remove that domain from the Vercel project without moving the sample.
  - **The list** on `/apps` is `apps/web/lib/miniapps.json` (a pull request to be listed); any app opens by its address without being listed. The ATLANTIS on-chain registry is meant to replace the file.
  - The sheet's coin list can't show everything a transaction does (objects that aren't coins), and it says so. Mini apps run on the network the request names, so a mainnet request moves real money.
  - Checked with the dev software passkey (D-15): handshake, the wallet appearing to the app, refusal before connecting, connect, reject, signing a message. A transaction was only taken as far as the trial run (the test wallet had no gas); approve-and-send has not been run.
  - **Sponsored transactions** (2026-12-03): when the gas owner isn't the user, the request must arrive complete (payment, budget, price) and only through `signTransaction`; ReeF signs the sponsor's exact bytes and the app sends them. The sheet says the app pays the fee. Not run against a real sponsor yet.
  - **Chains:** the host tells the SDK the manifest's networks, and the wallet account lists them in that order, because dapp-kit signs for the account's first chain when it isn't told one.
  - The owner's real passkey on production has connected and signed a message through the sample (2026-12-03).
  - Not done: the on-chain registry, opening an app from a post.
  - **ATLANTIS is not a mini app** (the owner, 2026-12-03, after it was wrongly wired up as one and undone). Its features, dApp discovery with reviews from wallets that used the app, are to be built into ReeF itself as part of Apps.
  - **How apps look** (the owner's reference is Farcaster's web app): an icon grid (`components/miniapp-grid.tsx`; "Your apps" at the foot of the feed's coloured side on a wide screen, and on `/apps`), and an app opens in a panel docked on the right of a wide screen, full screen on a phone (`components/miniapp-panel.tsx`, mounted once in `app/providers.tsx`). The panel belongs to no page: it stays open, or minimised and still running, while the person moves around. `/apps/run?app=` remains as a full-page link to one app.
- **D-20** (2026-12-03) **Apps is also a directory with reviews: ATLANTIS's discovery, built into ReeF, with nothing registered on-chain.** ATLANTIS made every app be registered in its contract before it could be reviewed, because reviews were stored inside each app's on-chain entry. ReeF doesn't: an app is named by something it already has, and a review is a signed message the server keeps, the way likes are (D-2).
  - **App ids** (`apps` in `@umbra/core`, `packages/core/src/apps`): `web:<host>` for a mini app, `llama:<slug>` for a directory listing.
  - **The directory** is DefiLlama's public protocol list cut down to the apps on Sui (exchanges left out), biggest first, read by `/api/apps/directory` at most once an hour per server instance and kept by the CDN. A listed app opens its own site in a new tab; `/apps/app?id=` is its page. Listing isn't endorsement, and the page says so.
  - **A review** is 1 to 5 stars and up to 500 characters, signed by the reviewer's passkey over `apps.canonicalReviewBytes` (one prompt, on the Post button). One per wallet per app; writing again replaces it, and a signed message older than the wallet's last change is refused, so nothing can be replayed. 30 a day per wallet. `/api/apps/reviews`; the rules are `createAppReviewService` in `@umbra/core/server`.
  - **"Used this app" is read from the chain**, never claimed: when a review is written the server asks Sui's GraphQL service whether that address ever sent a transaction calling the app's contracts, every version of each package (20 lookups a request; the service refuses more than 21). Only apps in `apps.KNOWN_PACKAGES` can earn it: Suilend, Cetus CLMM, Bluefin Spot, Scallop Lend and DeepBook v3, each package read from mainnet and matched by its modules. Any other app never shows the badge. Mini apps can't earn it yet (a manifest doesn't name contracts).
  - **Storage:** one Postgres table, `AppReview`, plain SQL over Neon's HTTP driver like cash-out, created by the server if it isn't there; also in the Prisma schema so `db push` keeps it.
  - **Opening a listed app** (2026-12-03, the owner's call: frame them on the web for now, and he asks the apps to add ReeF). A listed app isn't a mini app: its site hasn't added the ReeF script, so ReeF's wallet isn't in it. `/api/apps/frame` reads the site's headers (`apps.canBeFramed`); if it allows a frame, "Open here" shows it in the same docked panel as a plain frame with no message bridge, under a line saying the ReeF wallet isn't connected. Most big apps forbid frames (NAVI, Cetus, Bluefin, Scallop, Aftermath) and only get "Open site". An app becomes a real mini app by adding the script and allowing `https://intodreef.xyz` in `frame-ancestors`.
  - Checked locally with the dev software passkey: write, change, a forged signature refused. The chain lookup was run against mainnet (true for a Suilend user, false for a wallet that never used it).
  - Not done: contracts for more apps, comments and "helpful" votes, apps that aren't on DefiLlama (games, NFT, social).
- **D-21** (2026-12-03) **The phone app is a browser for Sui apps, with ReeF as the wallet in every page.** On the web an app must add ReeF's script itself and allow a frame, and most big apps forbid frames. A native app needs neither: it shows the site in its own web view and puts the script in.
  - **One SDK.** `apps/web/public/miniapp/sdk.js` has a second transport: when the page was handed `window.__REEF_NATIVE__` (a token) and has `ReactNativeWebView`, it talks over the web view's bridge instead of to a parent frame, and takes replies through `window.__reefNativeReceive`, which the page's own scripts can't replace. The phone app carries a copy of the file as a string (`apps/mobile/lib/reef-sdk-source.ts`, written by `pnpm --filter mobile sdk:sync`; `pnpm --filter mobile typecheck` fails if it is out of date). **Change sdk.js, then run sdk:sync.**
  - **The browser** is `apps/mobile/app/browser.tsx` (`react-native-webview`). The script goes into the page's top frame only, and requests must carry that screen's token, so a frame inside a site can't ask the wallet for anything. The site is whatever the top address is (https only), never what a message says. A reply goes only to the site that asked; moving to another site drops the request. Connections are remembered per wallet and site on the phone.
  - **A site gets the page and nothing else of the phone** (2026-12-27). A link that isn't https is never followed: `tel:`, `intent:`, a shop's address or our own `umbra://` do nothing, and an `http://` one asks first and opens in the phone's browser. The app holds the camera permission to scan codes, and the web view would have passed it on to any site without asking, so `patches/react-native-webview@13.15.0.patch` refuses camera and microphone, and the app no longer asks for the microphone at all (`android.blockedPermissions`). **Updating `react-native-webview` needs the patch carried over.** pnpm 9 and 10 write a patch's checksum differently, so the build names its pnpm (`eas.json`).
  - **The same rules as the web host**, from the same code: `apps.prepareAppTransaction` in `@umbra/core` builds the transaction for the user's address, tries it out, and returns what it changes and the exact bytes to sign. The approval sheet is a ReeF sheet over the page; one request at a time; the phone signs only for the wallet's own network.
  - **Apps** on the phone (`apps/mobile/app/apps.tsx`, a fourth tab in the wallet's bar) is the web's directory and ratings read from `/api/apps/*`, plus a box that opens any https site.
  - Checked: the injected script in a real page (headless Edge with a stand-in bridge) puts ReeF in Suilend's own wallet list and connects.
  - Not done on the phone: a mini app's manifest (its own name and icon in the bar), tabs or history.
- **D-22** (2026-12-03) **The phone app has the feed too, on the same passkey, and isn't built until it matches the web.** The owner's rule: no new phone build until everything the web has is on the phone, the feed included.
  - **Modes** (`apps/mobile/lib/config.ts`): the wallet build (`WALLET_ONLY`, the `wallet` EAS profile) now carries the feed (`FEED`, off with `EXPO_PUBLIC_FEED=0` or when the package ids are missing; they are in the `wallet` profile's env). `SOCIAL_EXTRAS` is false there: trade and predict cards in posts, the "Tokenize" switch, creator-coin cards and token pairs in search are hidden, by the D-18 rule that nothing beside the wallet shows a price or moves a coin. The old Google build is still in the code and unchanged.
  - **Server:** the web app's `/api/social` (`INDEXER_URL` = `WALLET_API_URL` + `/api/social`), so the phone needs no host of its own.
  - **Signing** (`apps/mobile/lib/gasless.ts`), the web's rules: post, follow and profile are one passkey prompt each on the testnet client (`lib/social-client.ts`); likes, reposts and bookmarks use a key kept in the phone's secure store that the passkey allowed for 29 days (`lib/reaction-session.ts`, forgotten on sign-out).
  - **The sponsor is asked for, not built in.** `liveSponsorMode` in core reads `/api/social/health`; web and phone use whichever sponsor the server really runs (`enoki` or `self`) and say "reading only" when there is none. `NEXT_PUBLIC_SPONSOR_MODE` / `EXPO_PUBLIC_SPONSOR_MODE` are only the fallback when the server can't be asked.
  - **Screens:** `app/feed.tsx` is the Feed tab (it takes Activity's place in the bar; Activity is on the wallet's home and in Profile). Post, profile, search, notifications and compose are the screens that were there, now under the wallet's bar. `app/onboarding.tsx` makes a profile or, for someone who has one, edits it (`buildUpdateProfileTx`). Profile has a row to the person's feed page.
  - **Reviews on the phone:** `app/app.tsx` (the "i" on an app's row) is the app's page: open it, read its reviews, write or remove one with a passkey signature.
  - The screens were drawn again in D-30, dark mode included. Still not on the phone that the web has: a mini app's manifest (name and icon), stats.
- **D-23** (2026-12-04) **Sui Wrapped: any address's year on mainnet, as a story, read from the chain.** The owner's idea for the end of the year, open to every Sui wallet because ReeF is new. `/wrapped` (and `/wrapped?a=0x…`), plus `/pitch` (the deck) and `/docs`: three public pages that sign nothing.
  - **Data** (`wrapped` in `@umbra/core`, `packages/core/src/wrapped`): what the address SENT, from Sui's public GraphQL service, 50 a page (about a second each; history goes back to genesis). `/api/wrapped` hands the page batches of up to 300 and the page asks again until the year is read, up to 3,000 transactions. A wallet with more is told its numbers are its most recent 3,000.
  - **Every number is `wrapped.summarise`**, a pure function with tests: totals, active days, streak, months, busiest day, time of day in the viewer's own time zone (as the clocks stood that day), gas, coins, apps, "eras" (each month's most used app) and the creature at the end.
  - **A card never claims more than the numbers say.** Two busiest days are none; a favourite needs more than one use; gas an app paid isn't the wallet's; staking isn't sending; and a wallet read only in part gets no busiest month, since its early months are missing, not empty.
  - **Apps are named by the Move Registry** (`mainnet.mvr.mystenlabs.com` reverse resolution, through `/api/wrapped/names`): `@deepbook/core` is "DeepBook". A contract the registry doesn't know is counted as a contract, never shown as an app. `PRETTY` in that file fixes names the registry's handle gets wrong.
  - **The creature** (trader, farmer, collector, builder and so on) is a guess from function names. It is for fun and says nothing about money.
  - **Sharing** draws one 1080x1920 picture on a canvas in the browser (`app/wrapped/share-card.ts`), ahead of the tap, because a phone only opens its share sheet straight after one. A phone gets the share sheet; a computer gets the file and a post on X beside it; an app's own browser, which can do neither, shows the picture to press and hold.
  - It shows no balance and no dollar value on purpose: only counts.
  - Checked against real mainnet wallets locally (story, every card, the picture). The box takes a `.sui` name too (`/api/wrapped/who`, Sui GraphQL's `address(name:)`), and a wallet with a default name is shown by it. Every size on the cards follows the stage (CSS container units), not the window, so it fits a short laptop window and a small phone. Where there is the width (the `wide` variant in globals.css) the story fills the window, words on the left and the picture on the right; a phone or a narrow window keeps the tall card, and `low` is a phone on its side. The owner didn't want a phone shape on a computer. Not done: app icons, a percentile ("top 5%"), which would need everyone's numbers.

- **D-24** (2026-12-10) **A wallet can be a shop: kept orders, a public price-list page, sales and refunds. The server keeps the list and never the money.** Asked for by the owner after a conversation about Sui not serving businesses; the product shape is borrowed from Kova (github.com/Cybire1/kova, MIT), the on-chain part is not.
  - **Where:** rules in `packages/core/src/shop/` (`index` for apps, `service` + `store` server-only); routes in `apps/web/app/api/shop/`; screens `/wallet/shop` (sales, refunds, the page editor), `/shop/<handle>` (public), `/wallet/pay?order=<id>`, and Receive -> "Request an amount" (the till). Tables `Shop` and `ShopOrder`, made on first use like `CashoutOrder`.
  - **Paid and refunded are what the chain shows.** An order is paid by a successful transaction that put exactly its amount at the shop's address; a refund is the shop sending money back to the payer. Neither is taken on anyone's word, so those calls need no signature.
  - **One payment, one order.** A dollar transfer must stay `balance::send_funds` alone to be free, so it can't carry an order number. Instead the payer's wallet tells the server the transaction's digest BEFORE sending it (`intend`), when nobody else can know it; digests are unique per order. A payment from another wallet has no such promise and goes to the oldest open order of that exact amount: the weaker case, and the reason "Cancel this request" really cancels.
  - **A shop is a document its owner's passkey signed** (`reef:shop:1`), replayed never (newer timestamp only). Prices for listed items come from that document, never from the buyer. Names are self-chosen, so every pay screen says so and shows the address.
  - **Sales are private to the owner's devices** without a session: each device makes a random key, and its SHA-256 is signed into the shop document.
  - **Saving names the version it was written over** (`base`), and the server refuses one written over an older version (`changed`), because the whole document is replaced: a phone left open would put yesterday's prices back. Apps from before 2026-12-27 don't say, and save as they did.
  - **A refund is kept on the device** (`lib/shop.ts` in each app) from before it is signed until ReeF's list shows it, so a sale whose money went back isn't offered for a refund again because the server couldn't be told.
  - **The till says "Paid" for this payment, not for any money.** The balance growing by more than was asked means somebody else's money came in too (`payRequest.balanceSays`): the order, or the history, then has to show the payment itself.
  - **Not done:** card or bank money-in (needs a payment partner); stock counts; photos; a shop directory.

- **D-25** (2026-12-13) **A cash-out has a receipt that speaks naira.** The owner's design: nobody who cashed out wants to look at a USDC transfer.
  - **Tap** a cash-out (Activity, the status screen, recent cash-outs) and get a slip: the naira, who was paid, the dollars and rate as small print, and a big slanted stamp (SETTLED, PENDING, FAILED, EXPIRED) across the top right, placed where the owner dragged it. Activity's line names the person and the naira once the receipt is known.
  - **Share** (paid only) makes a picture: one sentence on a dark ground with a blue glow and the time taken, huge and faint. The dollars and rate can be left off.
  - **One set of words** for web and phone: `cashout.receiptOf`, `shareCardOf`, `receiptRow` and `keepReceipts` in `@umbra/core` (`cashout/receipt.ts`). Each app only draws. Stamp place and colours are constants there too.
  - **The time taken is only shown when it was seen to happen.** ReeF learns "paid" by asking Linq or from its webhook, so someone coming back an hour later would otherwise read "1 hour". The server sets `paidAtMs` only for a webhook, or a check within 30 seconds of the last one; without it the slip has no time and the picture's mark is ₦.
  - **A stamp never says more than is known:** an expired order whose transfer went out says so, not "your dollars never left".
  - **Receipts are kept on the device** (by the order's one-time deposit address, which is what an Activity line shows), so opening one asks no passkey. Signing out forgets them. A device without the copy asks once and reads "my cash-outs" (the last 50).
  - `CashoutOrder` gained `paidAtMs`; the server adds the column itself to a table made earlier.
  - Checked: the web screens in Chrome with a software passkey and stand-in history, and the phone's on the Android emulator (D-30).
  - Not done: a public page to verify a shared receipt; the bank's session ID (Linq's answers don't carry one).
- **D-26** (2026-12-23) **Add money: naira by bank transfer becomes USDC in the wallet, through Linq's onramp, without custody.** Linq opened its B2B onramp to Sui (`POST /b2b/onramp` with `"coin": { "sui": true }`). The person transfers naira to a bank account Linq issues for that one order; Linq delivers USDC straight to the wallet. ReeF holds neither. Mainnet only, no sandbox.
  - **Same shape as cash-out (D-14):** rules in `createOnrampService` (`packages/core/src/onramp`, exported from `@umbra/core/server`), a thin route at `/api/onramp`, the screen at `/wallet/add`. Auth is a 30-minute session the wallet signs (`onramp.canonicalOnrampSessionBytes`); a cash-out session does not work here and the reverse.
  - **Linq must know who pays.** A customer is made once per wallet (name, email, phone), then a one-time NIN check. **ReeF keeps none of it:** the `OnrampCustomer` table holds the wallet, Linq's reference (the wallet's address) and whether the check passed. The NIN is never stored, logged or returned, request bodies are never logged, and anything logged has runs of 7+ digits removed. A NIN is sent once: after a lost answer the status is asked by reference, never the NIN again.
  - **Dollars go only to the wallet that signed**, always as the full `0x` + 64 hex address (Linq loses the money on a short or EVM address). The client cannot name another address.
  - **Linq's answers are checked** before bank details are shown: the same dollars that were asked for, a 10-digit account number, naira within 5% of amount x rate plus a flat fee, a deadline still ahead. `/onramprate` is passed straight through as `rate`. **Linq puts about ₦100 inside the naira and its `fee` field didn't say so** (found 2026-12-31: ₦1,930 for $1.20 at ₦1,525.80; the field was missing or under ₦6.50, and each order's log line now keeps what it said). That is more than 5% of anything under $1.30, so all of those were refused; now up to ₦500 on top is taken for that fee, and the fee on the screen is worked out from the naira, not read from Linq's `fee` field.
  - **Order ids are chosen by the client** and kept in our table, so a retry returns the same order (Linq's onramp is not idempotent, so a create is never resent). 3 orders per 10 minutes, 10 a day, and 6 tries per 10 minutes, because an order we refuse is still an order at Linq; $1 to $500 by default (Linq's cap is $1000); 3 NIN checks an hour per wallet. **When the check passes and the order after it fails, the page says "You're confirmed"** with the reason and "Try again": left on the emptied NIN field, it read as a refused NIN (2026-12-31).
  - **Status is polled** (Linq's one webhook URL for this key belongs to another project). Forward only; `delivered` is final; unpaid 15 minutes past its deadline reads `expired`.
  - **Errors are told by name, not `instanceof`:** Next bundles each route separately, so the same error class can exist twice in one server (found in rehearsal: a refused NIN came back as a 502).
  - **Off by default.** Nothing happens and no table is made until `ONRAMP_MODE=live|mock` is set. `mock` is a rehearsal with made-up bank details; on mainnet it needs `ONRAMP_ALLOWED_OWNERS`. `ONRAMP_ADOPT_EXISTING=1` lets a wallet take over a Linq customer its email already belongs to (the key is shared with another project); off by default, since it ties a wallet to an identity it did not prove. `ONRAMP_ADOPT_OWNERS` allows the same for named wallets only.
  - **Somebody checked in another wallet is not checked again** (2027-01-01, the owner's wish). Linq keeps one customer per email for everybody on this key, so the email they used elsewhere was simply refused here. Now the page asks "Is this email yours?", Google answers, and the identity they have there carries over, NIN and all.
    - **Typing an email proves nothing, so the proof is Google's** (`createGoogleEmailCheck`, `packages/core/src/onramp/google.ts`): a signed ID token for our client, under 10 minutes old, whose nonce is made from the wallet that signed and a salt. So nobody can use an answer somebody gave for another wallet. Google speaks only for Gmail and for work emails it runs itself; anything else is told to use a different email or to contact support.
    - **Only an identity that is already confirmed carries over.** One that isn't may belong to a stranger who typed somebody else's email first, and a NIN confirmed under it would confirm the stranger's wallet too. Whether there is one is told only to somebody who has shown the email is theirs. And only Linq's `email_already_in_use` opens this way: a customer it names over a phone number is somebody the email says nothing about. Five wallets per person at most.
    - **What it can't tell:** the email is theirs, but the identity behind it is whoever gave a NIN under it elsewhere. If that email was mistyped or borrowed there, those are two people. No screen undoes it: the operator deletes that wallet's `OnrampCustomer` row, and it starts over.
    - **A trip, not a pop-up** (`apps/web/lib/google-trip.ts`): what was typed waits in that tab's `sessionStorage` until the question is behind them. `/auth/native` takes the answer and never passes one of these on to an app, whatever the link's `state` says: that link can be written by anybody, and the answer is worth an identity. At ReeF's own address it passes on nothing at all; the phone app's sign-in comes back to the old vercel.app address.
    - **Somebody who gave another email here first** has a way back from the NIN page (`another` in the message). Linq is then asked under a new reference (`reef_…_2`), because for an old one it gives back the customer it has and never looks at the new email. The earlier references stay the wallet's own, so an email given before, or a check that lands late, is found again under them.
    - **Off until it has a client of its own at Google** (`GOOGLE_CLIENT` in `apps/web/lib/server/onramp.ts`), made for this question alone, with `https://intodreef.xyz/auth/native` as its only address. The server believes any answer given to that client, so no other page may be able to fetch one. Not the phone app's client: that one has the vercel.app address, whose page passes answers on to the app, and which dropped out for minutes at a time the evening it was tried, from a network where intodreef.xyz always answered. The phone app shows the server's words and has no such page yet.
- **D-27** (2026-12-26) **Claim links: money packed into a web address, for someone who may have no wallet. No contract and no server that holds money.** The owner's idea, after Slush's links; built our own way so a dollar link is free at both ends and works from Nigeria. The format and how to get the money out without ReeF are in `docs/claim-links.md`; keep it in step.
  - **Rules:** `claimLink` in `@umbra/core` (`packages/core/src/claim-link`). **Screens:** `/wallet/link` (make one, and "Your links"), `/c/<id>` (where a link opens). **Server:** `/api/claim/*` only reads the chain.
  - **The address belongs to two keys and either can empty it:** a 1-of-2 multisig of a key made for the link (its secret is after the `#`) and the sender's passkey. So whoever holds the link can claim, and the sender can take the money back from any device with one prompt. Never change the order, weights or key derivation: they are the address of every link already sent, and the tests hold fixed values.
  - **Short links** (2026-12-26, the owner found the links too long and approved a table in the production database): `/c/<11-character code>#<key>`, about 58 characters. The code is a fingerprint of the public half, kept in `ClaimShort` (`packages/core/src/claim-link/store.ts`, made by the web app at first use like the other tables, never by `db:push`), with the name and note locked by a key only the link holds. The browser checks the answer, so the table is never trusted. Only a link that holds money gets a row. The long form always works, is what the app falls back to, and must keep opening for ever. A short one waits if the database is down.
  - **A free transfer may carry one spare 32-byte input** (`gasless_max_unused_inputs`, `gasless_max_pure_input_bytes`), so a dollar link carries its own public key. That is how a wallet finds its links from the chain alone. (It also means a free transfer CAN carry a short tag, which D-24 says it can't: worth using for shop orders one day.)
  - **The amount on the preview picture is read from the chain**, never from the link, and the link names keys rather than an address, so nobody can point one at a stranger's rich account.
  - **Shaped for chat apps** (researched 2026-12-26): letters and digits, no `?`, one `#`, 300 characters at most; no canonical tag on the page; shared with the phone's own share sheet, never through `wa.me`, which would hand the key to a server. The words avoid "claim" and "tap to claim": that is what the scams going round Nigeria say. Names of banks, payment apps, government and ReeF are refused as a sender's name; web addresses, phone numbers and requests for a PIN or BVN are refused in notes, and hidden if someone writes a link by hand.
  - **Money moves only after a tap.** Link scanners and some apps' browsers run pages nobody is looking at.
  - **The claim page has its own strict headers** (`next.config.ts`): it can talk to this site and Sui's nodes only. They last as long as the document, so that page leaves by full page loads, never the router.
  - **Passkeys fail inside Instagram, Facebook, TikTok and the like**, sometimes while claiming to work. `lib/in-app-browser.ts` knows them by name, sign-in says so everywhere and offers the way out, and a prompt refused in under 0.3 seconds is no longer reported as "you closed it".
  - **One drawing, three places:** `apps/web/lib/claim-art/poster.ts` draws the card as SVG from letter outlines (no fonts, no picture files). The server turns it into the preview picture, the maker shows it, and `/c/<id>` is the same poster tearing open. Nothing a person typed ever goes into that markup.
  - **A mini app can't spend what is in a wallet's open links:** a transaction with somebody else's gas is refused if it spends the fee coin, or its payer is an address this wallet has paid (`packages/core/src/apps/request.ts`). The phone app only gets this in its next build.
  - Checked: 49 tests with fixed values; `claim:rehearsal` on devnet with real signatures (make, claim, take back, a thief, two claimers at once, 300 crumbs of dust, dollars and SUI together); the whole journey in a browser on devnet; `claim:probe` on mainnet, which simulates the app's own transactions and has a node verify both keys. A real $1 link was made and collected on mainnet by the owner on 2026-12-26.
  - Limits: $500 and 100 SUI a link, the owner's to change. No rate limit on `/c/*` and `/api/claim/*` yet beyond short caching.
  - Not done: one link for several people, reminders.
- **D-28** (2026-12-26) **The Apps page is a shop window, not a list.** The owner didn't like the list. Now: six hand-picked apps one at a time, each filling the top with its colour; the apps you opened; every kind of app as a coloured tile saying what it is for in plain words; the biggest by dollars held; search that also understands "swap" or "borrow" and opens any site by its address. Views live after the `#` so the back button steps out of them. No made-up ratings; the DefiLlama and no-endorsement line stays. Colours are picked by hand because icon hosts don't let a page read their pictures.
- **D-29** (2026-12-26) **One colour for each job, on every screen.** The owner loved the Apps page and asked for the same everywhere, pop-ups included. The rules, so the next screen matches:
  - **`lib/tones.ts` holds the colours.** Send is one, Cash out another, and each is the same on the landing page, on the wallet's tile, on the page it opens and in its pop-up. Everything written on one is ink, in light and in dark: put `.on-tint` (globals.css) on the coloured part and the app's own tokens inside it turn to ink.
  - **Flat colour, very large type, plain sentences.** No gradients, grain, frosted cards, small mono labels or numbered sections. The one thing a screen is about (an amount, a word, a code) is as large as it goes.
  - **Letters keep their own shape.** The first landing page pulled its words tall to fill a box, and to the owner they looked squeezed by the page. So type is made large by giving it room, never by stretching it or fitting it to a box, and nothing giant touches: words, figures and signs are set at -0.018em (`TRACK` in `lib/big-type.ts`, measured so that no two characters of an amount meet), headings at -0.03em.
  - **No letter touches the line below.** Expose's tails (g, j, p, q, y, a comma) hang 0.22em and its tall letters stand 0.75em, so large words that can wrap are set solid, `leading-none`. Closer only for fixed words that have no tail over a tall letter. Letters with marks need more: an accented capital stands 0.97em, a Yoruba "ọ̀" 0.87em with a dot 0.27em under the line. So a name goes through `Sign`, which measures it (`stack` and `apart` in `lib/big-type.ts`), and people's posts through `lib/poster.ts`, which takes the line height from the letters in them (`solid`); `below()` and `above()` give the room a big line needs around it. The letters Expose has no drawing of (the dots of Yoruba and Igbo, the hooks of Hausa, the naira sign) are Fira Sans, in the same family by `unicode-range` at the top of `globals.css`. Every other letter (Vietnamese, Russian, Greek) and most money signs come from the device, or in a link's picture from Noto Sans: `OTHERS` in `lib/big-type.ts` holds the widest of each, measured, because one counted too narrow pushes the last figure of a price off the picture.
  - **The landing page** (`components/landing.tsx`) opens four posters as it is scrolled (`components/tear.tsx`): two upright words and one big sign (`banner` in `lib/claim-art/poster.ts`), on the same paper and with the same tear as the page a money link opens on. What is under the paper is in the page from the start, the paper is only drawn near the screen, a keyboard opens it, and with reduced motion there is none.
  - **A screen that does one thing with money is a `Job`** (`components/job.tsx`): its colour on top (or on the left where there is room) with the one large thing on it, and the rest on the page's ground. `Big`, `BigInput` and `BigBalance` set a number as large as its space allows from the measured letters in `lib/big-type.ts`, so nothing is measured on the page and nothing wraps.
  - **Every pop-up is the `Sheet` in `components/sheet.tsx`.** It is drawn on `document.body`: one written inside a frosted or moving card is trapped in that card, which is how the QR scanner came to open in a small box. `useLayer` (`lib/layers.ts`) gives each one Escape, a Tab that stays inside, and the focus back afterwards. The same `Job` fills a page and a pop-up.
  - **Shared pieces, so a new screen isn't drawn from nothing:** `Tabs`, `Numbered` steps, `Switch`, `Pill` and `Choice` in `job.tsx`; `CopyPill` (`copy-button.tsx`); `ShareButtons`; a shop's `Sign` and `Awning` (`shopfront.tsx`); and `.stay` (globals.css) for a button that must stay in sight on a long phone page: right above the nav bar, the page fading out behind it.
  - **A coin's page** (`app/wallet/[symbol]`) is one: `PriceChart` (`components/sui-price.tsx`) runs to the edges of its colour and answers a finger, a mouse and the arrow keys. `useHiddenAmounts` (`lib/hidden.ts`) is the one place that knows whether amounts are hidden; every screen that shows a balance asks it. A link to Send or Cash out can name the coin to start on (`?coin=`, `coinInLink` in `lib/wallet-nav.ts`).
  - **Somebody else's app always sits under ReeF's black bar** (`AppBar` in `components/miniapp-bar.tsx`, `.on-black` in globals.css): black in light and in dark, with the app's web address on it, so what is ReeF's and what is the app's can't be mixed up. What an app may ask is `Ask` (`components/miniapp-ask.tsx`): it only shows the question. The rules (what is refused, what is tried out first, what is signed) stay in `miniapp-host.tsx` and `@umbra/core`. The app's address is always written out whole there, because an app can call itself anything.
  - **More shared pieces:** `Tile` (`tile.tsx`), a colour to press with a large name and a drawing; `SignedOut` and `Door` (`signed-out.tsx`), what a page says to someone who hasn't signed in; `WalletMark`, a face drawn from a wallet's address; `Fingerprint`; `GLYPH` and `Glyph` (`glyph.tsx`, the signs, which a server page can draw too); `lib/app-looks.ts`, the colour and the plain words for each of Sui's apps; `DocsPicture` (`docs-pictures.tsx`), a drawing for each thing ReeF does, measured against the space it is given.
  - **The docs** (`app/docs`) are a colour a topic in three parts, with a pill at the bottom that names the topic on screen and opens the contents. **The pitch** (`app/pitch`) is a colour a slide: on a wide screen all of a slide is drawn in one unit (`--u`), so it fits a laptop and a projector alike. Every claim on it is also in the README; keep the two in step, and keep its slide of what isn't proven.
  - **Wrapped** (`app/wrapped`) is a colour a card: one large thing on each, and the sea creatures (`creatures.tsx`) drawn in ink on their own colour. `slides.tsx` holds the cards, `words.ts` the way numbers and names are written there and on the shared picture.
  - **When a page breaks or isn't there** people see `Lost` (`components/lost.tsx`): `app/not-found.tsx`, `app/error.tsx` and `app/global-error.tsx`. It uses no nav bar and reads nothing, and it says to look at Activity before sending again. When only a part of a page didn't arrive, `error.tsx` loads the page again by itself, once a minute at most: at once if the site was updated while the tab was open (`isAnother` in `lib/build.ts`), else three seconds later, because Safari drops what is still loading the moment somebody leaves, and a quicker reload pulled them back. With no connection it says so. A late part that is only a drawing (`ClaimCard` on the wallet) is left out instead: it must never take a screen down that somebody may be sending money from.
  - **On the feed the colour is the person's own** (`toneOf` in `lib/tones.ts`, from their address): their posts, their page, their row and the face drawn for them. The feed itself has one too (`TONE.feed`), and every feed page says "Preview · Sui testnet" under its title (`PREVIEW` in `feed-ready.tsx`, `Job`'s `note`), but for the feed itself and the pages for somebody signed out, which say it in a full sentence.
  - **A few words are a poster** (`setting` and `alone` in `lib/poster.ts`): set as large as they go, worked out from the measured letters, so the page is right before anything is drawn; the writing box sets them the same way while they are written. More words, or a picture, are read on a quiet panel.
  - **Shared pieces of the feed:** `PostCard`, `QuoteCard`, `Pictures`, `ActionBar`, `Composer`, `Face`, `PersonRow`, `FollowButton`, `LongWall`. What is in somebody's words (links, people, a quoted post) is read in one place, `lib/post-text.ts`: a link always shows the name of the site it opens, and one of more than 60 letters is cut only at its front, because its end says whose it is. What is being written is kept in memory by `lib/drafts.ts`, with how far it has got on its way, so two boxes on one draft can't post it twice.
  - **What the feed's server or the chain says about a failure never reaches the screen:** `plainly` (`lib/people.ts`) turns it into a sentence. It shows only what ReeF wrote itself, thrown as a plain `Error` or as `Said`; a library's error is a kind of its own, and Safari puts its "Load failed" in there. When no clear answer came after the passkey signed (`MaybeDone` in `lib/gasless.ts`), the screen says it may have gone through, and looks.
  - **Nothing on the feed leads nowhere.** Pairs and markets are drawn only with `SOCIAL_EXTRAS`; the web's "Tokenize" switch is gone, because it did nothing; and nobody has a "verified" tick, because nothing verifies them. Bookmarks are public, and the screens say so.
  - **The picture of a shared post or page** (`lib/server/link-picture.tsx`) is the same poster, a JPEG of 1200 by 630 with a time limit on every part. Its letters are packed in `link-fonts.ts`; `link-letters.ts` asks for any others before drawing. Each line somebody made is a part of its own there (`Words`), and one line is cut with "…" by us (`Line`): the renderer tears a word at a line break and cuts off accents. A sign that can't be drawn leaves a gap, so 5‑10 never reads as 510, and words in letters that can't be drawn are left out whole (Arabic and Hindi would come out broken). The two fonts beside Expose hold only what it lacks, or Yoruba, Igbo and Hausa words run into each other: the top of `link-fonts.ts` says why. Only JPEG, PNG, GIF and WebP are opened: anybody can store anything, and an SVG takes as long as its writer likes. A post that was taken down is never quoted: the server no longer sends it. A picture made while something went without an answer is kept for half a minute only.
  - **A link to any page says what that page is about**, in its colour, never the home page's card. `lib/cards.ts` is the one list (tab, title, sentence, promise); `about("shop")` in a page's `metadata`, or in a small `layout.tsx` where the page is a client one, puts it in the head, with the page's own address (`{ partly: true }` where the page is nothing without its `?…`); `lib/server/page-picture.tsx` holds a drawing for each, drawn once at build (`/card/<page>.jpg`). **A new page needs an entry in both.** `Door` (`signed-out.tsx`) shows somebody with no wallet the same words on the page itself, and the address stays, so the page opens as soon as they have one.
  - **Two cards depend on who shares them** (`lib/server/shop-picture.tsx`, `asked-for.ts`): a shop's page shows its own name, that it is a shop on ReeF, its web name and what it says of itself, because anybody can call a shop anything; and a request for money shows the amount but never the line its sender wrote, which would read as ReeF's own words. The amount is looked up only for the readers chat apps send (`lib/readers.ts`, sent on to `/wallet/pay/asked` by `middleware.ts`), so nobody about to pay waits for it. Next has a list of its own of readers that get a page's title in its head, and it leaves some chat apps out: `next.config.ts` adds ours. Chat apps keep a card for days: no prices, no counts, and a card already in a chat stays as it was. A shop that changes gets a picture at a new address.
  - **Nobody speaks as ReeF** (`packages/core/src/names.ts`). `posesAsReef` is ReeF's own name or address, alone or with what a company puts beside it ("ReeF Support", "reef_help1", "www.intodreef.xyz"), in any letters that look like these: no shop is opened under one (`notYours`; a shop that has one already keeps it, or its owner couldn't change a price), and a link to somebody on the feed who calls themselves that goes by their handle, or by nobody (`lib/server/feed-read.ts`). `nearReef` also catches what only comes near it ("Coral Reef Cafe"), so it is for where money is asked for: such a shop's card is the plain one, and a money link can't be signed with it. Real names must stay untouched ("Refilwe", "Three Friends", "Shareef"): add yours to `names.test.ts` before changing the rule. What people write stands in quotes on a card, through `quoted()` in `lib/post-text.ts`, so they can't close them.
  - **A payment link asks for one thing.** The card is read on the server and the payment page in the browser, so a link with two amounts, or an order and an amount, could say $1 on the one and $900 on the other. `payRequest.asksOnce` refuses it in both, on the web and on the phone.
  - **Test the keyboard on a finished build too.** React runs effects twice under `next dev`, and that hid a pop-up whose field never got the cursor.
  - **A refresh that fails never clears a screen.** Show "couldn't load" only when there is no `data`; checking `isError` first makes a half-filled form or a list vanish.
  - **Fields and panels are made of `var(--field)`**, a shade off whatever they sit on (paper on the sand of a phone, darker on a card or in the desktop frame).
  - The nav bar stays as it is: the owner turned down a new one.
- **D-30** (2026-12-27) **The phone app is drawn like the web, from a kit of its own.** The phone had every feature but looked like another app, light only on the feed's side, and it lacked Add money and money links. Every screen the wallet build shows was drawn again by the rules of D-29. How to run it and how a screen is made: `apps/mobile/CONTRIBUTING.md`.
  - **The kit** is `apps/mobile/components/kit`: `Job`, `Sheet`, `Finished`, `T`, `Big`, `Pad` and the rest, named after the web's own pieces (`apps/web/components/job.tsx`), so a change on one side is easy to carry to the other. What isn't drawing is shared: `packages/ui` holds the colours, the signs, the widths of the large letters, the money link's cards and the reading of a post (`post-text`, moved there from the web), `packages/core` every rule about money.
  - **What a phone does differently.** Amounts are typed on the app's own pad. The phone's back button is a step back in a job and never out of one that is signing (`onBack`, `held`). Android draws the app behind its bars and doesn't resize it for the keyboard, so the kit makes the room itself (`useKeyboardRoom`). On a phone under 690 points tall the quick amounts make way for the rest (`useTiny`).
  - **Android's text.** `plugins/left-to-right.js` stops a phone set to Arabic, Hebrew, Persian or Urdu from mirroring every row, the digits of a balance included. `plugins/text-width.js` keeps the older way of measuring a line, or the last word of a button is lost on Android 15 and later; a tight line needs a height in whole pixels, or the tails of its letters are cut (`kit/type.tsx`); the naira sign and a few letters come from other fonts (`lib/letters.tsx`).
  - **Money links and Add money** are the web's, through the same server and the same rules (`lib/claim-link.ts`, `lib/onramp.ts`). A link this phone made is kept in the phone's secure store until it is taken (`lib/kept-links.ts`), because without its key the money can't be taken back. A tapped `/c/…` or `/wallet/pay` link opens in the app on Android. On an iPhone it will once `MOBILE_IOS_APP_ID` is set on Vercel, because Apple reads the list of links from our site.
  - **A picture is drawn again before it is posted** (`lib/picture.ts`, `expo-image-manipulator`), at the sizes the web uses. The phone's own picker hands over the photo as it was taken, with the place it was taken in it, and what is posted is public for good.
  - **A link in a post says the site it opens** (`post-text`). A browser spells a foreign letter in an address as `xn--…`, which gives a look-alike of intodreef.xyz away; the phone's own reader of addresses doesn't, so there such an address isn't a link at all.
  - **Trying it without real money:** `REEF_SOFT_PASSKEY=1` puts a software passkey in a development bundle, `EXPO_PUBLIC_DEV_WALLET_NODE` and `EXPO_PUBLIC_DEV_DOLLAR` another network and coin, `EXPO_PUBLIC_DEV_FEED` one local server in place of the feed's node and picture store, and `EXPO_PUBLIC_WALLET_PREVIEW` shows any wallet look-only. None of them does anything in a build people install.
  - **Opened from a link, the app starts without knowing whose wallet it is** (`known` in `lib/auth.tsx`). A page of the wallet waits for that, and with no wallet on the phone it leads to the first screen (`ToWelcome`). `useHome` is the one way all the way back, `useLeave` one step.
  - Checked on the Android emulator with test money: every screen in light, dark, on a 360 by 640 phone, with the phone's text at 130% and with no wallet open; the phone's back button on each; sending, paying, a shop, money links made and taken (with the app closed too), Add money and a cash-out in rehearsal from the amount to Paid, the second key switched on, used and off. Not yet: a real phone's own passkey with this version, or an iPhone.
- **D-31** (2026-12-27) **A payment whose answer got lost is looked up, never sent again.** On a bad connection a payment can arrive and its answer not. Both apps used to say "nothing was sent", and the next tap paid a second time.
  - **One way to sign and send:** `wallet.runSigned` in `@umbra/core` (`packages/core/src/wallet/run.ts`), for Send, Pay, refunds, cash-outs, swaps, Earn, mini apps and the quantum page. It works because the same bytes always have the same digest and can run only once. The digest is written down before the bytes leave (`keepLostIn`: the browser's storage, the phone's secure store), so closing the app on it changes nothing. When no answer comes, the network is asked about that digest. It went through: then it is done, and the screen says so. It never arrived: then nothing was sent, and that is what it says. Nobody can tell: "this may have gone through" (`MaybeSentError`), and nothing else is signed until that one is known.
  - **`what` names a thing that must not happen twice** (`order:…`, `cashout:…`, `refund:…`): if an earlier try at the same thing turns out to have worked, that is the answer.
  - **`until` is the time it is good for.** A passkey prompt can stay open for minutes. What is signed after that time isn't sent (`TooLateError`): a cash-out's dollars never leave after the order has run out.
  - **So a screen never says "nothing was sent" by itself** and shows a `LostAnswerError` in its own words. What it does with the bytes it built has one answer, `wallet.mayArrive(bytes)`: while these very bytes may still arrive they are kept, and trying again sends the same ones; anything else is built afresh, because it may be spent or out of date. Pay keeps its bytes in any case: an order waits for one exact transaction (D-24), and the server asks about the one it was promised before it takes another (`intend`).
  - **Money links do the same around it** (`lib/claim-link.ts` in each app): a link whose money may not have gone in is kept and marked, and offers neither sending nor taking back until the network says.
  - **Nothing waits for ever.** A phone's network calls have no time limit of their own, and a browser's is minutes. `fetchWithin` (core) ends a call to our server after 30 seconds (`ANSWER_MS`), one that reaches the payout partner after 65 (`PAYOUT_MS`, just over the server's own limit), one to the feed's sponsor after 60 and one to a picture store after 90; the network client gives a node 30. It fails like a dropped connection, so a signed post that got no answer reads "it may have gone through already".
  - **A server's hiccup isn't a "no".** Whether cash-out and Add money are on is asked every minute; an answer that isn't one leaves what was read before, and a screen with somebody's bank details on it stays.
  - **A mini app is told the truth too:** `unknown_outcome`, with the digest to look up (D-19).
  - Checked with the network's answer cut off on purpose, on devnet and in rehearsal mode: Send, Pay, a money link, a cash-out and a mini app's transaction, in a browser and on the Android emulator. The money moved once every time. A swap and Earn run through the same function and have not been cut off: they exist on mainnet only.
- **D-32** (2026-12-30) **Everyone with a wallet has an invite link, and it counts who joins.** `/i/<code>` opens on a page that says "You're invited." and makes a wallet there; `/wallet/invite` is the inviter's link and number. The rules are in `packages/core/src/invite`.
  - **The code can be posted anywhere; the key can't.** The key is a hash of the wallet's address and its passkey's id, the code is a hash of the key, and both are worked out in the browser, the same every time, with no prompt. Only the key reads the number and what was earned (D-33), so it is sent in a POST and never put in a link or shown. Changing either hash gives everybody a new link and an empty count.
  - **Joining costs no extra prompt.** Making a wallet already takes two: the second signs a check. With an invite open in that browser it signs "I join, with this code" instead (`canonicalInviteBytes`), which proves the same thing. Nothing about an invite can stop a wallet being made: what can't be kept or sent is let go, and joins our server didn't take wait in the browser and go again five minutes later, or when a page is next opened (`apps/web/lib/invite.ts`), until the wallet is signed out.
  - **What counts:** a new wallet made in the browser the link was opened in, once, for the last invite it opened, within 30 days (Safari and iPhones forget what a page kept after a week without a tap on it, and the page says so). The first join of a wallet stays. Opening an old wallet lets the invite go, and so does "Leave the invite out" (D-33).
  - **What is kept:** one table, `InviteJoin`: a hash of the new wallet's address, the code, the time.
  - **The number can be inflated** by a script that makes real wallets. The number is worth nothing, and what inviters are paid comes out of what swaps really paid (D-33). But what a friend swaps before their join is counted earns the inviter nothing, so a script mustn't use up the joins of a day: one caller gets 100 an hour (by network address, counted in the server's memory and written down nowhere), and 50,000 a day are taken in all. A join that is counted already takes no place when it is sent again. One that is turned away waits in the browser and is sent again. Phone companies put many people behind one address: if ReeF gets busy there, raise the 100.
  - The phone app has no invite page yet, and `/i/…` opens in the browser there.
- **D-33** (2026-12-30) **Whoever invited somebody earns 0.5% of what that person swaps, for their first six months. ReeF earns nothing.** The owner's decision: an invite pays the person who sent it, out of what the people they brought do, and never ReeF. ReeF takes no fee on a swap or on anything else, and somebody who came without an invite pays nothing. (For a few hours that day every swap carried a 0.5% ReeF fee, with a quarter of it for the inviter. That was a misreading. No swap ever paid it.)
  - **Whoever joins pays it, so they are told first, and can say no.** Somebody who joins through a link pays 0.5% on swaps that somebody who finds ReeF alone doesn't pay. An invite that was opened counts for 30 days on every page a wallet can be made on, so each of those pages says what it costs, with a button to leave the invite out (`InviteTerms`). The swap screen says it again before anything is signed. Always write it as something they pay, never as something the link "adds".
  - **Another part than 0.5%** is `INVITER_BPS` and `INVITER_SAID`, and the places that write it out: search for "0.5%" and "50 cents".
  - **`INVITERS_WALLET`** (`packages/core/src/wallet/inviter.ts`) is the wallet those swaps pay into, whose key is `INVITE_POT_KEY` on the server. Null switches it all off. Once inviters have earned something don't do that: what they are owed is read and paid through it.
  - **Why not straight to the inviter's own wallet:** a link is made to be posted anywhere. If a swap had to name the inviter's wallet, whoever made a wallet through that link could ask for its address and look at what is in it.
  - **A swap asks first** (`POST /api/invite/brought`, `useBrought`): did an invite bring this wallet, less than six months ago? No price is shown before the answer is there. An error, or no answer within four seconds, counts as no (`invite.broughtSoFar`): a swap never depends on our server, and nobody pays for an invite that can't be looked up. It is asked on behind that, because after a quiet spell our server needs two seconds or more to wake up, and an inviter shouldn't lose a swap to that. Anybody can ask this about any address. All it says is that the wallet came through an invite, and its swaps say that on the chain anyway.
  - **It is taken inside the swap, in dollars, whichever way the swap goes.** Selling SUI it comes out of what was bought, and the least the swap may pay out is checked after it. Buying SUI it is 0.5% of what was really traded, out of the wallet's own dollars, and never more leaves than was typed. The screens show it on a line of its own, and the rate beside it is the market's.
  - **Who earned what is worked out from the chain** (`packages/core/src/invite/earnings.ts`). When somebody opens an invite page, the server reads what came into the inviters' wallet since the last time, oldest first, and writes each part down once (`SwapFee`), for the invite that brought whoever swapped. It counts only up to a hundredth of the same dollars that came into the swapper's own wallet, or left it, in that transaction, so of money that is only sent there a hundredth at most is handed on. Anybody can send that wallet anything, a coin of type `u64` included, so nothing in a transaction may stop the reading: one that can't be made sense of pays nobody and is passed over. What came from somebody no invite brought belongs to nobody, and stays.
  - **Collecting needs no signature.** The browser sends the wallet's address and its passkey's id. Together they give the invite's code (D-32), and the money goes to that address, so the most a stranger could do is have somebody paid what is theirs. The id isn't kept.
  - **Nothing is paid twice.** A payout is a free transfer that is signed, written down (`InvitePayout`), and only then sent. Until the network says that it failed, or that it ran out without having run, it counts as paid and the same bytes are sent again. Two requests at once would write the same row, and the second one doesn't get to. A node forgets a transaction after two to four weeks and then says it never saw it, so whether an old one ran is asked of Sui's GraphQL service (`createLookUp`), which still knows one from ten months ago.
  - **A payout that is cut off halfway** is seen through after the next invite page was answered, whoever's it was (`seeThrough`): its inviter only has to wait.
  - **Inviting oneself** is paying oneself. No need to hunt for it.
  - **Known, and left as it is.** Payouts draw only on the dollars in the wallet's address balance, where swaps pay in. Dollars a stranger sends as coins, out of a swap of their own, are counted but can't be paid from until the owner moves them, so the last inviter to collect would wait. And a code is 64 bits of a hash: whoever computed another wallet and passkey id that give the same code could collect in that inviter's place. That is 2^64 tries for one chosen inviter. Before single inviters earn a lot, keep the whole key with a code's first payout and pay no other.
  - **It isn't anonymous, and the pages say so.** Every part arrives in one public wallet and every payout leaves it, so an inviter can match what they earned to a swap, and somebody who joined can match a payout to the inviter's wallet. Never write that they can't find out who the other is.
  - **Say it, don't advertise it.** The invite page, the page the link opens and the docs say plainly what is earned and who pays. No ad, post or share card promises money for inviting until a lawyer has seen the words: some countries forbid it for crypto, and Apple forbids paying people to get others to download an app.
  - The phone app has no invites yet, so swaps there pay no inviter. When it gets them (D-32), its swap screen has to ask as the web's does: the lines that show the part are there already.
  - Live checks, read-only: `pnpm --filter @umbra/indexer swap:probe` (the inviter's part in every simulated swap, and nothing in the swap of somebody nobody invited) and `invite:probe` (reads what swaps paid, and tries out payouts from a wallet that holds dollars).

## TODO

- [x] Verify SDK versions.
- [x] Scaffold monorepo (pnpm + Turbo) + `.env.example`.
- [x] `profile` / `post` / `follow` / `registry` Move modules + 16 tests + publish script.
- [x] **Review checkpoint** — object model, interfaces, Enoki flow reviewed; D-3 (SuiNS subname) + D-7 (editable posts) decided.
- [x] Publish package to testnet (via WSL sui 1.72, owner `0x669f…ec58`). Package `0x2e066a2176aaaf4e61064b74d3b4d9ea80d10ceca1372a9cd4bda36412ff761f`, Registry `0x1abe492364bcaff32648a432ca5ca4cf91d9fa0307b4f389ecf1a9c36daad933` (see `packages/move/deployments/testnet.json`).
- [x] **Feed started afresh 2026-12-03** (the owner's call: every old profile was a Google account nobody can sign for). Republished: package `0x9612f59baaf98921f71721f44123af3b7b3ddda2aa834838b9725193102cff3b`, Registry `0xf83289bbbd03c4feca72254b8309c00aa320edbba13fa32552202967f098288c`; the feed's tables were emptied (a copy is in `Documents/sui/reef-feed-backup-2026-12-03.json` on the owner's PC). The ids in the line above are the old feed, no longer read. A republish needs `Published.toml` removed first, and about 1.2 SUI.
- [x] `@umbra/core`: client factory, bindings, Enoki sponsor helper, Walrus module, Zod schemas (12 tests).
- [x] `services/indexer`: event poller → Postgres (Prisma) → tRPC feed API + sponsor endpoint + reactions + SuiNS mint stub (typechecked, 3 tests).
- [x] `packages/ui`: smooth-neobrutalist design tokens + Tailwind v4 theme.
- [x] `apps/web`: Next 15 App Router — sign-in, onboarding, feed, compose, profile, follow, likes, trade, predict, messages, stories; gasless via core.
- [x] `apps/mobile` (Expo) — most web features incl. messages, shares `@umbra/core` (swaps not wired yet; see #1).
- [ ] Finish the `umbra` → ReeF code rename (`@umbra/*`, `UMBRA_*`, bundle id, Expo scheme/slug).
- [ ] Wire on-chain SuiNS leaf-subname mint (needs testnet parent name).
- [x] Web wallet at `/wallet` (D-13): balances, receive (address + QR), gasless USDC/USDSUI send. Off until `NEXT_PUBLIC_WALLET_NETWORK` is set.
- [x] Passkey sign-in for the wallet-only app (D-15), and cash-out on one confirmation per session (D-14).
- [ ] Go live on mainnet: choose the wallet's web address first (a custom domain if there will ever be one, #9), then set `NEXT_PUBLIC_PASSKEY_RP_ID` to it and `NEXT_PUBLIC_SUI_NETWORK=mainnet` on Vercel. Then create a wallet and send a small amount: the first real transfer signed by a passkey from the app.
- [x] Swap SUI to USDC in the wallet, and SUI counted in the total (D-16). USDC to SUI added 2026-12-07 (the arrow), USDSUI either way after it.
- [x] Mini apps, protocol version 1 (D-19): manifest, SDK, host, `/apps`, a sample app and the builders' guide.
- [x] Apps directory with wallet-signed reviews and a chain-checked "Used this app" badge (D-20).
- [x] Invite links on the web (D-32).
- [ ] Invite links in the phone app, with its next build.
- [x] Inviters earn 0.5% of what the people they brought swap, and ReeF nothing (D-33), 2026-12-30.
- [ ] Watch the first real swap that pays an inviter, and the first real payout to one: until then both have only been simulated.
- [ ] Phone build 0.5.0 (D-30, D-31): every screen drawn again, Add money, money links. The owner tries it on their own phone first; then `app-release.json` puts it behind "Install update" (0.4.0 until then). Still to do on a real phone, none of it run yet: connect to an app and sign one small transaction, make a feed profile, post, like, write a review, switch the second key on.
- [x] Feed go-live: a sponsor key in Vercel (Enoki). The Enoki portal's allowed-calls list needs nothing for the feed: the server names the allowed calls in each request.
- [ ] Mini apps next: run a real transaction through one on mainnet, the ATLANTIS registry as the list, sponsored transactions.
- [ ] **iPhones older than iOS 16.4 can't open ReeF at all** (found 2026-12-27, never worked): `@mysten/sui` has `static {}` blocks in a file every page needs. Adding it to `transpilePackages` lets them in, but it compiles the code that signs payments again, and iOS 15 has no `AbortSignal.timeout`, which that library calls after a payment. Do both in one release, and try a send, a money link and a claim on a real old iPhone first.
- [ ] A backup passkey for the mainnet wallet (`address_alias`), so a lost passkey isn't lost money.
- [x] Naira cash-out (D-14): Linq client, rules, order table, API routes and the Cash out screen in `/wallet`, with a rehearsal mode. Off until `LINQ_API_KEY` or `CASHOUT_MODE=mock` is set.
- [x] Add money (D-26): Linq onramp client, rules, two tables, `/api/onramp` and the `/wallet/add` screen, with a rehearsal mode. Off until `ONRAMP_MODE` is set.
- [x] Add money is live on the web since 2026-12-23 (`ONRAMP_MODE=live`), and the owner has used it.
- [ ] Turn on "Is this email yours?" (D-26): make a Google client for it alone (Web application; `https://intodreef.xyz/auth/native` as its only redirect address, no JavaScript origins), see that Google takes it, put its id in `GOOGLE_CLIENT`, add a line to `/docs`. Then give the phone app the same page.
- [x] Add money and money links on the phone app (D-30). In the code; people get them with the next build.
- [x] Claim links (D-27) on the web. The owner's first real one on mainnet was collected on 2026-12-26.
- [ ] Cash-out go-live: rehearse on production with your own wallet (`CASHOUT_MODE=mock` + `CASHOUT_MOCK_ALLOWED_OWNERS`), get the Linq key (register the webhook URL at signup), confirm Linq detects address-balance (gasless) deposits, get the full bank list (`nigerian-banks.json`; only the 15 banks in Linq's guide are listed), then one small real cash-out.
- [x] Wallet on the phone, on Android (passkeys there use the app's own domain association, #9).
- [ ] An iPhone build. The code is the same and has not run on one. It needs the Apple Team ID in `MOBILE_IOS_APP_ID` on Vercel, or neither passkeys nor money links open in the app.
- [x] Walrus blob ownership + renewal job (`services/indexer/src/walrus-renew.ts`; uploads `send_object_to` the blob owner, job calls `system::extend_blob`). Needs `WALRUS_RENEWER_SECRET_KEY` + `*_WALRUS_BLOB_OWNER` set in prod.
- [ ] **Walrus renewal in production (noted 2026-12-03, the owner said later).** Pictures uploaded today expire after about 53 days: `NEXT_PUBLIC_WALRUS_BLOB_OWNER` isn't set in Vercel, so uploads aren't ours to renew, and the renewal job only runs in the standalone indexer, which production no longer uses. To do: a fresh key for this (not the CLI key) with a little testnet SUI and WAL, the owner sets `NEXT_PUBLIC_WALRUS_BLOB_OWNER` and `WALRUS_RENEWER_SECRET_KEY` in Vercel, and a daily Vercel scheduled job that runs `walrus-renew`.

---

## Review checkpoint — DONE

Object model (D-1/D-2), module interfaces, and the Enoki flow were reviewed.
Decisions locked: **D-3** free SuiNS leaf-subname `<handle>.umbra.sui`; **D-7**
editable/deletable posts. Contract layer updated + re-tested (16/16).

Everything in the original "next slice" (testnet publish → core → indexer → ui →
web → mobile) has shipped. Open work is tracked in GitHub issues.
