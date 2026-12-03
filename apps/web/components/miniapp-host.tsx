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
 *  - Nothing is ever signed without a tap on a ReeF button. A transaction is
 *    built and tried out on the network first, and the sheet shows what it
 *    would do to this wallet. Exactly those bytes are then signed.
 *  - An app may pay the fee itself (a sponsored transaction). ReeF then signs
 *    the sponsor's exact transaction and hands the signature back; the app sends it.
 *  - One request at a time.
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Transaction } from "@mysten/sui/transactions";
import { fromBase64, normalizeSuiAddress, toBase64 } from "@mysten/sui/utils";
import { useQueryClient } from "@tanstack/react-query";
import { createSuiClient, passkey, wallet } from "@umbra/core";
import { WALLET_NETWORK } from "@/lib/config";
import { MINIAPP_PROTOCOL, type MiniApp, type MiniAppNetwork } from "@/lib/miniapp";
import { usePasskeyWallet, walletPasskeyProvider } from "@/lib/passkey-wallet";
import { useTheme } from "@/lib/theme";
import { sendErrorMessage } from "@/lib/wallet";
import { Sheet } from "./wallet-home";
import { Button, Spinner } from "./ui";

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

class RequestError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

/** One line of "what this would do to your wallet". */
interface Change {
  label: string;
  /** signed, already formatted */
  amount: string;
  out: boolean;
}

interface PreparedTx {
  network: MiniAppNetwork;
  bytes: Uint8Array;
  changes: Change[];
  /** network fee in SUI, formatted; null when the network charges nothing */
  fee: string | null;
  /** the app pays the fee, not the user */
  sponsored: boolean;
  /** the Move functions it calls, or the kind of step when it calls none */
  steps: string[];
}

type Pending =
  | { kind: "connect"; id: number }
  | { kind: "message"; id: number; bytes: Uint8Array; text: string | null }
  | { kind: "transaction"; id: number; execute: boolean; prepared: PreparedTx | null; error: string | null }
  | { kind: "link"; id: number; url: string };

function coinLabel(network: MiniAppNetwork, coinType: string): { label: string; decimals: number | null } {
  const norm = (t: string) => t.replace(/^0x0*/, "0x");
  const known = wallet.walletConfig(network).coins.find((c) => norm(c.type) === norm(coinType));
  if (known) return { label: known.symbol, decimals: known.decimals };
  // An unknown coin is named by its type: a symbol could be chosen to look like a dollar.
  const parts = coinType.split("::");
  return { label: `${parts[parts.length - 1] ?? coinType} (${coinType.slice(0, 8)}…)`, decimals: null };
}

function shortFn(pkg: string, mod: string, fn: string) {
  return `${pkg.length > 12 ? `${pkg.slice(0, 6)}…${pkg.slice(-4)}` : pkg}::${mod}::${fn}`;
}

/** Build the app's transaction for this wallet and try it out on the network. */
async function prepareTx(json: string, chain: unknown, app: MiniApp, address: string, execute: boolean): Promise<PreparedTx> {
  const network = typeof chain === "string" && chain.startsWith("sui:") ? chain.slice(4) : chain;
  if (network !== "mainnet" && network !== "testnet") throw new RequestError("invalid_request", "ReeF signs for sui:mainnet and sui:testnet.");
  if (!app.networks.includes(network)) throw new RequestError("invalid_request", `This app's manifest doesn't list ${network}.`);

  let tx: Transaction;
  try {
    tx = Transaction.from(json);
  } catch {
    throw new RequestError("invalid_request", "That isn't a Sui transaction.");
  }
  const data = tx.getData();
  if (data.sender && normalizeSuiAddress(data.sender) !== normalizeSuiAddress(address)) {
    throw new RequestError("invalid_request", "The transaction is for a different address.");
  }
  // Someone else paying the fee: their signature is over these exact bytes, so nothing may be
  // filled in here, and only they can send it.
  const sponsored = Boolean(data.gasData.owner && normalizeSuiAddress(data.gasData.owner) !== normalizeSuiAddress(address));
  if (sponsored) {
    if (execute) throw new RequestError("invalid_request", "A sponsored transaction is sent by its sponsor: ask for signTransaction.");
    if (!data.gasData.payment?.length || !data.gasData.budget || !data.gasData.price) {
      throw new RequestError("invalid_request", "A sponsored transaction must arrive with its gas already set.");
    }
  }
  tx.setSender(address);

  const steps = data.commands.map((c) => {
    const call = (c as { MoveCall?: { package: string; module: string; function: string } }).MoveCall;
    if (call) return shortFn(call.package, call.module, call.function);
    return (c as { $kind?: string }).$kind ?? Object.keys(c)[0] ?? "step";
  });

  const client = clientFor(network);
  let bytes: Uint8Array;
  try {
    bytes = await tx.build({ client });
  } catch (e) {
    throw new RequestError("simulation_failed", say(e));
  }
  const sim = await client.core.simulateTransaction({ transaction: bytes, include: { effects: true, balanceChanges: true } });
  const done = sim.Transaction ?? sim.FailedTransaction;
  const effects = done?.effects;
  if (sim.$kind !== "Transaction" || !effects?.status.success) {
    throw new RequestError("simulation_failed", effects?.status.error?.message ?? "The network refused this transaction when it was tried out.");
  }

  const g = effects.gasUsed;
  const feeMist = sponsored || wallet.isGaslessBuilt(tx) ? 0n : BigInt(g.computationCost) + BigInt(g.storageCost) - BigInt(g.storageRebate);
  const mine = (done?.balanceChanges ?? []).filter((c) => normalizeSuiAddress(c.address) === normalizeSuiAddress(address));
  const changes: Change[] = [];
  for (const c of mine) {
    let amount = BigInt(c.amount);
    // The fee is shown on its own line, so take it back out of the SUI that leaves.
    if (c.coinType.replace(/^0x0*/, "0x") === "0x2::sui::SUI" && feeMist > 0n) amount += feeMist;
    if (amount === 0n) continue;
    const { label, decimals } = coinLabel(network, c.coinType);
    const abs = amount < 0n ? -amount : amount;
    const shown = decimals === null ? `${abs} units` : wallet.formatAmount(abs, decimals, Math.min(decimals, 9), 0);
    changes.push({ label, amount: `${amount < 0n ? "−" : "+"}${shown}`, out: amount < 0n });
  }
  return { network, bytes, changes, steps, sponsored, fee: feeMist > 0n ? wallet.formatAmount(feeMist, 9, 6, 0) : null };
}

export function MiniAppHost({ app, onClose }: { app: MiniApp; onClose?: () => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const account = usePasskeyWallet();
  const theme = useTheme();
  const frame = useRef<HTMLIFrameElement>(null);
  const [shown, setShown] = useState(false);
  const [connected, setConnected] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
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
  const refuse = useCallback((id: number, code: string, message: string) => post({ id, error: { code, message } }), [post]);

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

      const ask = (next: Pending) => {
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

  /** Close the sheet without approving: the app is told no. */
  const dismiss = useCallback(() => {
    if (!pending || busy) return;
    const failure = failures.current.get(pending.id);
    failures.current.delete(pending.id);
    if (failure) refuse(pending.id, failure.code, failure.message);
    else if (pending.kind === "link") reply(pending.id, null);
    else refuse(pending.id, "rejected", "The user said no.");
    setPending(null);
    setError(null);
  }, [pending, busy, refuse, reply]);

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
      const signature = await passkey.signTransactionWithPasskey(account, walletPasskeyProvider(), bytes);
      if (!req.execute) {
        reply(req.id, { bytes: toBase64(bytes), signature });
        return setPending(null);
      }
      const client = clientFor(network);
      const res = await client.core.executeTransaction({ transaction: bytes, signatures: [signature], include: { effects: true } });
      const done = res.Transaction ?? res.FailedTransaction;
      if (done?.digest) await client.core.waitForTransaction({ digest: done.digest }).catch(() => {});
      void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
      if (res.$kind !== "Transaction" || done?.effects?.status.success === false) {
        // The app is told when the person closes the sheet.
        setError("The transaction ran and failed on the network. A network fee may have been paid.");
        failures.current.set(req.id, { code: "execution_failed", message: done?.effects?.status.error?.message ?? "The transaction failed on the network." });
        return;
      }
      const raw = (res.Transaction.effects as { bcs?: Uint8Array } | undefined)?.bcs;
      reply(req.id, { digest: res.Transaction.digest, bytes: toBase64(bytes), signature, effects: raw ? toBase64(raw) : "" });
      setPending(null);
    } catch (e) {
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
  const tx = pending?.kind === "transaction" ? pending : null;
  const real = tx?.prepared?.network === "mainnet";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-3 border-b border-[color:var(--glass-border)] px-4 py-2 text-xs text-ink-soft">
        <span className="min-w-0 flex-1 truncate font-mono">{host}</span>
        {connected ? (
          <button type="button" onClick={disconnect} className="font-semibold text-ink hover:underline">
            Disconnect
          </button>
        ) : (
          <span>Not connected</span>
        )}
        <button
          type="button"
          onClick={() => {
            setShown(false);
            setReloads((n) => n + 1);
          }}
          className="font-semibold text-ink hover:underline"
        >
          Reload
        </button>
        <Link href={`/apps/app?id=${encodeURIComponent(`web:${host}`)}`} className="font-semibold text-ink hover:underline">
          Reviews
        </Link>
        <a href={app.homeUrl} target="_blank" rel="noreferrer" className="font-semibold text-ink hover:underline">
          Open in browser
        </a>
      </div>

      <div className="relative min-h-0 flex-1">
        {!shown ? (
          <div className="absolute inset-0 grid place-items-center bg-background">
            <Spinner />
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

      <Sheet open={Boolean(pending)} onClose={dismiss} label={`${app.name} is asking`}>
        {pending ? (
          <div className="space-y-4 px-3 pb-2">
            <div>
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-ink-faint">{host}</p>
              <h2 className="mt-1 text-[22px] font-black leading-tight tracking-tight">
                {pending.kind === "connect"
                  ? `Connect to ${app.name}?`
                  : pending.kind === "message"
                    ? `${app.name} wants you to sign a message`
                    : pending.kind === "link"
                      ? "Open this link?"
                      : `${app.name} wants you to approve a transaction`}
              </h2>
            </div>

            {pending.kind === "connect" ? (
              <p className="text-sm leading-relaxed text-ink-soft">
                It will see your wallet address, and with it your balances and history, which are public on Sui. It can&apos;t move anything: every
                transaction still needs your approval here.
              </p>
            ) : null}

            {pending.kind === "message" ? (
              <>
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-2xl bg-surface-muted p-3 font-mono text-[13px]">
                  {pending.text ?? `${pending.bytes.length} bytes that aren't text: ${toBase64(pending.bytes).slice(0, 120)}…`}
                </pre>
                <p className="text-sm leading-relaxed text-ink-soft">Signing a message moves no money. Sign only what you understand.</p>
              </>
            ) : null}

            {pending.kind === "link" ? <p className="break-all rounded-2xl bg-surface-muted p-3 font-mono text-[13px]">{pending.url}</p> : null}

            {tx ? (
              tx.error ? (
                <p className="rounded-2xl bg-surface-muted p-3 text-sm text-danger">{tx.error}</p>
              ) : !tx.prepared ? (
                <div className="flex items-center gap-3 rounded-2xl bg-surface-muted p-4 text-sm text-ink-soft">
                  <Spinner /> Trying it out on the network…
                </div>
              ) : (
                <>
                  <div className="rounded-2xl bg-surface-muted p-3">
                    <p className="px-1 pb-1 font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">
                      {real ? "What changes in your wallet · real money" : "What changes in your wallet · Sui testnet, test money"}
                    </p>
                    {tx.prepared.changes.length ? (
                      tx.prepared.changes.map((c) => (
                        <div key={c.label} className="flex items-baseline justify-between gap-3 px-1 py-1.5">
                          <span className="min-w-0 truncate text-sm font-semibold">{c.label}</span>
                          <span className={`shrink-0 font-mono text-[15px] font-bold ${c.out ? "text-danger" : "text-[#16c784]"}`}>{c.amount}</span>
                        </div>
                      ))
                    ) : (
                      <p className="px-1 py-1.5 text-sm text-ink-soft">No coins leave or arrive.</p>
                    )}
                    <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-[color:var(--glass-border)] px-1 pt-2 text-sm text-ink-soft">
                      <span>Network fee</span>
                      <span className="font-mono">{tx.prepared.sponsored ? `Paid by ${app.name}` : tx.prepared.fee ? `${tx.prepared.fee} SUI` : "None"}</span>
                    </div>
                  </div>
                  <details className="rounded-2xl bg-surface-muted p-3 text-sm">
                    <summary className="cursor-pointer font-semibold">What it runs ({tx.prepared.steps.length})</summary>
                    <ul className="mt-2 space-y-1 font-mono text-xs text-ink-soft">
                      {tx.prepared.steps.map((s, i) => (
                        <li key={i} className="break-all">
                          {s}
                        </li>
                      ))}
                    </ul>
                  </details>
                  <p className="text-sm leading-relaxed text-ink-soft">
                    {app.name} wrote this transaction, not ReeF. The list above covers coins only: a transaction can also move other things you own
                    (collectibles, positions). Approve only if you trust this app.
                  </p>
                </>
              )
            ) : null}

            {error ? <p className="text-sm text-danger">{error}</p> : null}

            <div className="grid grid-cols-2 gap-2.5">
              <Button variant="outline" size="lg" disabled={busy} onClick={dismiss}>
                {tx?.error || (error && failures.current.has(pending.id)) ? "Close" : pending.kind === "link" ? "Cancel" : "Reject"}
              </Button>
              <Button size="lg" disabled={busy || Boolean(tx && (!tx.prepared || tx.error)) || failures.current.has(pending.id)} onClick={approve}>
                {busy ? <Spinner className="border-on-ink" /> : null}
                {pending.kind === "connect" ? "Connect" : pending.kind === "link" ? "Open" : pending.kind === "message" ? "Sign" : "Approve"}
              </Button>
            </div>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
