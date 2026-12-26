# Claim links

Money packed into a web address. Someone in ReeF puts dollars, SUI or both into a link and
sends it in any chat; whoever opens it moves the money to a wallet, making one on the spot if
they have none.

The rules are `claimLink` in `@umbra/core` (`packages/core/src/claim-link`). This page is the
format, for anyone who has to read or rebuild it.

## Where the money is

At a Sui address nobody has used before: a multisig, threshold 1, of two public keys, in this
order, weight 1 each.

| Member | Scheme | Who holds the private key |
|---|---|---|
| the link's key | Ed25519 | whoever has the whole link |
| the sender's passkey | Passkey (secp256r1) | the sender's phone or computer |

Either can move everything, alone. So the holder can claim, and the sender can take unclaimed
money back from any device they can open their wallet on. There is no contract, no expiry, no
ReeF key and no ReeF server in it.

## The web address

```
https://intodreef.xyz/c/<id>#<key>0<words>
```

| Part | What it is |
|---|---|
| `id` | base58 of 67 bytes: version `1`; the look (bits 0 to 5 the card's `code` in `claimLink.CARDS`, bit 7 "don't show the amount in the preview"); the link's public key (32); the passkey's public key (33). Public. The address is worked out from the keys, so a link can't be pointed at someone else's account to borrow its balance for a picture. |
| `key` | base58 of 17 bytes: version `1`, then the 16-byte secret. **This is the money.** |
| `0` | keeps the key and the words apart; base58 has no zero. Left out with the words. |
| `words` | optional, base58: one length byte, the sender's name, then the note (UTF-8). |

That is the long form, and it needs nobody: everything is in it. What the app hands over is the
short form of the same link, about 58 characters whatever the note says:

```
https://intodreef.xyz/c/<code>#<key>
```

| Part | What it is |
|---|---|
| `code` | 11 characters: base58 of the first 8 bytes of SHA-256 of `reef claim link 1:` followed by the long form's `id`, filled up on the left with `1`. |
| `key` | the same key as in the long form. |

ReeF keeps one row per code (`ClaimShort`): the `id`, and the name and note locked with AES-GCM
under a key made from the secret (HKDF-SHA-256, no salt, info `reef claim link words 1`; the first
12 bytes are the IV, the `id` is the additional data). ReeF never has the secret, so the whole
table opens no link and shows no note. A code is worked out and not handed out, so the browser
checks what it gets back: a wrong row can stop a short link from opening, never send its holder to
another one. The first row for a code stays, and a row is only taken for a link that holds money,
so filling the table with rubbish costs a real link each time.

**The price of being short:** a short link opens only while ReeF can look its code up. If a code
can't be kept, the app hands over the long form. If the table is out of reach later, the page says
so and keeps asking. The sender can always take the money back: that needs neither form.

Everything after `#` stays in the browser: it is not sent to ReeF or anyone else. The exception is a
chat app or link checker that spells the `#` as `%23`, which makes it part of the address a server
sees. The app repairs such a link and it still opens, but its key may then be in a server's log.

The link's private key is SLIP-0010 (Ed25519) from the 16-byte secret on the path
`m/44'/784'/0'/0'/0'`.

The shape is what chat apps leave alone: letters and digits only, no `?`, one `#`, and 300
characters at most (iMessage and Signal stop seeing a link a little past that, so the form refuses
a longer note). Never share one through a web page such as `wa.me`: that hands the whole link,
key included, to someone's server. Never put `rel=canonical` on the page: phones share that
address instead, without the key.

## What it can't do

- It opens for whoever takes it first. It can't tell the right person from someone who saw the chat.
- The sender can take it back until someone takes it.
- The sender's name and note are typed by the sender. ReeF filters them but can't vouch for them.
- A link's keys are not quantum-safe, whatever the sender's wallet uses, so links hold small amounts
  for a short time: at most $500 and 100 SUI (`MAX_LINK_DOLLARS`, `MAX_LINK_SUI`).

## The picture

`/api/claim/card?id=<id>` draws it from shapes (`apps/web/lib/claim-art/poster.ts`); the page a link
opens on is the same poster. The amount is read from the chain each time, so nobody can put a number
on it, and an empty link's picture promises nothing.

## Making one costs nothing for dollars

A dollar-only link is one `0x2::balance::send_funds`, which Sui runs for free. The transaction
also carries the link's public key as an input nothing uses. Sui allows a free transfer exactly
one spare input of at most 32 bytes, which is what an Ed25519 public key is
(`gasless_max_unused_inputs`, `gasless_max_pure_input_bytes`). A link is never made without it: one
that couldn't be found again from the chain could lose the sender's money with their phone. If Sui
ever changes the rule, making dollar links fails with a message until the app is updated. Links
already made still open.

That spare input is how a wallet lists its own links anywhere. For each transaction it sent:
take the passkey's public key from the signature and each 32-byte spare input, work out the
address they make together, and see whether the transaction paid it. No tag, no database, and no
way to fake one.

SUI goes in as one coin object, because it has to pay for its own claim (about 0.0001 SUI on
mainnet) and be handed over whole.

## Claiming

One transaction from the link's address, signed by the link's key: every dollar balance by
`send_funds` (free), and the SUI coin, which pays the fee and is transferred whole. Nothing stays
behind. Strangers can send dust to any address, so a claim takes at most 16 loose coins of a kind,
the richest first, ignores SUI too small to pay for its own move, and never touches coins the
wallet doesn't know.

## If ReeF is gone

The long form is enough. (A short one also needs its row: the `id` it stands for. Without it the
money can still be taken back by the sender's passkey.) With Node and `@mysten/sui`:

```js
import { Ed25519Keypair, Ed25519PublicKey } from "@mysten/sui/keypairs/ed25519";
import { PasskeyPublicKey } from "@mysten/sui/keypairs/passkey";
import { MultiSigPublicKey } from "@mysten/sui/multisig";
import { fromBase58 } from "@mysten/sui/utils";

const url = new URL(theLink);
const id = fromBase58(url.pathname.split("/").pop());
const secret = fromBase58(url.hash.slice(1).split("0")[0]).slice(1);
const key = Ed25519Keypair.deriveKeypairFromSeed(secret);
const shared = MultiSigPublicKey.fromPublicKeys({
  threshold: 1,
  publicKeys: [
    { publicKey: new Ed25519PublicKey(id.slice(2, 34)), weight: 1 },
    { publicKey: new PasskeyPublicKey(id.slice(34)), weight: 1 },
  ],
});
// the money is at shared.toSuiAddress(); sign for it with
// shared.combinePartialSignatures([(await key.signTransaction(bytes)).signature])
```

## Checking it

| Command | What it does |
|---|---|
| `pnpm --filter @umbra/core test` | the rules, with fixed values that must never change |
| `pnpm --filter @umbra/indexer claim:probe` | asks mainnet whether it would run our links now, and for free. Read only, spends nothing |
| `pnpm --filter @umbra/indexer claim:rehearsal` | makes, claims, races, dusts and takes back links on devnet with real signatures |
