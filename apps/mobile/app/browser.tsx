import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView, type WebViewMessageEvent, type WebViewNavigation } from "react-native-webview";
import { useQueryClient } from "@tanstack/react-query";
import { fromBase64, toBase64 } from "@mysten/sui/utils";
import { apps, passkey } from "@umbra/core";
import { useAuth } from "@/lib/auth";
import { walletConfig } from "@/lib/config";
import { deliverScript, injectedScript, newBridgeToken, pageOrigin, parseRequest, readConnected, writeConnected, PROTOCOL } from "@/lib/dapp-browser";
import { passkeyMessage, walletPasskeyProvider } from "@/lib/passkey";
import { signWalletTransaction } from "@/lib/quantum";
import { problemText } from "@/lib/wallet-actions";
import { walletClient } from "@/lib/wallet-client";
import { useWalletTheme, type WalletTheme } from "@/lib/wallet-theme";
import { MONO } from "@/components/ui";
import { Primary, Secondary } from "@/components/wallet-kit";

const HOST = { name: "ReeF", version: "1.0.0" };

type Pending =
  | { kind: "connect"; id: number; origin: string }
  | { kind: "message"; id: number; origin: string; bytes: Uint8Array; text: string | null }
  | { kind: "transaction"; id: number; origin: string; execute: boolean; prepared: apps.PreparedAppTx | null; error: string | null }
  | { kind: "link"; id: number; origin: string; url: string };

/**
 * The in-app browser: any Sui app's own site, with ReeF as its wallet.
 *
 * The page is the site as anyone gets it. ReeF adds its mini app script to it,
 * so the site's "Connect wallet" lists ReeF. The rules are the web host's
 * (components/miniapp-host.tsx on the web):
 *  - A site learns the address only after the person connects, remembered per site.
 *  - Nothing is signed without a tap on a ReeF button over the page. A
 *    transaction is built for this wallet, tried out on the network, shown as
 *    what it changes, and exactly those bytes are signed by the passkey.
 *  - A request is answered only to the site that made it; moving to another
 *    site drops it.
 *  - One request at a time.
 */
export default function Browser() {
  const params = useLocalSearchParams<{ url?: string; name?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const t = useWalletTheme();
  const qc = useQueryClient();
  const { passkeyWallet } = useAuth();
  const network = walletConfig?.network ?? null;

  const start = useMemo(() => (pageOrigin(params.url) ? String(params.url) : null), [params.url]);
  const token = useMemo(newBridgeToken, []);
  const script = useMemo(() => injectedScript(token), [token]);
  const web = useRef<WebView>(null);

  const [nav, setNav] = useState<{ url: string; canGoBack: boolean; loading: boolean }>({ url: start ?? "", canGoBack: false, loading: true });
  const [connected, setConnected] = useState<string[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** what to tell the site when the sheet closes after something went wrong */
  const failure = useRef<{ code: string; message: string } | null>(null);

  const address = passkeyWallet?.address ?? null;
  useEffect(() => {
    let live = true;
    if (address) void readConnected(address).then((list) => live && setConnected(list));
    else setConnected([]);
    return () => {
      live = false;
    };
  }, [address]);

  // What the message handler needs, kept current without re-making the handler.
  const state = useRef({ url: nav.url, connected, pending, passkeyWallet, dark: t.dark });
  state.current = { url: nav.url, connected, pending, passkeyWallet, dark: t.dark };

  /** Hand the page a message, but only while it is still the site the message is for. */
  const deliver = useCallback((origin: string, message: Record<string, unknown>) => {
    if (pageOrigin(state.current.url) !== origin) return;
    web.current?.injectJavaScript(deliverScript({ reef: PROTOCOL, ...message }));
  }, []);
  const reply = useCallback((origin: string, id: number, result: unknown) => deliver(origin, { id, result }), [deliver]);
  const refuse = useCallback((origin: string, id: number, code: string, message: string) => deliver(origin, { id, error: { code, message } }), [deliver]);

  const onMessage = useCallback(
    (e: WebViewMessageEvent) => {
      const req = parseRequest(e.nativeEvent.data, token);
      // The site is whatever the page's top address is, never what the message says.
      const origin = pageOrigin(e.nativeEvent.url);
      const s = state.current;
      if (!req || !origin || origin !== pageOrigin(s.url)) return;
      const { id, params: p } = req;
      const wallet = s.passkeyWallet;
      const isConnected = s.connected.includes(origin);
      const user = wallet && isConnected ? { address: wallet.address, publicKey: wallet.publicKey } : null;
      const ask = (next: Pending) => {
        if (s.pending) return refuse(origin, id, "busy", "Another request is waiting for the user.");
        failure.current = null;
        setError(null);
        setPending(next);
      };
      const needAccount = () => {
        if (!wallet || !network) {
          refuse(origin, id, "no_account", "Nobody is signed in to ReeF.");
          return false;
        }
        if (!isConnected) {
          refuse(origin, id, "not_connected", "Call connect() first.");
          return false;
        }
        return true;
      };

      switch (req.method) {
        case "hello":
          return reply(origin, id, { host: HOST, network: network ?? "mainnet", networks: [network ?? "mainnet"], theme: s.dark ? "dark" : "light", user });
        case "ready":
          return reply(origin, id, null);
        case "connect":
          if (!wallet || !network) return refuse(origin, id, "no_account", "Nobody is signed in to ReeF.");
          if (user) return reply(origin, id, user);
          return ask({ kind: "connect", id, origin });
        case "signPersonalMessage": {
          if (!needAccount()) return;
          let bytes: Uint8Array;
          try {
            bytes = fromBase64(String(p.message ?? ""));
          } catch {
            return refuse(origin, id, "invalid_request", "message must be base64.");
          }
          if (!bytes.length || bytes.length > 16 * 1024) return refuse(origin, id, "invalid_request", "The message is empty or too long.");
          let text: string | null = null;
          try {
            const decoded = new TextDecoder().decode(bytes);
            // Only show it as text when it is all text: no control characters, nothing that failed to decode.
            if (!/[\u0000-\u0008\u000b\u000c\u000e-\u001f�]/.test(decoded)) text = decoded;
          } catch {
            text = null;
          }
          return ask({ kind: "message", id, origin, bytes, text });
        }
        case "signTransaction":
        case "signAndExecuteTransaction": {
          if (!needAccount()) return;
          if (typeof p.transaction !== "string" || p.transaction.length > 256 * 1024) return refuse(origin, id, "invalid_request", "transaction must be a transaction's JSON.");
          if (s.pending) return refuse(origin, id, "busy", "Another request is waiting for the user.");
          const execute = req.method === "signAndExecuteTransaction";
          failure.current = null;
          setError(null);
          setPending({ kind: "transaction", id, origin, execute, prepared: null, error: null });
          apps
            .prepareAppTransaction({
              transaction: p.transaction,
              chain: p.chain,
              networks: [network!],
              address: wallet!.address,
              execute,
              clientFor: () => walletClient!,
              explain: (err) => problemText(err, "transaction"),
            })
            .then(
              (prepared) => setPending((now) => (now?.kind === "transaction" && now.id === id ? { ...now, prepared } : now)),
              (err: unknown) => {
                const code = err instanceof apps.AppRequestError ? err.code : "simulation_failed";
                const message = err instanceof apps.AppRequestError ? err.message : problemText(err, "transaction");
                failure.current = { code, message };
                setPending((now) => (now?.kind === "transaction" && now.id === id ? { ...now, error: message } : now));
              },
            );
          return;
        }
        case "openUrl": {
          let url: URL;
          try {
            url = new URL(String(p.url ?? ""));
          } catch {
            return refuse(origin, id, "invalid_request", "url must be a full link.");
          }
          if (url.protocol !== "https:") return refuse(origin, id, "invalid_request", "Only https links can be opened.");
          return ask({ kind: "link", id, origin, url: url.toString() });
        }
        case "close":
          reply(origin, id, null);
          return router.back();
        default:
          return refuse(origin, id, "unsupported_method", `ReeF doesn't know "${req.method}".`);
      }
    },
    [token, network, reply, refuse, router],
  );

  /** The person closed the sheet, or the page moved on: the site hears no (or what went wrong). */
  const dismiss = useCallback(() => {
    const req = state.current.pending;
    if (!req) return;
    const why = failure.current;
    failure.current = null;
    if (why) refuse(req.origin, req.id, why.code, why.message);
    else if (req.kind === "link") reply(req.origin, req.id, null);
    else refuse(req.origin, req.id, "rejected", "The user said no.");
    setPending(null);
    setError(null);
  }, [refuse, reply]);

  async function approve() {
    const req = pending;
    if (!req || !passkeyWallet) return;
    setError(null);

    if (req.kind === "connect") {
      const next = [...new Set([...connected, req.origin])];
      setConnected(next);
      void writeConnected(passkeyWallet.address, next);
      const user = { address: passkeyWallet.address, publicKey: passkeyWallet.publicKey };
      reply(req.origin, req.id, user);
      return setPending(null);
    }
    if (req.kind === "link") {
      void Linking.openURL(req.url).catch(() => undefined);
      reply(req.origin, req.id, null);
      return setPending(null);
    }

    setBusy(true);
    try {
      if (req.kind === "message") {
        const signature = await passkey.signMessageWithPasskey(passkeyWallet, walletPasskeyProvider(), req.bytes);
        reply(req.origin, req.id, { bytes: toBase64(req.bytes), signature });
        return setPending(null);
      }
      if (!req.prepared || !walletClient) return;
      const { bytes } = req.prepared;
      const signature = await signWalletTransaction(passkeyWallet, bytes);
      if (!req.execute) {
        reply(req.origin, req.id, { bytes: toBase64(bytes), signature });
        return setPending(null);
      }
      const res = await walletClient.core.executeTransaction({ transaction: bytes, signatures: [signature], include: { effects: true } });
      const done = res.Transaction ?? res.FailedTransaction;
      if (done?.digest) await walletClient.core.waitForTransaction({ digest: done.digest }).catch(() => undefined);
      void qc.invalidateQueries();
      if (res.$kind !== "Transaction" || done?.effects?.status.success === false) {
        // The site is told when the person closes the sheet.
        setError("The transaction ran and failed on the network. A network fee may have been paid.");
        failure.current = { code: "execution_failed", message: done?.effects?.status.error?.message ?? "The transaction failed on the network." };
        return;
      }
      const raw = (res.Transaction.effects as { bcs?: Uint8Array } | undefined)?.bcs;
      reply(req.origin, req.id, { digest: res.Transaction.digest, bytes: toBase64(bytes), signature, effects: raw ? toBase64(raw) : "" });
      setPending(null);
    } catch (e) {
      // A closed passkey prompt leaves the sheet up to try again; the site hears nothing yet.
      const said = e instanceof passkey.PasskeyError ? passkeyMessage(e, "confirm") : problemText(e, "transaction");
      setError(said);
    } finally {
      setBusy(false);
    }
  }

  function disconnect() {
    const origin = pageOrigin(nav.url);
    if (!origin || !address) return;
    const next = connected.filter((o) => o !== origin);
    setConnected(next);
    void writeConnected(address, next);
    deliver(origin, { event: "accountChanged", data: null });
  }

  const onNav = (n: WebViewNavigation) => {
    // Moving to another site drops whatever the last one was asking for.
    const before = pageOrigin(state.current.url);
    const after = pageOrigin(n.url);
    if (state.current.pending && before !== after) {
      setPending(null);
      setError(null);
      failure.current = null;
    }
    setNav({ url: n.url, canGoBack: n.canGoBack, loading: n.loading });
  };

  const origin = pageOrigin(nav.url);
  const host = origin ? new URL(origin).host : "";
  const here = Boolean(origin && connected.includes(origin));
  const icon = { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" } as const;

  if (!start) {
    return (
      <View style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top + 24, paddingHorizontal: 20, gap: 14 }}>
        <Text style={{ fontFamily: "Expose-Black", fontSize: 22, color: t.ink }}>That isn&apos;t a web address ReeF can open.</Text>
        <Secondary t={t} label="Back" onPress={() => router.back()} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top }}>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, height: 50, borderBottomWidth: 1, borderBottomColor: t.cardBorder }}>
        <Pressable accessibilityLabel="Close" onPress={() => router.back()} style={icon} hitSlop={6}>
          <Ionicons name="close" size={22} color={t.ink} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0, height: 36, borderRadius: 18, backgroundColor: t.muted, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12 }}>
          <Ionicons name={origin ? "lock-closed" : "alert-circle-outline"} size={12} color={t.soft} />
          <Text numberOfLines={1} style={{ flex: 1, fontFamily: MONO, fontSize: 12.5, color: t.ink }}>
            {host || "Not a secure page"}
          </Text>
          {nav.loading ? <ActivityIndicator size="small" color={t.soft} /> : null}
        </View>
        <Pressable accessibilityLabel="Back" disabled={!nav.canGoBack} onPress={() => web.current?.goBack()} style={[icon, { opacity: nav.canGoBack ? 1 : 0.3 }]} hitSlop={6}>
          <Ionicons name="chevron-back" size={21} color={t.ink} />
        </Pressable>
        <Pressable accessibilityLabel="Reload" onPress={() => web.current?.reload()} style={icon} hitSlop={6}>
          <Ionicons name="refresh" size={19} color={t.ink} />
        </Pressable>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, height: 30, borderBottomWidth: 1, borderBottomColor: t.cardBorder }}>
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: here ? "#19b37d" : t.faint }} />
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 12, color: t.soft }}>
          {!passkeyWallet ? "Open your wallet to connect it to sites." : here ? "Your wallet is connected to this site." : "Not connected. Use the site's Connect button and choose ReeF."}
        </Text>
        {here ? (
          <Pressable onPress={disconnect} hitSlop={8}>
            <Text style={{ fontFamily: "Expose-Bold", fontSize: 12, color: t.ink }}>Disconnect</Text>
          </Pressable>
        ) : null}
      </View>

      <WebView
        ref={web}
        source={{ uri: start }}
        style={{ flex: 1, backgroundColor: "#fff" }}
        originWhitelist={["https://*"]}
        javaScriptEnabled
        domStorageEnabled
        // The wallet script goes into the page itself and never into frames inside it.
        injectedJavaScriptBeforeContentLoaded={script}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly
        // Android sometimes skips the early one on a fresh page; the script ignores a second run.
        injectedJavaScript={script}
        injectedJavaScriptForMainFrameOnly
        onMessage={onMessage}
        onNavigationStateChange={onNav}
        setSupportMultipleWindows={false}
        // Only web pages load here. Anything else (another app's link, a file) is not followed.
        onShouldStartLoadWithRequest={(r) => r.url.startsWith("https://") || r.url === "about:blank"}
        allowsBackForwardNavigationGestures
        pullToRefreshEnabled
      />

      <ApprovalSheet t={t} pending={pending} host={pending ? new URL(pending.origin).host : ""} network={network} busy={busy} error={error} bottom={insets.bottom} onApprove={approve} onClose={dismiss} />
    </View>
  );
}

function ApprovalSheet({
  t,
  pending,
  host,
  network,
  busy,
  error,
  bottom,
  onApprove,
  onClose,
}: {
  t: WalletTheme;
  pending: Pending | null;
  host: string;
  network: string | null;
  busy: boolean;
  error: string | null;
  bottom: number;
  onApprove: () => void;
  onClose: () => void;
}) {
  const tx = pending?.kind === "transaction" ? pending : null;
  const title = !pending ? "" : pending.kind === "connect" ? "Connect your wallet?" : pending.kind === "message" ? "Sign this message?" : pending.kind === "link" ? "Open this link?" : tx?.execute ? "Approve this transaction?" : "Sign this transaction?";
  const label = !pending ? "" : pending.kind === "connect" ? "Connect" : pending.kind === "link" ? "Open" : pending.kind === "message" ? "Sign" : "Approve";
  const row = { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 12 } as const;
  const small = { fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.6, color: t.faint } as const;

  return (
    <Modal visible={Boolean(pending)} transparent animationType="slide" onRequestClose={busy ? undefined : onClose} statusBarTranslucent>
      <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" }}>
        <View style={{ maxHeight: "86%", backgroundColor: t.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 20, paddingHorizontal: 20, paddingBottom: bottom + 18, gap: 14 }}>
          <View style={{ gap: 4 }}>
            <Text style={{ fontFamily: "Expose-Black", fontSize: 21, color: t.ink }}>{title}</Text>
            <Text style={{ fontFamily: MONO, fontSize: 12.5, color: t.soft }}>{host}</Text>
          </View>

          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 12 }}>
            {pending?.kind === "connect" ? (
              <Text style={{ fontSize: 14, lineHeight: 21, color: t.soft }}>
                This site will see your wallet address and what it holds. It can ask you to sign, and nothing is signed until you approve it here. ReeF didn&apos;t make this site and
                hasn&apos;t checked it.
              </Text>
            ) : null}

            {pending?.kind === "message" ? (
              <View style={{ backgroundColor: t.muted, borderRadius: 16, padding: 14 }}>
                <Text selectable style={{ fontFamily: MONO, fontSize: 12.5, lineHeight: 19, color: t.ink }}>
                  {pending.text ?? `${pending.bytes.length} bytes that aren't text`}
                </Text>
              </View>
            ) : null}

            {pending?.kind === "link" ? (
              <Text selectable style={{ fontFamily: MONO, fontSize: 12.5, lineHeight: 19, color: t.ink }}>
                {pending.url}
              </Text>
            ) : null}

            {tx && !tx.prepared && !tx.error ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 }}>
                <ActivityIndicator color={t.soft} />
                <Text style={{ fontSize: 14, color: t.soft }}>Trying it out on the network…</Text>
              </View>
            ) : null}
            {tx?.error ? <Text style={{ fontSize: 14, lineHeight: 21, color: t.danger }}>{tx.error}</Text> : null}
            {tx?.prepared ? (
              <>
                {network === "mainnet" ? <Text style={{ fontSize: 13, lineHeight: 19, color: t.soft }}>This is real money, on Sui mainnet.</Text> : null}
                <View style={{ backgroundColor: t.muted, borderRadius: 16, padding: 14, gap: 10 }}>
                  <Text style={small}>YOUR WALLET</Text>
                  {tx.prepared.changes.length ? (
                    tx.prepared.changes.map((c, i) => (
                      <View key={i} style={row}>
                        <Text style={{ flex: 1, fontSize: 14, color: t.ink }}>{c.label}</Text>
                        <Text style={{ fontFamily: MONO, fontSize: 14, color: c.out ? t.danger : "#19b37d" }}>{c.amount}</Text>
                      </View>
                    ))
                  ) : (
                    <Text style={{ fontSize: 14, color: t.soft }}>No coins leave or arrive.</Text>
                  )}
                  <View style={row}>
                    <Text style={{ fontSize: 14, color: t.soft }}>Network fee</Text>
                    <Text style={{ fontFamily: MONO, fontSize: 14, color: t.ink }}>{tx.prepared.sponsored ? "Paid by the site" : tx.prepared.fee ? `${tx.prepared.fee} SUI` : "None"}</Text>
                  </View>
                </View>
                <View style={{ gap: 6 }}>
                  <Text style={small}>WHAT IT CALLS</Text>
                  {tx.prepared.steps.slice(0, 12).map((s, i) => (
                    <Text key={i} style={{ fontFamily: MONO, fontSize: 12, color: t.soft }}>
                      {s}
                    </Text>
                  ))}
                  {tx.prepared.steps.length > 12 ? <Text style={{ fontSize: 12, color: t.faint }}>and {tx.prepared.steps.length - 12} more</Text> : null}
                </View>
                <Text style={{ fontSize: 12, lineHeight: 18, color: t.faint }}>Only coins are listed. A transaction can also move other things you own, such as NFTs or positions.</Text>
              </>
            ) : null}
          </ScrollView>

          {error ? <Text style={{ fontSize: 14, lineHeight: 20, color: t.danger }}>{error}</Text> : null}
          <View style={{ gap: 10 }}>
            {tx && !tx.prepared ? null : <Primary t={t} label={label} onPress={onApprove} busy={busy} disabled={busy || Boolean(error && tx?.execute)} />}
            <Secondary t={t} label={tx?.error || (error && tx?.execute) ? "Close" : "Cancel"} onPress={onClose} disabled={busy} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
