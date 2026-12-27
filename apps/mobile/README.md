# The phone app

ReeF's wallet, its feed and a browser for Sui apps, on Android and iPhone from one code base:
Expo SDK 54, React Native 0.81 and Expo Router. The web app is the reference. Everything that
touches money or the chain is shared with it, in [`@umbra/core`](../../packages/core), and so are
the look's colours, signs and letter measures, in [`@umbra/ui`](../../packages/ui).

> The codename in code is still **`umbra`** (`@umbra/*` packages, `UMBRA_*` env vars, the
> `umbra://` scheme and the app's id).

- **To work on it:** [`CONTRIBUTING.md`](CONTRIBUTING.md) says how to run it on an emulator, how a
  screen is made, and what to check.
- **Why it is the way it is:** [`CLAUDE.md`](../../CLAUDE.md), above all D-15 (passkeys), D-21 (the
  app browser), D-22 (the feed) and D-30 (the look).
- **What is out:** the newest build people can install is in
  [`app-release.json`](../web/lib/app-release.json). It is in no store yet.
