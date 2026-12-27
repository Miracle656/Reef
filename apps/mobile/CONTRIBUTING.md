# Working on the phone app

The phone app is ReeF's web app drawn again for a phone. The web is the reference: what a screen
does, what it says and what it refuses are the same on both, and a change to one usually belongs in
the other. What touches money or the chain is never written here: it is shared code, and the
screens only draw it.

## Where things are

| Path | What it is |
|---|---|
| `app/` | A file for each screen (Expo Router). |
| `components/kit/` | The pieces every screen is made of. `index.ts` lists them; the comment above each says what it is for. |
| `components/` | Larger pieces that a few screens share. |
| `lib/` | The app's own wiring: the passkey, the server's addresses, what the phone keeps. |
| `dev/` | Stand-ins for development. No build people install carries them. |
| `plugins/` | Changes to the Android project, made when it is built. |
| [`packages/core`](../../packages/core) | **The rules.** Building, trying out and signing payments, swaps, orders, links, posts. Use it; don't copy it. |
| [`packages/ui`](../../packages/ui) | The colours, the signs, the measures of the large letters and the money link's cards, for web and phone alike. |

`app/trade.tsx`, `messages`, `predict`, `asset` and `auth.tsx` belong to an older app that signed in
with Google. The wallet never shows them (`SOCIAL_EXTRAS` in `lib/config.ts`). Leave them as they are
unless an issue asks for them.

## Run it

It needs a development build, not Expo Go: passkeys, the camera and the web view are native.

1. Node 22, pnpm 10 and Android Studio with an emulator. Then `pnpm install` at the top of the repo.
2. Make `apps/mobile/.env.local`:

   ```bash
   EXPO_PUBLIC_WALLET_ONLY=1
   EXPO_PUBLIC_SUI_NETWORK=testnet
   # the feed: packageId and registryId in packages/move/deployments/testnet.json
   EXPO_PUBLIC_UMBRA_PACKAGE_ID=
   EXPO_PUBLIC_UMBRA_REGISTRY_ID=
   ```

3. Build it, put it on the emulator and start the bundler:

   ```bash
   REEF_SOFT_PASSKEY=1 pnpm --filter mobile android
   ```

   After that, `REEF_SOFT_PASSKEY=1 pnpm --filter mobile start` is enough until a native package
   changes.

**`REEF_SOFT_PASSKEY=1` is needed on your own builds.** A real passkey is tied to `intodreef.xyz` and
to the key the app was signed with, so a build signed on your computer can't make one. With it a
software passkey answers instead (`dev/soft-passkey.ts`), and everything else is the app's real code.
Never keep real money in a wallet made that way.

### Practising with money that isn't real

These are read in a development build only:

| Setting | What it does |
|---|---|
| `EXPO_PUBLIC_DEV_WALLET_NODE`, `EXPO_PUBLIC_DEV_DOLLAR` | Another Sui node (devnet's, say) and the type of a coin of your own that counts as the dollar. Payments are really signed and really sent, with money that is worth nothing. |
| `EXPO_PUBLIC_WALLET_API_URL` | A copy of the web app on your computer. `adb reverse tcp:3000 tcp:3000` lets the emulator reach it as `http://localhost:3000`. |
| `EXPO_PUBLIC_DEV_FEED` | One local server in place of the feed's node and picture store, so posting can be tried without posting. |
| `EXPO_PUBLIC_WALLET_PREVIEW` | An address to show the wallet for, look-only. Nothing can be signed. |

In that copy of the web app, `CASHOUT_MODE=mock` and `ONRAMP_MODE=mock` rehearse cash-out and add
money: no bank, no payment partner. Start it with `DATABASE_URL=postgresql://127.0.0.1:1/none`, or it
talks to whatever database its env file names. With no database, `CASHOUT_STORE=memory`,
`ONRAMP_STORE=memory`, `SHOP_STORE=memory` and `CLAIM_SHORT_STORE=memory` keep orders, shops and short
links in memory for as long as it runs.

## How a screen is made

The look is one rule for each thing (D-29 and D-30 in [`CLAUDE.md`](../../CLAUDE.md)):

- **One colour for each job.** Send is always one, Cash out another (`TONE` in `@umbra/ui/tones`). A
  screen that does one thing is a `Job`: its colour on top with the one large thing on it, the rest
  underneath, and the button pinned to the foot. A pop-up is a `Sheet`, the end of a payment is
  `Finished`, and a screen that is loading or can't load is `JobSkeleton` or `JobStuck`.
- **Words are `T`, and the large thing is `Big`** (or `Amount`, `Words`, `Sentence`). Large type keeps
  its own shape: it gets smaller when it is longer, and is never stretched or squeezed to fit.
- **On a colour everything is ink**, in light and in dark. `OnTone` does that for what is inside it,
  and `useGround()` gives the right colours for wherever something stands. Don't name a colour by hand.
- **Amounts are typed on the app's own `Pad`**, so the screen never jumps. `useShort` and `useTiny` say
  when a phone is too small for everything at once.
- **The phone's back button** goes a step back, not out: give `Job` an `onBack`. While something is
  being signed or sent, `held` stops both ways out.
- **Signs are drawn** (`Glyph`), never emojis.

## Money

- Use what `@umbra/core` has. A payment is built, tried out on the network, shown, and then exactly
  those bytes are signed.
- Amounts are whole numbers of the coin's smallest unit (`bigint`), never decimals.
- Nothing can be pressed twice while a payment is on its way.
- Sign and send through `signAndRun` in `lib/wallet-actions.ts` (`wallet.runSigned` in core), never on your
  own: when the answer gets lost it asks the network whether the payment arrived, and nothing is paid
  twice. Give it a `what` (`order:…`, `cashout:…`) for a thing that must happen once only, and show the
  words of its errors as they are (D-31 in [`CLAUDE.md`](../../CLAUDE.md)). After an error,
  `wallet.mayArrive(bytes)` says what to do with what you built: while it may still arrive, try the same
  bytes again; otherwise build afresh.
- To try that, cut the answer off: send the emulator's traffic through a proxy of your own that takes the
  payment and hangs up.
- A refresh that fails never clears a screen: `isError` only counts when there is no `data`.
- What a server says is checked before it is used: the coin, the address, the amount.

## Things that have cost us an afternoon

- `app.json`'s `./plugins/text-width` keeps Android measuring text its older way. Without it the last
  word of a button vanishes on Android 15 and later.
- `./plugins/left-to-right` keeps a phone set to Arabic or Hebrew from mirroring the app, and the digits of
  a balance with it. `android/` is made from these plugins: a change to one needs a new build to be seen.
- The naira sign isn't in our typeface. `lib/letters.tsx` lends it, but only to words that stand
  directly in a `T`.
- The app has no gesture handler at its root: a drag is a `PanResponder`.
- `Clock` (in the kit) sets the colour of the phone's own clock. The last one drawn wins, so a screen
  has one and no other `StatusBar`.
- A photo from the phone's own picker carries the place it was taken. `lib/picture.ts` draws it again
  before it is posted, which leaves that behind. Never upload the picked file itself.
- `lib/reef-sdk-source.ts` is a copy of the web's mini app script. Change
  `apps/web/public/miniapp/sdk.js`, then run `pnpm --filter mobile sdk:sync`.
- `patches/react-native-webview@….patch` (at the top of the repository) keeps the camera, which the app
  may use to scan codes, away from the sites opened in it. It goes in with `pnpm install`, with the pnpm
  that `package.json` names: version 9 writes its checksum differently and refuses. Restart the bundler
  after an install.

## Before you open a pull request

- `pnpm --filter mobile typecheck`, and `pnpm --filter @umbra/core test` if you changed the shared code.
- Look at the screen on an emulator: in light and in dark, with the phone's back button at every step,
  and on a small phone:

  ```bash
  adb shell wm size 720x1280 && adb shell wm density 320   # 360 by 640
  adb shell wm size reset && adb shell wm density reset
  ```

- The iPhone app comes from the same files: nothing that only Android has without asking
  `Platform.OS` first.
- Say what you ran and what you didn't. A picture of the screen says more than a description.

Builds people install are made by the maintainers.
