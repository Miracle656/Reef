# Passkey recovery (`0x2::address_alias`)

A ReeF account is a zkLogin address tied to one Google account. Lose that
Google account and the address is gone, along with the profile, posts,
followers, handle and chats. #10 adds a **recovery passkey** (Face ID,
fingerprint, Windows Hello) that can sign **as the same address**, using Sui's
`address_alias` protocol feature. The address never changes, so nothing
migrates.

## How it works

- `0x2::address_alias::enable` gives the sender an `AddressAliases` object, a
  derived object of the system state `0xa`, so its id is
  `addressAliasesId(owner)` with no lookup needed. It starts as `{owner}`.
- `add(passkeyAddress)` puts the passkey in the set. From then on **only the
  listed keys** can sign transactions whose sender is `owner`. The zkLogin
  address stays listed, so day-to-day use is unchanged.
- Rotation (a lost phone) is `add(new)` + `remove(old)` in one PTB
  (`buildRotateAliasTx`), signed by any key still in the set.
- Gotchas: `enable` is its own transaction before any `add`. All four functions
  are `entry` (top-level PTB commands only). The set can't be emptied, and it
  holds at most 8 keys.

Code:

- `packages/core/src/contracts/address-alias.ts`: id derivation, `readAliasState`, `canSignFor`, and the tx builders
- `services/indexer/src/signer.ts`: `verifySignedBy`, the same rule for off-chain messages (likes, stories). A listed passkey can sign as the account, and a key rotated *out* can't.
- `services/indexer/src/passkeys.ts` + `RecoveryPasskey` table + tRPC `passkeyRecord` / `passkeysForOwner` / `accountsForPasskey`: stores `{credentialId, publicKey, address}` server-side. Add and remove are both signed by the account or one of its aliases.
- `apps/web/components/secure-account.tsx`: the "Recovery passkey" card (Settings + `/onboarding/secure`)
- Both sponsors allow-list `0x2::address_alias::{enable,add,remove,replace_all}`, so setup is gasless.

## Verified on testnet

`pnpm --filter @umbra/indexer alias:smoke` (2026-11-13, protocol 142, gas from
the self-run sponsor, so no account held SUI). `main` is an Ed25519 key standing
in for the zkLogin account:

| Step | Result |
|---|---|
| 1. main enables aliases | ✅ `AddressAliases` created at the derived id, `= {main}` |
| 2. main adds passkey A | ✅ `{main, A}` |
| 3. **passkey A sends as main** | ✅ the recovery path |
| 4. main still sends as itself | ✅ |
| 5. a stranger sends as main | ✅ rejected by validators ("Invalid user signature") |
| 6. passkey A rotates: add B, remove A (one tx) | ✅ `{main, B}` |
| 7. rotated-out passkey A sends as main | ✅ rejected |
| 8. passkey B sends as main | ✅ |

Passkeys there use the software authenticator (`services/indexer/src/dev`),
which produces the same WebAuthn signature format as a phone.

## Gate before turning it on

The web UI is behind `NEXT_PUBLIC_PASSKEY_RECOVERY=1` and **off by default**.
The protocol is proven with an Ed25519 owner. The one thing a script can't do
is sign in with Google. zkLogin has two address derivations (legacy and
current), so check that a real ReeF zkLogin account keeps signing after
`enable`. Do it **on the production URL** (passkeys are bound to the RP id; see
#9), and **only with a throwaway Google account**. If zkLogin signing ever broke
after `enable`, the `add` that follows is itself zkLogin-signed and would fail
too, leaving that test account with no working key.

1. Set `NEXT_PUBLIC_PASSKEY_RECOVERY=1` on a deploy at the RP id. Sign in with the throwaway Google account and onboard.
2. Settings → Recovery passkey → **Add a passkey**. This runs the `enable` tx, the `add` tx and the record. Both txs succeeding already proves zkLogin signs after `enable`.
3. Like a post and create a post. These are zkLogin-signed, and they must still work with aliases enabled.
4. If all of that passes, leave the flag on for everyone.

With `ENOKI_PRIVATE_API_KEY` set, `alias:smoke` also runs step 3 through Enoki
(step 3b), to confirm Enoki sponsors an aliased sender signed by a passkey.

## Next: using the passkey after losing Google

Adding the passkey is the safety net this PR ships. The sign-in flow that
*uses* it is the follow-up:

1. "Lost access to Google?" on a new device: `PasskeyKeypair.signAndRecover` twice, then `findCommonPublicKey`, gives the passkey address. `accountsForPasskey` then gives the account `X`.
2. Sign in with a **new** Google account, which gives zkLogin address `Y`.
3. The passkey signs **as X**: `buildAddAliasTx(X, Y)`, optionally rotating out the lost zkLogin address with `buildRotateAliasTx`. This is proven by steps 3 and 6 above.
4. The app then needs an "acting as" identity. When the signed-in Enoki address `Y` is an alias of `X`, `useSocialAccount()` returns `X`, and gasless txs use `sender = X` while `Y` signs. The self-run sponsor already handles this (step 3). Whether Enoki sponsors `sender ≠ signer` is the open question that step 3b answers.

## Quantum-safe keys in the alias set (rehearsed on devnet, 2026-12-09)

The alias set takes any address, so the same plumbing that adds a backup
passkey can hand an account to a quantum-safe key later. Sui's key type for
that is ML-DSA-65 (`MLDSA65Keypair`, in `@mysten/sui` since 2.36). On
2026-12-09 it is on for devnet, testnet and, since that day's upgrade to
protocol 145, **mainnet** too. No audit of it has been published, so ReeF
does not offer it to users yet.

`pnpm --filter @umbra/indexer pq:rehearsal` runs the whole hand-over with
throwaway keys. `account` is a software passkey standing in for a ReeF wallet,
`hybrid` is a 2-of-2 multisig of that passkey and an ML-DSA-65 key, and a
separate sponsor key pays the gas, so the account never holds SUI. Devnet,
protocol 146:

| Step | Result |
|---|---|
| 1. account turns aliases on, 2. adds hybrid | ✅ `{account, hybrid}` |
| 3. **hybrid sends as account** (sponsored) | ✅ signature 5,593 B |
| 4. hybrid signs a personal message as account | ✅ verifies; `canSignFor` allows it |
| 5. only the ML-DSA half signs | ✅ rejected ("Insufficient weight=1 threshold=2") |
| 6. passkey alone still sends | ✅ signature 284 B |
| 7. hybrid removes the passkey's own address | ✅ `{hybrid}` |
| 8. passkey alone sends | ✅ rejected ("Required Signature from … is absent") |
| 9. hybrid still sends | ✅ |
| 10. hybrid adds a plain ML-DSA-65 address, 11. it sends as account | ✅ signature 5,262 B |

What it settles: a passkey and an ML-DSA-65 key do work together as one
multisig member set, sponsored transactions accept it, and off-chain messages
verify with the SDK we already have. A whole transaction stays near 6 KB, well
under the 16 KB gasless limit.

What it does not settle:

- **Testnet and mainnet.** Testnet's faucet turns scripts away. Run it there
  with `PQ_NETWORK=testnet SPONSOR_SECRET_KEY=<a throwaway key funded at faucet.sui.io>`.
- **Where the ML-DSA key lives.** Decided 2026-12-09: behind the passkey. See
  the next section.
- **Step 7 is one-way.** Never remove the passkey's own address until the new
  signer has sent a transaction as the account (step 3 before step 7).
- ReeF's sponsors and the app's "who am I signing as" code have not been run
  with a multisig signer.

## The quantum-safe key comes from the passkey itself (`prf`)

A passkey can't hold an ML-DSA key, but it can give a secret while it signs
(the WebAuthn `prf` extension): 32 bytes, the same every time, only from this
passkey and only after Face ID or a fingerprint. `packages/core/src/passkey/quantum.ts`
uses those bytes as the ML-DSA-65 seed, so **one prompt** gives the passkey
signature and the quantum-safe one, combined as the 2-of-2 hybrid
(`signTransactionHybrid`). Nothing is stored and there is no phrase.

Proven 2026-12-09 in headless Chromium with its virtual authenticator, through
ReeF's own passkey code, against devnet: the key is the same on every prompt;
the passkey adds the hybrid; one prompt then signs as the wallet (5.6 KB); the
hybrid removes the passkey's own address; the passkey alone is refused.

The screen is `/settings/quantum` on the web (a preview, listed in the profile). It checks the passkey, switches the hybrid
on (`enable`, then `add`), and from then on `useWalletSigner` signs every wallet
transaction with both keys. Retiring the passkey-only key, bringing it back and
turning the whole thing off are there too. Run end to end 2026-12-10 in headless
Chromium against devnet (`NEXT_PUBLIC_DEV_WALLET_NODE`), including an ordinary
Send from a two-key wallet. On 2026-12-09 23:24 UTC the owner switched it on for a real mainnet wallet
with a real passkey (one made before `prf` was asked for at creation, and it
still gave the secret), and sent a payment signed with both keys (5,583 B).

Known limits:

- **Old passkeys may not give a secret.** Chromium's authenticator gave none
  for a passkey made without `prf` asked for at creation. Since 2026-12-09 the
  web app asks at creation. Whether iCloud Keychain and Google Password Manager
  give one for ReeF passkeys made earlier has to be tried on a real phone, on
  intodreef.xyz.
- **It is not a backup.** Both keys come from the one passkey.
- **The key is in the page's memory while it signs**, unlike the passkey's own
  key, which never leaves the device's secure store.
- The phone app's passkey code does not ask for the secret yet.
