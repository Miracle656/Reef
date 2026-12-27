import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView, type WebViewMessageEvent, type WebViewNavigation } from "react-native-webview";
import { useQueryClient } from "@tanstack/react-query";
import { fromBase64, toBase64 } from "@mysten/sui/utils";
import { apps, passkey, wallet } from "@umbra/core";
import { pageTint } from "@umbra/ui/app-looks";
import { TONE } from "@umbra/ui/tones";
import { listedAt, useDirectory } from "@/lib/apps";
import { useAuth } from "@/lib/auth";
import { walletConfig } from "@/lib/config";
import { deliverScript, injectedScript, newBridgeToken, pageOrigin, parseRequest, readConnected, writeConnected, PROTOCOL } from "@/lib/dapp-browser";
import { passkeyMessage, walletPasskeyProvider } from "@/lib/passkey";
import { signWalletTransaction } from "@/lib/quantum";
import { touch } from "@/lib/touch";
import { NotSignedError, problemText } from "@/lib/wallet-actions";
import { walletClient } from "@/lib/wallet-client";
import { useWalletTheme } from "@/lib/wallet-theme";
import { askPart, type Asked, type Part, type Site } from "@/components/app-ask";
import { AppBar, BLACK, Opening, PageTrouble, morePart, type Trouble } from "@/components/app-bar";
import { Clock, JobStuck, Main, Sheet, useBack, useKeyboardRoom, useLeave } from "@/components/kit";

const HOST = { name: "ReeF", version: "1.0.0" };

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
 *  - One request at a time, and only over the browser itself: a site left open
 *    under another screen waits until the person is back.
 *  - What a site is called is what its listing says, never what it or a link says.
 *  - ReeF's own confirmations are never signed for a site: with one, it could act as the person.
 *  - A site gets no camera and no microphone (Android: patches/react-native-webview), and opens nothing outside itself unasked.
 */
export default function Browser() {
  const params = useLocalSearchParams<{ url?: string; app?: string }>();
  const router = useRouter();
  const leave = useLeave();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardRoom();
  const { dark } = useWalletTheme();
  const qc = useQueryClient();
  const directory = useDirectory();
  const { passkeyWallet } = useAuth();
  const network = walletConfig?.network ?? null;

  const start = useMemo(() => (pageOrigin(params.url) ? String(params.url) : null), [params.url]);
  const token = useMemo(newBridgeToken, []);
  const script = useMemo(() => injectedScript(token), [token]);
  const web = useRef<WebView>(null);

  const [nav, setNav] = useState<{ url: string; canGoBack: boolean }>({ url: start ?? "", canGoBack: false });
  const [connected, setConnected] = useState<string[] | null>(null);
  const [pending, setPending] = useState<Asked | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** what to tell the site when the pop-up closes after something went wrong */
  const failure = useRef<{ code: string; message: string; /** it was sent and may have worked: what to look for */ digest?: string } | null>(null);
  /** what was signed last, for when its answer got lost and a second tap finds that it went through */
  const signed = useRef("");
  const [menu, setMenu] = useState(false);

  // The page itself: what it was opened from (a page that stopped is opened anew), and how far it has come.
  const [page, setPage] = useState({ uri: start ?? "", run: 0 });
  const [progress, setProgress] = useState<number | null>(0);
  const [opening, setOpening] = useState(true);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [trying, setTrying] = useState(false);

  const [front, setFront] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFront(true);
      return () => setFront(false);
    }, []),
  );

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
  const state = useRef({ url: nav.url, connected: connected ?? [], pending, passkeyWallet, dark, front });
  state.current = { url: nav.url, connected: connected ?? [], pending, passkeyWallet, dark, front };

  /** Hand the page a message, but only while it is still the site the message is for. */
  const deliver = useCallback((origin: string, message: Record<string, unknown>) => {
    if (pageOrigin(state.current.url) !== origin) return;
    web.current?.injectJavaScript(deliverScript({ reef: PROTOCOL, ...message }));
  }, []);
  const reply = useCallback((origin: string, id: number, result: unknown) => deliver(origin, { id, result }), [deliver]);
  const refuse = useCallback((origin: string, id: number, code: string, message: string, digest?: string) => deliver(origin, { id, error: { code, message, digest } }), [deliver]);

  // A site drawn in ReeF's light or dark follows when that changes under it.
  const told = useRef(dark);
  useEffect(() => {
    if (told.current === dark) return;
    told.current = dark;
    const origin = pageOrigin(state.current.url);
    if (origin) deliver(origin, { event: "themeChanged", data: dark ? "dark" : "light" });
  }, [dark, deliver]);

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
      const ask = (next: Asked) => {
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
          setOpening(false);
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
          if (apps.isReefMessage(bytes)) return refuse(origin, id, "invalid_request", apps.NOT_FOR_APPS);
          let text: string | null = null;
          try {
            const decoded = new TextDecoder().decode(bytes);
            // Only show it as text when it is all text: no control characters, nothing that failed to decode.
            if (!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd]/.test(decoded)) text = decoded;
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
          // Letters that only look like the ones of a known site: a browser would show this address in its plain spelling, the phone doesn't.
          if (/[^\x00-\x7f]/.test(url.host)) return refuse(origin, id, "invalid_request", "Spell the site's address in plain letters (xn--…).");
          return ask({ kind: "link", id, origin, url: url.toString() });
        }
        case "close":
          reply(origin, id, null);
          // It closes itself, never a screen the person has opened over it since.
          return s.front ? leave() : undefined;
        default:
          return refuse(origin, id, "unsupported_method", `ReeF doesn't know "${req.method}".`);
      }
    },
    [token, network, reply, refuse, leave],
  );

  /** The person closed the pop-up, or the page moved on: the site hears no (or what went wrong). */
  const dismiss = useCallback(() => {
    const req = state.current.pending;
    if (!req) return;
    const why = failure.current;
    failure.current = null;
    if (req.kind === "link") {
      if (req.id !== null) reply(req.origin, req.id, null);
    } else if (why) refuse(req.origin, req.id, why.code, why.message, why.digest);
    else refuse(req.origin, req.id, "rejected", "The user said no.");
    setPending(null);
    setError(null);
  }, [refuse, reply]);

  async function approve() {
    // What is being asked now: on its way down, the pop-up still shows what has been answered.
    const req = state.current.pending;
    if (!req || !passkeyWallet) return;
    setError(null);

    if (req.kind === "connect") {
      const next = [...new Set([...(connected ?? []), req.origin])];
      setConnected(next);
      void writeConnected(passkeyWallet.address, next);
      const user = { address: passkeyWallet.address, publicKey: passkeyWallet.publicKey };
      reply(req.origin, req.id, user);
      return setPending(null);
    }
    if (req.kind === "link") {
      void Linking.openURL(req.url).catch(() => undefined);
      if (req.id !== null) reply(req.origin, req.id, null);
      return setPending(null);
    }

    setBusy(true);
    const notSigned = (e: unknown): never => {
      throw new NotSignedError(passkeyMessage(e, "confirm"));
    };
    try {
      if (req.kind === "message") {
        const signature = await passkey.signMessageWithPasskey(passkeyWallet, walletPasskeyProvider(), req.bytes).catch(notSigned);
        reply(req.origin, req.id, { bytes: toBase64(req.bytes), signature });
        touch.done();
        return setPending(null);
      }
      if (!req.prepared || !walletClient) return;
      const { bytes } = req.prepared;
      const sign = async () => (signed.current = await signWalletTransaction(passkeyWallet, bytes).catch(notSigned));
      if (!req.execute) {
        reply(req.origin, req.id, { bytes: toBase64(bytes), signature: await sign() });
        touch.done();
        return setPending(null);
      }
      const done = await wallet.runSigned(walletClient, bytes, sign, { failed: "The transaction ran and failed on the network. A network fee may have been paid." }).finally(() => void qc.invalidateQueries());
      reply(req.origin, req.id, { digest: done.digest, bytes: toBase64(bytes), signature: signed.current, effects: done.effects ? toBase64(done.effects) : "" });
      touch.done();
      setPending(null);
    } catch (e) {
      // The site is told when the person closes the pop-up. Of one that may have worked it hears that, not no: it would ask for the same again.
      const digest = req.kind === "transaction" && req.prepared ? wallet.mayArrive(req.prepared.bytes) : null;
      failure.current =
        e instanceof wallet.FailedError
          ? { code: "execution_failed", message: e.reason ?? "The transaction failed on the network." }
          : digest
            ? { code: "unknown_outcome", message: "This may have gone through: the network's answer got lost. Look its digest up before you ask again.", digest }
            : null;
      // A closed passkey prompt leaves the pop-up there to try again; the site hears nothing yet.
      touch.wrong();
      setError(problemText(e, "transaction"));
    } finally {
      setBusy(false);
    }
  }

  function disconnect() {
    const origin = pageOrigin(nav.url);
    if (!origin || !address) return;
    const next = (connected ?? []).filter((o) => o !== origin);
    setConnected(next);
    void writeConnected(address, next);
    deliver(origin, { event: "accountChanged", data: null });
  }

  /** Only web pages load here. One that isn't safe to load can go to the phone's own browser, if the person says so; another app's link or a file isn't followed. */
  const follows = ({ url, isTopFrame }: { url: string; isTopFrame?: boolean }): boolean => {
    // Only an iPhone says which frame it is about. Android asks about no web page in a frame, so what it asks about is the page itself.
    const top = isTopFrame !== false;
    if ((top ? /^(https:\/\/|about:blank$)/i : /^(https|about|blob|data):/i).test(url)) return true;
    const s = state.current;
    const origin = pageOrigin(s.url);
    if (top && /^http:\/\//i.test(url) && origin && s.front && !s.pending) {
      failure.current = null;
      setError(null);
      setPending({ kind: "link", id: null, origin, url });
    }
    return false;
  };

  const onNav = (n: WebViewNavigation) => {
    // Moving to another site drops whatever the last one was asking for.
    const before = pageOrigin(state.current.url);
    const after = pageOrigin(n.url);
    if (state.current.pending && before !== after) {
      setPending(null);
      setError(null);
      failure.current = null;
    }
    setNav({ url: n.url, canGoBack: n.canGoBack });
  };

  useBack(nav.canGoBack ? () => web.current?.goBack() : undefined);

  // A page that never finishes loading is still shown.
  useEffect(() => {
    const timer = setTimeout(() => setOpening(false), 8_000);
    return () => clearTimeout(timer);
  }, []);
  // The phone says a page has loaded just before it says that it hasn't: what covers the trouble stays a moment longer.
  const settling = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(settling.current), []);
  const wrong = (what: Trouble) => {
    clearTimeout(settling.current);
    setOpening(false);
    setProgress(null);
    setTrying(false);
    setTrouble(what);
    // A page that stopped is no longer there to hear the answer.
    if (what === "stopped" && !busy) {
      setPending(null);
      setError(null);
      failure.current = null;
    }
  };
  const loaded = () => {
    clearTimeout(settling.current);
    settling.current = setTimeout(() => {
      setTrying(false);
      setTrouble(null);
    }, 150);
  };
  const again = () => {
    setTrying(true);
    if (trouble === "stopped") setPage((p) => ({ uri: pageOrigin(nav.url) ? nav.url : p.uri, run: p.run + 1 }));
    else web.current?.reload();
  };

  if (!start) {
    return (
      <JobStuck tone="plain" title="Apps" body="It opens sites whose address starts with https." action={<Main label="Back" onPress={leave} />}>
        That isn&apos;t a web address ReeF can open.
      </JobStuck>
    );
  }

  const origin = pageOrigin(nav.url);
  const siteAt = (at: string | null): Site => {
    const app = listedAt(directory.data, at, params.app);
    return { app: app && { name: app.name, iconUrl: app.iconUrl }, host: at ? new URL(at).host : "" };
  };
  const site = siteAt(origin);
  const listed = listedAt(directory.data, origin, params.app);
  const tint = listed ? pageTint(listed) : TONE.home;
  const here = Boolean(origin && connected?.includes(origin));
  const about = listed?.id ?? (apps.AppIdSchema.safeParse(`web:${site.host}`).success ? `web:${site.host}` : null);
  const out = origin ? () => void Linking.openURL(nav.url).catch(() => undefined) : undefined;
  const then = (run: () => void) => () => {
    setMenu(false);
    run();
  };

  const part = pending
    ? askPart({ site: siteAt(pending.origin), asked: pending, busy, error, failed: failure.current !== null && !failure.current.digest, unsure: Boolean(failure.current?.digest), onNo: dismiss, onYes: () => void approve() })
    : menu
      ? morePart({
          site,
          tint,
          wallet: Boolean(passkeyWallet),
          connected: here,
          onBack: nav.canGoBack ? then(() => web.current?.goBack()) : undefined,
          onReload: then(() => web.current?.reload()),
          onReviews: about ? then(() => router.push({ pathname: "/app", params: { id: about } } as never)) : undefined,
          onOut: out && then(out),
          onDisconnect: then(disconnect),
        })
      : null;

  return (
    <View style={{ flex: 1, backgroundColor: BLACK, paddingTop: insets.top, paddingBottom: insets.bottom + keyboard }}>
      <Clock style="light" />
      <AppBar
        site={site}
        connected={here}
        note={!passkeyWallet ? "Open your wallet to connect it to sites." : connected?.length === 0 && origin && !trouble ? "To use your wallet here, tap Connect on the site and choose ReeF." : undefined}
        progress={progress}
        tint={tint}
        onClose={leave}
        onMore={() => setMenu(true)}
      />
      <View style={{ flex: 1, overflow: "hidden" }}>
        <WebView
          key={page.run}
          ref={web}
          source={{ uri: page.uri }}
          style={{ flex: 1, backgroundColor: "#fff" }}
          // Everything is asked about below: what this list leaves out, the web view would hand to the phone unasked.
          originWhitelist={["*"]}
          onShouldStartLoadWithRequest={follows}
          mediaCapturePermissionGrantType="deny"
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
          allowsBackForwardNavigationGestures
          pullToRefreshEnabled
          onLoadProgress={({ nativeEvent: { progress: at } }) => {
            setProgress(at < 1 ? at : null);
            if (at > 0.7) setOpening(false);
          }}
          onLoad={loaded}
          onLoadEnd={() => {
            setOpening(false);
            setProgress(null);
          }}
          onError={({ nativeEvent: e }) => wrong(/ssl|certificate/i.test(e.description) || (e.code <= -1200 && e.code >= -1206) ? "certificate" : "unreachable")}
          onRenderProcessGone={() => wrong("stopped")}
          onContentProcessDidTerminate={() => wrong("stopped")}
          // What it would put over the page itself: the bar shows it loading, and what went wrong is said below.
          renderLoading={() => <></>}
          renderError={() => <></>}
        />
        {trouble ? <PageTrouble what={trouble} host={site.host} busy={trying} onRetry={again} onLeave={leave} onOut={out} /> : null}
        <Opening site={site} tint={tint} on={opening} />
      </View>
      <Shown part={part} open={front && part !== null} held={busy} onClose={pending ? dismiss : () => setMenu(false)} />
    </View>
  );
}

/** The browser's one pop-up. Going down, it still shows what it held. */
function Shown({ part, open, held, onClose }: { part: Part | null; open: boolean; held: boolean; onClose: () => void }) {
  const last = useRef<Part | null>(null);
  if (part) last.current = part;
  return last.current ? <Sheet open={open} onClose={onClose} held={held} {...last.current} /> : null;
}
