# Allowances (`0x2::allowance`)

Sui's native allowance lets a wallet (the funder) allow one named address (the
spender) to take one coin from the wallet's **address balance**, up to a limit,
without a further signature from the wallet. It is on for mainnet, testnet and
devnet (flag `enable_allowances`, mainnet since protocol 138). ReeF does not
offer it yet; this file records what is known and proven.

## Rules that shape any ReeF feature

- A grant must be limited in amount (a total, or so much per period) and in
  time (an expiry, or a per-period limit). Terms can't be edited: revoke and
  grant again.
- Granting moves and reserves nothing. Money leaves only when the spender takes
  it, and a take fails if the balance is short.
- It reaches the address balance only, never coin objects. Dollars from a swap
  arrive as a coin object, so they must be moved (`0x2::coin::send_funds` to
  self) before an allowance can use them.
- The spender signs and pays gas for each take. The grant and the revoke are
  signed by the wallet, so each is one passkey prompt and needs gas.
- The wallet's grants are found by listing its `AllowanceCap` objects. The
  module emits no events.

## What ReeF does today

`apps.refusedAppCall` (`packages/core/src/apps/request.ts`) refuses a mini app
or site that asks the wallet to sign `0x2::allowance::*` (other than spending
or revoking) or `0x2::address_alias::*`. Signing a grant moves no coins, so the
approval sheet would have shown nothing leaving.

## Proven on devnet (2026-12-09, protocol 146)

`pnpm --filter @umbra/indexer allowance:smoke`: throwaway keys, the funder is a
software passkey, a faucet-funded key pays the funder's gas.

| Step | Result |
|---|---|
| 1. funder grants 0.1 SUI a minute, 0.3 in all, one hour | ✅ cost 0.0072 SUI (mostly storage); balance untouched |
| 2. the grant is found from the funder's address alone | ✅ one `AllowanceCap` |
| 3. spender takes 0.1 SUI | ✅ cost 0.0011 SUI, paid by the spender |
| 4. spender takes 0.1 more in the same minute | ✅ rejected (`EExceedsRateLimit`) |
| 5. a stranger takes 0.01 | ✅ rejected ("sender is not the spender") |
| 6. funder's balance down by exactly 0.1 | ✅ |
| 7. funder revokes | ✅ 0.0052 SUI of storage comes back |
| 8. spender takes after the revoke | ✅ rejected (the allowance is gone) |

Not run: mainnet, USDC, a real passkey, an app-bound allowance, and a spend
across the end of a period.
