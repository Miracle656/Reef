# apps/mobile — ReeF (Expo)

> Packages are `@reef/*`, env vars are `REEF_*` (old `UMBRA_*` names still read as a
> fallback), and the mobile scheme/bundle id are `reef://` / `app.reef.mobile`.


Expo (React Native) + Expo Router + NativeWind. Uses `@mysten/sui` core + Enoki
for auth (not dapp-kit). Same feature set as web, sharing 100% of `@reef/core`.

Status: most web features are ported, including messages; swaps are not wired
yet. Parity is tracked in issue #1. See `CONTRIBUTING.md` to work on the app.
