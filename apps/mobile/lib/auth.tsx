import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import * as AuthSession from "expo-auth-session";
import * as WebBrowser from "expo-web-browser";
import * as SecureStore from "expo-secure-store";
import { passkey, wallet } from "@umbra/core";
import { GOOGLE_CLIENT_ID, NETWORK, OAUTH_REDIRECT_URL, WALLET_ONLY, WALLET_PREVIEW, isAuthConfigured, walletConfig } from "./config";
import { enokiFlow } from "./enoki";
import { forgetReactionSession } from "./reaction-session";
import { passkeyMessage, passkeysSupported, walletPasskeyProvider } from "./passkey";
import { forgetCashoutSessions } from "./wallet-actions";
import { forgetLinks } from "./kept-links";
import { forgetOnrampSessions } from "./onramp";
import { walletClient } from "./wallet-client";

/** Where the phone remembers which passkey wallet is open. Nothing in it is secret. */
const WALLET_KEY = "reef.wallet.passkey";

WebBrowser.maybeCompleteAuthSession();

type AuthState = {
  address: string | null;
  /** whether it has been read yet which wallet is open on this phone: until then, no address says nothing */
  known: boolean;
  loading: boolean;
  configured: boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  /** how people sign in here: a passkey when this build is the wallet, Google otherwise */
  mode: "passkey" | "google";
  /** Make a new passkey wallet. Resolves when it is open; throws with a sentence for the screen. */
  createWallet: () => Promise<void>;
  /** Open a wallet whose passkey is already on this phone (two prompts). */
  openWallet: () => Promise<void>;
  /** the open passkey wallet, for signing; null in the Google app and in a development preview */
  passkeyWallet: passkey.PasskeyWallet | null;
  /** Re-read the Enoki session into state (used by the /auth deep-link route). */
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

// The app deep link the in-app browser waits for to close (umbra://auth).
const appReturnUrl = AuthSession.makeRedirectUri({ scheme: "umbra", path: "auth" });
// What Google/Enoki redirect to: the HTTPS bounce page if configured, else the
// app deep link directly (only works in custom dev builds, not a Google Web
// client). The bounce page forwards the token to appReturnUrl.
const oauthRedirectUrl = OAUTH_REDIRECT_URL ?? appReturnUrl;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [address, setAddress] = useState<string | null>(null);
  const [known, setKnown] = useState(false);
  const [loading, setLoading] = useState(false);
  const [passkeyWallet, setPasskeyWallet] = useState<passkey.PasskeyWallet | null>(null);

  const refresh = useCallback(async () => {
    if (WALLET_ONLY) {
      // Development only: look at the wallet screens for an address without a passkey, whatever wallet
      // is kept here. Read-only by nature: there is no key to sign anything with.
      const preview = __DEV__ ? WALLET_PREVIEW : null;
      const saved = preview ? null : passkey.parsePasskeyWallet(await SecureStore.getItemAsync(WALLET_KEY).catch(() => null));
      setPasskeyWallet(saved);
      setAddress(preview ?? saved?.address ?? null);
      return;
    }
    // Restores a persisted session on cold start; null if expired/none, in which
    // case we treat the user as signed out so stale state can't linger.
    const session = await enokiFlow.getSession();
    setAddress(session ? enokiFlow.$zkLoginState.get().address ?? null : null);
  }, []);

  useEffect(() => {
    void refresh()
      .catch(() => undefined)
      .then(() => setKnown(true));
  }, [refresh]);

  const signIn = useCallback(async () => {
    if (!isAuthConfigured) throw new Error("Set EXPO_PUBLIC_ENOKI_PUBLIC_API_KEY + GOOGLE_CLIENT_ID");
    setLoading(true);
    try {
      const url = await enokiFlow.createAuthorizationURL({
        provider: "google",
        clientId: GOOGLE_CLIENT_ID!,
        redirectUrl: oauthRedirectUrl,
        network: NETWORK,
        // Carry the app's deep link in `state` so the HTTPS bounce page knows
        // where to forward the token (the device URL is dynamic in Expo Go).
        extraParams: { state: appReturnUrl },
      });
      const result = await WebBrowser.openAuthSessionAsync(url, appReturnUrl);
      if (result.type === "success") {
        const hash = result.url.split("#")[1] ?? result.url.split("?")[1] ?? "";
        await enokiFlow.handleAuthCallback(hash);
        await refresh();
      }
    } finally {
      setLoading(false);
    }
  }, [refresh]);

  const signOut = useCallback(async () => {
    if (WALLET_ONLY) {
      const saved = passkey.parsePasskeyWallet(await SecureStore.getItemAsync(WALLET_KEY).catch(() => null));
      await SecureStore.deleteItemAsync(WALLET_KEY).catch(() => undefined);
      forgetCashoutSessions();
      forgetOnrampSessions();
      wallet.forgetLost();
      // Their secrets: the money stays in the links, and the passkey can take it back.
      if (saved) await forgetLinks(saved.address);
      // the key this phone was allowed to like and repost with (lib/gasless.ts)
      await forgetReactionSession(saved?.address);
    }
    else await enokiFlow.logout();
    setPasskeyWallet(null);
    setAddress(null);
  }, []);

  // Making a wallet: a new passkey, then proof that it can sign (the network's own verdict)
  // before the wallet is remembered or its address shown. Two prompts, as on the web.
  const createWallet = useCallback(async () => {
    if (!walletConfig) throw new Error("The wallet isn't part of this build.");
    if (!passkeysSupported()) throw new Error("Passkeys aren't available in this build of the app.");
    setLoading(true);
    let step: passkey.PasskeyStep = "create";
    try {
      const provider = walletPasskeyProvider();
      const made = await passkey.createPasskey(provider);
      step = "check";
      const signature = await passkey.signPasskeyCheck(made, provider);
      await passkey.confirmPasskey(walletClient!, made, signature);
      await SecureStore.setItemAsync(WALLET_KEY, passkey.serializePasskeyWallet(made));
      setPasskeyWallet(made);
      setAddress(made.address);
    } catch (e) {
      throw new Error(passkeyMessage(e, step));
    } finally {
      setLoading(false);
    }
  }, []);

  // Opening one again: a passkey never gives its public key out twice, so it is worked back
  // from two signatures (see `findPasskey` in core).
  const openWallet = useCallback(async () => {
    if (!passkeysSupported()) throw new Error("Passkeys aren't available in this build of the app.");
    setLoading(true);
    try {
      const search = passkey.findPasskey(walletPasskeyProvider());
      await search.first();
      const found = await search.second();
      await SecureStore.setItemAsync(WALLET_KEY, passkey.serializePasskeyWallet(found));
      setPasskeyWallet(found);
      setAddress(found.address);
    } catch (e) {
      throw new Error(passkeyMessage(e, "find"));
    } finally {
      setLoading(false);
    }
  }, []);

  const value = useMemo<AuthState>(
    () => ({ address, known, loading, configured: WALLET_ONLY ? true : isAuthConfigured, signIn, signOut, refresh, mode: WALLET_ONLY ? "passkey" : "google", createWallet, openWallet, passkeyWallet }),
    [address, known, loading, signIn, signOut, refresh, createWallet, openWallet, passkeyWallet],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
