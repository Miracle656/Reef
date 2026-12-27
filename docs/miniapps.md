# ReeF Mini Apps

A mini app is a web page that ReeF opens inside itself. The user already has an
account and a wallet in ReeF, so your app gets a signed-in user with no wallet
install, no seed phrase and no "connect wallet" pop-up from an extension.

This is an open protocol, not a list ReeF controls. If your site serves a
manifest, anyone can open it in ReeF by typing its address. Protocol version: **1**.

- Live host: <https://intodreef.xyz/apps>
- Sample app (one HTML file, view source): <https://reef-web-one.vercel.app/miniapp/hello.html>
- SDK: <https://intodreef.xyz/miniapp/sdk.js> (types: `sdk.d.ts` beside it)

## The three parts

1. **A manifest** on your site says what the app is.
2. **A message channel** between your page and ReeF (`window.postMessage`), which the SDK wraps.
3. **ReeF as a Sui wallet.** The SDK registers ReeF through the Wallet Standard, so an app that uses `@mysten/dapp-kit` works unchanged.

## 1. The manifest

Serve this JSON at `https://<your-site>/.well-known/reef-miniapp.json`:

```json
{
  "version": "1",
  "name": "My App",
  "description": "One sentence about what it does.",
  "homeUrl": "/",
  "iconUrl": "/icon.png",
  "category": "defi",
  "networks": ["mainnet"],
  "developer": { "name": "Your name or team" }
}
```

| Field | Required | Notes |
|---|---|---|
| `version` | yes | `"1"` |
| `name` | yes | up to 40 characters |
| `homeUrl` | yes | the page ReeF opens. Must be on the same site as the manifest (a path like `/app` is fine). |
| `description` | no | up to 200 characters |
| `iconUrl` | no | square image, same site |
| `category` | no | free text, e.g. `defi`, `games`, `social`, `tools` |
| `networks` | no | `mainnet` and/or `testnet`. Default `["mainnet"]`. ReeF refuses a transaction for a network that isn't listed. |
| `developer.name` | no | shown under the app's name |

Rules ReeF applies:

- One app per site (origin). The site is the app's identity: users see it on every approval.
- Https only. (`http://localhost` works with a ReeF running on your own computer.)
- The manifest is fetched by ReeF's server: no redirects, 5 seconds, 64 KB.
- Your page must allow being framed. Don't send `X-Frame-Options: DENY`; if you use `Content-Security-Policy: frame-ancestors`, include `https://intodreef.xyz`.

In ReeF's phone app none of this is needed: the app opens your site in its own browser and adds the SDK for you, so a site with a standard Sui wallet list already works there. The manifest and the script tag are what make you a mini app on the web.

## 2. The SDK

```html
<script src="https://intodreef.xyz/miniapp/sdk.js"></script>
<script>
  const ctx = await reef.ready();            // call once your page has loaded
  const user = await reef.connect();         // { address, publicKey }
  const { signature } = await reef.signPersonalMessage("Sign in to My App");
  const { digest } = await reef.signAndExecuteTransaction({ transaction: tx });
</script>
```

Or as a module: `import { reef } from "https://intodreef.xyz/miniapp/sdk.mjs"`.

| Call | What happens | Resolves |
|---|---|---|
| `reef.ready()` | Tells ReeF the page is up. | the context (below) |
| `reef.getContext()` | | `{ host, network, networks, theme, user }`. `user` is `null` until the user has connected. |
| `reef.connect()` | The user is asked once to share their address. Remembered for your app. | `{ address, publicKey }` |
| `reef.signPersonalMessage(message)` | The user sees the message and signs. `message` is a string or `Uint8Array`. | `{ bytes, signature }` (base64) |
| `reef.signTransaction({ transaction, chain? })` | The user reviews and signs. Nothing is sent. | `{ bytes, signature }` |
| `reef.signAndExecuteTransaction({ transaction, chain? })` | The user reviews and signs, ReeF sends it. | `{ digest, bytes, signature, effects }` |
| `reef.openUrl(url)` | The user is asked to open a link in a new tab. | |
| `reef.close()` | Closes your app. | |
| `reef.on("accountChanged" \| "themeChanged", fn)` | | an unsubscribe function |

`transaction` is a `Transaction` from `@mysten/sui` (anything with `toJSON()`) or its JSON string. Leave the sender and gas unset: ReeF fills them in for the user. `chain` is `"sui:mainnet"` or `"sui:testnet"`. Left out, it is the network the user's wallet is on when your manifest lists it, otherwise the first network your manifest lists.

Outside ReeF, `reef.isInReef` is `false`, every call rejects with `not_in_reef`, and no wallet is registered, so the same page still works as a normal website.

### Errors

Every rejection is an `Error` with a `code`:

`not_in_reef`, `rejected` (the user said no), `no_account` (nobody is signed in), `not_connected` (call `connect()` first), `invalid_request`, `simulation_failed` (the network refused the transaction when ReeF tried it out; the message says why), `execution_failed`, `unknown_outcome` (it was signed and sent, and the network's answer got lost: it may have worked, so look up the error's `digest` before you ask again), `busy` (one request at a time), `unsupported_method`.

A person can tuck your app away at the bottom of the screen while it keeps running. A question you ask then isn't put over what they are doing: your app's bar says "Waiting for your answer" and the question is there when they bring the app back. So a request can stay open for a long while; don't time it out.

## 3. With dapp-kit

Load the SDK script before your app starts. Inside ReeF, a wallet named **ReeF** appears in `useWallets()` / the connect button, with `sui:signPersonalMessage`, `sui:signTransaction` and `sui:signAndExecuteTransaction`. A silent `connect` (dapp-kit's auto-connect) succeeds when the user has connected before.

To skip the wallet picker inside ReeF:

```ts
const wallets = useWallets();
const { mutate: connect } = useConnectWallet();
useEffect(() => {
  const reefWallet = wallets.find((w) => w.name === "ReeF");
  if (reefWallet) connect({ wallet: reefWallet });
}, [wallets]);
```

## What the user sees, and what you can't do

- The account is a passkey, so **every signature is a device prompt** (fingerprint, face, screen lock). Ask for as few as you can.
- Before a transaction is signed ReeF builds it, tries it out on the network and shows the user what coins would leave or arrive and the fee. A transaction that fails that trial is never offered for signing.
- The user pays their own gas, in SUI, unless you pay it. Sending USDC or USDSUI with `0x2::balance::send_funds` alone costs no gas on Sui.
- **Sponsored transactions:** pass the sponsor's finished transaction (sender, gas owner, payment, budget and price all set, as Enoki returns it) to `signTransaction`. ReeF signs those exact bytes and returns the signature; you send it with the sponsor's. `signAndExecuteTransaction` refuses a sponsored transaction.
- Your page runs in a sandboxed frame on your own origin. It can't read anything of ReeF's.
- A message with a line that begins with `ReeF:` or `Umbra:` is refused with `invalid_request`. Those are ReeF's own confirmations, and signing one would let your server act as the user.
- The user can disconnect your app at any time.

## The wire format

If you'd rather not use the SDK. Every message is an object with `reef: 1`.

```
app  → host   { reef: 1, id: 1, method: "hello", params: { sdk, url } }
host → app    { reef: 1, id: 1, result: { host, network, theme, user } }
host → app    { reef: 1, id: 2, error: { code, message } }
host → app    { reef: 1, event: "accountChanged", data: user | null }
```

- Send to `window.parent`. The first message (`hello`) may use target origin `"*"`; after the reply, address the host's origin only and ignore messages from any other origin. The SDK trusts `https://intodreef.xyz` (add others with `reef.init({ hosts: [...] })` before `ready()`).
- Methods and params: `hello`, `ready`, `connect`, `signPersonalMessage { message: base64 }`, `signTransaction { transaction: json, chain }`, `signAndExecuteTransaction { transaction: json, chain }`, `openUrl { url }`, `close`.
- The host only listens to the frame it opened, and only while that frame is on the manifest's origin.

## Getting listed

Opening by address needs nobody's permission. To appear in the Apps list, open a pull request adding your site to [`apps/web/lib/miniapps.json`](../apps/web/lib/miniapps.json). An on-chain registry (the ATLANTIS dApp registry, with reviews from wallets that used the app) is planned to replace that file.

## Not in version 1

Notifications, opening a mini app from a post in the feed, the on-chain registry, and the phone app as a host.
