import { passkey } from "@umbra/core";
import { passkeyMessage, passkeysSupported, walletPasskeyProvider } from "./passkey";
import { trpc } from "./trpc";

/**
 * Bind a passkey wallet that is on this phone to the signed-in account.
 *
 * The browser links a wallet through its wallet extension; a phone has none, so the
 * wallet that can prove itself here is a ReeF passkey wallet. The person picks the
 * passkey (two prompts, because a passkey never hands its key out: see `findPasskey`
 * in core), then signs the link with it (a third). The indexer checks the signature
 * the same way it does for a web link.
 *
 * Resolves the linked wallet's address. Throws an Error whose message is a sentence
 * for the screen.
 */
export async function linkPasskeyWallet(owner: string): Promise<string> {
  if (!passkeysSupported()) throw new Error("Passkeys aren't available in this build of the app.");
  const provider = walletPasskeyProvider();
  let wallet: passkey.PasskeyWallet;
  try {
    const search = passkey.findPasskey(provider);
    await search.first();
    wallet = await search.second();
  } catch (e) {
    throw new Error(passkeyMessage(e, "find"));
  }
  let link: Awaited<ReturnType<typeof passkey.signWalletLink>>;
  try {
    link = await passkey.signWalletLink(wallet, provider, owner);
  } catch (e) {
    throw new Error(passkeyMessage(e, "confirm"));
  }
  const { ok } = await trpc.linkWallet.mutate(link);
  if (!ok) throw new Error("The signature didn't check out, so nothing was linked. Try again.");
  return wallet.address;
}
