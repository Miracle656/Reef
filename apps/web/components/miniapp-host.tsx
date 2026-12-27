"use client";

/**
 * A mini app, running inside ReeF.
 *
 * The app is a page from another web address in a sandboxed frame. It can ask
 * for things through window messages (public/miniapp/sdk.js); this is the side
 * that answers. The rules:
 *
 *  - Only the frame this component opened, speaking from the app's own web
 *    address, is listened to. An app that navigates somewhere else goes quiet.
 *  - The app learns nothing about the user until they agree to connect. That
 *    choice is remembered per app and per wallet, and can be undone here.
 *  - Nothing is ever signed without a tap on a ReeF button (miniapp-ask.tsx). A
 *    transaction is built and tried out on the network first, and the pop-up
 *    shows what it would do to this wallet. Exactly those bytes are then signed.
 *  - An app may pay the fee itself (a sponsored transaction). ReeF then signs
 *    the sponsor's exact transaction and hands the signature back; the app sends it.
 *  - One request at a time.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Transaction } from "@mysten/sui/transactions";
import { fromBase64, normalizeSuiAddress, toBase64 } from "@mysten/sui/utils";
import { useQueryClient } from "@tanstack/react-query";
import { apps, createSuiClient, passkey, wallet } from "@umbra/core";
import { WALLET_NETWORK } from "@/lib/config";
import { MINIAPP_PROTOCOL, type MiniApp, type MiniAppNetwork } from "@/lib/miniapp";
import { usePasskeyWallet, walletPasskeyProvider } from "@/lib/passkey-wallet";
import { useTheme } from "@/lib/theme";
import { sendErrorMessage } from "@/lib/wallet";
import { Ask, type Asked } from "./miniapp-ask";
import { AppBar, BarChoice, BarLink } from "./miniapp-bar";
import { Sheet } from "./sheet";
import { Spinner } from "./ui";

const HOST = { name: "ReeF", version: "1.0.0" };

// ---- which apps a wallet has connected to (this browser only)
const connectedKey = (address: string) => `reef:miniapp:connected:${address}`;
function readConnected(address: string): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(connectedKey(address)) ?? "[]");
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function writeConnected(address: string, origins: string[]) {
  try {
    localStorage.setItem(connectedKey(address), JSON.stringify(origins));
  } catch {
    /* not remembered: the app asks again next time */
  }
}

// ---- one client per network: an app may ask for either
const clients = new Map<MiniAppNetwork, ReturnType<typeof createSuiClient>>();
function clientFor(network: MiniAppNetwork) {
  let c = clients.get(network);
  if (!c) clients.set(network, (c = createSuiClient(wallet.walletConfig(network))));
  return c;
}

/** The wallet's own wording for what went wrong, about a transaction rather than a transfer. */
const say = (e: unknown) =>
  sendErrorMessage(e)
    .replace(/this transfer/g, "this transaction")
    .replace(/The transfer/g, "The transaction")
    .replace(/Nothing was sent\./g, "Nothing was signed.");

const RequestError = apps.AppRequestError;
type PreparedTx = apps.PreparedAppTx;

/** Build the app's transaction for this wallet and try it out on the network (the rules are `apps.prepareAppTransaction`). */
const prepareTx = (json: string, chain: unknown, app: MiniApp, address: string, execute: boolean): Promise<PreparedTx> =>
  apps.prepareAppTransaction({ transaction: json, chain, networks: app.networks, address, execute, clientFor, explain: say });

export function MiniAppHost({
  app,
  onClose,
  minimized = false,
  lead,
  onName,
  children,
}: {
  app: MiniApp;
  /** what the app's own close() does; without it, back to the Apps page */
  onClose?: () => void;
  /** only the bar shows; the app keeps running */
  minimized?: boolean;
  /** what the bar has before the app's icon, on a tap on its name, and at its end */
  lead?: ReactNode;
  onName?: { label: string; run: () => void };
  children?: ReactNode;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const account = usePasskeyWallet();
  const theme = useTheme();
  const frame = useRef<HTMLIFrameElement>(null);
  const [shown, setShown] = useState(false);
  const [connected, setConnected] = useState(false);
  const [pending, setPending] = useState<Asked | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);

  const address = account?.address ?? null;
  useEffect(() => setConnected(Boolean(address && readConnected(address).includes(app.origin))), [address, app.origin]);

  const user = useMemo(() => (account && connected ? { address: account.address, publicKey: account.publicKey } : null), [account, connected]);

  // The message handler lives for the life of the frame: it reads the newest state through this.
  const state = useRef({ account, connected, user, pending, dark: theme.dark });
  state.current = { account, connected, user, pending, dark: theme.dark };

  const post = useCallback(
    (message: Record<string, unknown>) => frame.current?.contentWindow?.postMessage({ reef: MINIAPP_PROTOCOL, ...message }, app.origin),
    [app.origin],
  );
  const reply = useCallback((id: number, result: unknown) => post({ id, result: result ?? null }), [post]);
  const refuse = useCallback((id: number, code: string, message: string, digest?: string) => post({ id, error: { code, message, digest } }), [post]);

  // Tell the app when what it was told changes.
  const told = useRef<{ user: string | null; dark: boolean } | null>(null);
  useEffect(() => {
    const now = { user: user?.address ?? null, dark: theme.dark };
    if (told.current) {
      if (told.current.user !== now.user) post({ event: "accountChanged", data: user });
      if (told.current.dark !== now.dark) post({ event: "themeChanged", data: theme.dark ? "dark" : "light" });
    }
    told.current = now;
  }, [user, theme.dark, post]);

  useEffect(() => {
    function onMessage(ev: MessageEvent) {
      const m = ev.data as { reef?: number; id?: unknown; method?: unknown; params?: Record<string, unknown> } | null;
      if (!m || m.reef !== MINIAPP_PROTOCOL || ev.source !== frame.current?.contentWindow || ev.origin !== app.origin) return;
      if (typeof m.id !== "number" || typeof m.method !== "string") return;
      const id = m.id;
      const params = m.params ?? {};
      const s = state.current;

      const ask = (next: Asked) => {
        if (s.pending) return refuse(id, "busy", "Another request is waiting for the user.");
        setError(null);
        setPending(next);
      };
      const needAccount = (): boolean => {
        if (!s.account) {
          refuse(id, "no_account", "Nobody is signed in to ReeF.");
          return false;
        }
        if (!s.connected) {
          refuse(id, "not_connected", "Call connect() first.");
          return false;
        }
        return true;
      };

      switch (m.method) {
        case "hello":
          return reply(id, { host: HOST, network: WALLET_NETWORK ?? "mainnet", networks: app.networks, theme: s.dark ? "dark" : "light", user: s.user });
        case "ready":
          setShown(true);
          return reply(id, null);
        case "connect":
          if (!s.account) return refuse(id, "no_account", "Nobody is signed in to ReeF.");
          if (s.user) return reply(id, s.user);
          return ask({ kind: "connect", id });
        case "signPersonalMessage": {
          if (!needAccount()) return;
          let bytes: Uint8Array;
          try {
            bytes = fromBase64(String(params.message ?? ""));
          } catch {
            return refuse(id, "invalid_request", "message must be base64.");
          }
          if (!bytes.length || bytes.length > 16 * 1024) return refuse(id, "invalid_request", "The message is empty or too long.");
          if (apps.isReefMessage(bytes)) return refuse(id, "invalid_request", apps.NOT_FOR_APPS);
          let text: string | null = null;
          try {
            const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
            // Only show it as words when it is words.
            if (!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(decoded)) text = decoded;
          } catch {
            /* not text */
          }
          return ask({ kind: "message", id, bytes, text });
        }
        case "signTransaction":
        case "signAndExecuteTransaction": {
          if (!needAccount()) return;
          if (typeof params.transaction !== "string" || params.transaction.length > 256 * 1024) return refuse(id, "invalid_request", "transaction must be a transaction's JSON.");
          if (s.pending) return refuse(id, "busy", "Another request is waiting for the user.");
          setError(null);
          setPending({ kind: "transaction", id, execute: m.method === "signAndExecuteTransaction", prepared: null, error: null });
          prepareTx(params.transaction, params.chain, app, s.account!.address, m.method === "signAndExecuteTransaction").then(
            (prepared) => setPending((p) => (p?.id === id && p.kind === "transaction" ? { ...p, prepared } : p)),
            (e: unknown) => {
              const code = e instanceof RequestError ? e.code : "simulation_failed";
              const message = e instanceof Error ? e.message : "The transaction couldn't be prepared.";
              // The person sees why, then closes the sheet; the app is told the same thing.
              setPending((p) => (p?.id === id && p.kind === "transaction" ? { ...p, error: message } : p));
              failures.current.set(id, { code, message });
            },
          );
          return;
        }
        case "openUrl": {
          let url: URL;
          try {
            url = new URL(String(params.url ?? ""));
          } catch {
            return refuse(id, "invalid_request", "url must be a full link.");
          }
          if (url.protocol !== "https:" && url.protocol !== "http:") return refuse(id, "invalid_request", "Only web links can be opened.");
          return ask({ kind: "link", id, url: url.href });
        }
        case "close":
          reply(id, null);
          return onClose ? onClose() : router.push("/apps");
        default:
          return refuse(id, "unsupported_method", `ReeF doesn't know "${m.method}".`);
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [app, reply, refuse, router, onClose]);

  /** Why a transaction that couldn't be prepared failed, kept until its sheet is closed. */
  const failures = useRef(new Map<number, { code: string; message: string }>());
  /** what was signed for a request, for when its answer got lost and a second tap finds that it went through */
  const signed = useRef(new Map<number, string>());
  /** the request that was sent and not heard of again, and what it is known by on the network */
  const [lost, setLost] = useState<{ id: number; digest: string } | null>(null);

  /** Close the sheet without approving: the app is told no. */
  const dismiss = useCallback(() => {
    if (!pending || busy) return;
    const failure = failures.current.get(pending.id);
    failures.current.delete(pending.id);
    if (failure) refuse(pending.id, failure.code, failure.message);
    // Not a no: an app that takes it for one would ask for the same thing again.
    else if (lost?.id === pending.id) refuse(pending.id, "unknown_outcome", "This may have gone through: the network's answer got lost. Look its digest up before you ask again.", lost.digest);
    else if (pending.kind === "link") reply(pending.id, null);
    else refuse(pending.id, "rejected", "The user said no.");
    setPending(null);
    setError(null);
  }, [pending, busy, lost, refuse, reply]);

  /** The tap that approves. Passkey prompts must come straight from it. */
  async function approve() {
    if (!pending || !account) return;
    const req = pending;
    setError(null);

    if (req.kind === "connect") {
      writeConnected(account.address, [...new Set([...readConnected(account.address), app.origin])]);
      setConnected(true);
      reply(req.id, { address: account.address, publicKey: account.publicKey });
      return setPending(null);
    }
    if (req.kind === "link") {
      window.open(req.url, "_blank", "noopener,noreferrer");
      reply(req.id, null);
      return setPending(null);
    }

    setBusy(true);
    try {
      if (req.kind === "message") {
        const signature = await passkey.signMessageWithPasskey(account, walletPasskeyProvider(), req.bytes);
        reply(req.id, { bytes: toBase64(req.bytes), signature });
        return setPending(null);
      }
      if (!req.prepared) return;
      const { bytes, network } = req.prepared;
      let signature = signed.current.get(req.id) ?? "";
      const sign = async () => {
        signature = await passkey.signTransactionWithPasskey(account, walletPasskeyProvider(), bytes);
        signed.current.set(req.id, signature);
        return signature;
      };
      if (!req.execute) {
        reply(req.id, { bytes: toBase64(bytes), signature: await sign() });
        return setPending(null);
      }
      const done = await wallet.runSigned(clientFor(network), bytes, sign, { failed: "The transaction ran and failed on the network. A network fee may have been paid." }).finally(() => void qc.invalidateQueries({ queryKey: ["wallet-balances"] }));
      reply(req.id, { digest: done.digest, bytes: toBase64(bytes), signature, effects: done.effects ? toBase64(done.effects) : "" });
      signed.current.delete(req.id);
      setPending(null);
    } catch (e) {
      // The app is told when the person closes the sheet.
      if (e instanceof wallet.FailedError) failures.current.set(req.id, { code: "execution_failed", message: e.reason ?? "The transaction failed on the network." });
      const digest = req.kind === "transaction" && req.prepared ? wallet.mayArrive(req.prepared.bytes) : null;
      setLost(digest ? { id: req.id, digest } : null);
      // A closed passkey prompt leaves the sheet up to try again; the app hears nothing yet.
      setError(say(e));
    } finally {
      setBusy(false);
    }
  }

  function disconnect() {
    if (!account) return;
    writeConnected(
      account.address,
      readConnected(account.address).filter((o) => o !== app.origin),
    );
    setConnected(false);
  }

  const host = new URL(app.origin).host;
  const menu = (
    <>
      {connected ? <BarChoice onClick={disconnect}>Disconnect</BarChoice> : null}
      <BarChoice
        onClick={() => {
          setShown(false);
          setReloads((n) => n + 1);
        }}
      >
        Reload
      </BarChoice>
      <BarLink href={`/apps/app?id=${encodeURIComponent(`web:${host}`)}`}>Reviews</BarLink>
      <BarLink href={app.homeUrl} target="_blank" rel="noreferrer">
        Open in browser
      </BarLink>
    </>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <AppBar app={app} host={host} connected={connected} waiting={minimized && Boolean(pending)} lead={lead} onName={onName} menu={minimized ? undefined : menu}>
        {children}
      </AppBar>

      {/* Kept while minimised, so the app doesn't start again when it is brought back. */}
      <div className={minimized ? "hidden" : "relative min-h-0 flex-1"}>
        {!shown ? (
          <div className="absolute inset-0 grid place-items-center bg-background">
            <Spinner className="h-8 w-8" />
          </div>
        ) : null}
        <iframe
          key={reloads}
          ref={frame}
          src={app.homeUrl}
          title={app.name}
          // Scripts and its own storage, nothing of ReeF's: the app is on another web address.
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
          allow="clipboard-write"
          referrerPolicy="origin"
          onLoad={() => setShown(true)}
          className="h-full w-full border-0 bg-white"
        />
      </div>

      {/* Tucked away, an app doesn't put its question over what the person is doing now: its bar says it has one. */}
      <Sheet open={Boolean(pending) && !minimized} onClose={dismiss} label={`${app.name} is asking`} wide>
        {pending ? <Ask app={app} host={host} asked={pending} busy={busy} error={error} failed={failures.current.has(pending.id)} unsure={lost?.id === pending.id} onNo={dismiss} onYes={approve} /> : null}
      </Sheet>
    </div>
  );
}
