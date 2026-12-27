"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { TransactionDataBuilder } from "@mysten/sui/transactions";
import { payRequest, shop, wallet } from "@umbra/core";
import { walletConfig } from "@/lib/config";
import { useOnrampInfo } from "@/lib/onramp";
import { paidBefore, rememberPaid } from "@/lib/pay-request";
import { ShopApiError, orderAction, useOrder } from "@/lib/shop";
import { sendErrorMessage, useWalletBalances, useWalletOwner, useWalletSend, type PreparedSend } from "@/lib/wallet";
import { CoinIcon } from "./coin-icon";
import { CopyButton } from "./copy-button";
import { Big, Fact, GoLink, Job, JobEnd, JobPage, JobSkeleton, JobStuck, Name, Notice, Wrong, bigCoin } from "./job";
import { PasskeySignIn } from "./passkey-sign-in";
import { Bone } from "./skeleton";
import { Button, Spinner } from "./ui";
import { WalletDone } from "./wallet-done";

/**
 * /wallet/pay?to=…&coin=…&amount=…&for=…: someone asked to be paid, by link or
 * by QR code. The page shows exactly what is asked, to which address, and the
 * payment is still approved here with the payer's own passkey. The link fills
 * the form in; it can't do anything else.
 */
export function WalletPay() {
  const [query, setQuery] = useState<string | null>(null);
  useEffect(() => setQuery(window.location.search), []);
  const { address, viewOnly } = useWalletOwner();

  const orderId = query === null ? null : new URLSearchParams(query).get("order");
  const read = useMemo((): { order: string } | { req: payRequest.PayRequest } | { problem: string } | null => {
    if (query === null || !walletConfig) return null;
    if (!payRequest.asksOnce(query)) return { problem: "It asks for two different things." };
    if (orderId !== null) return { order: orderId };
    try {
      return { req: payRequest.parsePayRequest(query, walletConfig) };
    } catch (e) {
      return { problem: sendErrorMessage(e) };
    }
  }, [query, orderId]);

  // The development preview's `?as=` rides along on the way back.
  const keep = viewOnly && query ? `?as=${new URLSearchParams(query).get("as") ?? ""}` : "";

  return (
    <JobPage href={`/wallet${keep}`}>
      {!walletConfig ? (
        <JobStuck tone="send" title="Pay">
          The wallet isn&apos;t switched on here.
        </JobStuck>
      ) : !read ? (
        <JobSkeleton tone="send" title="Pay" />
      ) : "problem" in read ? (
        <Told title="This link can't be paid">{read.problem} Ask whoever sent it for a new one.</Told>
      ) : "order" in read ? (
        <OrderPay id={read.order} address={address} viewOnly={viewOnly} config={walletConfig} keep={keep} />
      ) : (
        <PayBody ask={{ ...read.req, lines: [], shopName: null, orderId: null }} address={address} viewOnly={viewOnly} config={walletConfig} keep={keep} />
      )}
    </JobPage>
  );
}

/** What is being asked for, whether it came as a link or as an order kept on ReeF's server. */
type Ask = payRequest.PayRequest & { lines: shop.OrderLine[]; shopName: string | null; orderId: string | null };

/** Nothing to pay here, and why. */
function Told({ title, children }: { title: string; children: ReactNode }) {
  return (
    <JobStuck tone="send" title="Pay" body={children} action={<GoLink href="/wallet">Go to your wallet</GoLink>}>
      {title}
    </JobStuck>
  );
}

/** Where more of a coin can come from. Naira turns into USDC and nothing else, and only for whoever Add money is open to. */
function More({ address, coin, network, keep }: { address: string; coin: wallet.WalletCoin; network: wallet.WalletNetwork; keep: string }) {
  const add = useOnrampInfo(coin.symbol === "USDC" ? address : null);
  if (add.isLoading) return <Bone className="h-14 w-full rounded-full" />;
  const canAdd = Boolean(add.data?.available);
  return (
    <>
      {canAdd ? (
        <GoLink href={`/wallet/add${keep}`} className="w-full">
          Add money
        </GoLink>
      ) : null}
      <GoLink href={`/wallet/receive${keep}`} quiet={canAdd} className="w-full">
        Receive {coin.symbol}
      </GoLink>
      {network === wallet.SWAP_NETWORK ? (
        <GoLink href={`/wallet/swap${keep}`} quiet className="w-full">
          Swap to {coin.symbol}
        </GoLink>
      ) : null}
    </>
  );
}

/** An order: read from the server, and shown for paying only while it can still be paid. */
function OrderPay({ id, address, viewOnly, config, keep }: { id: string; address: string | null; viewOnly: boolean; config: wallet.WalletConfig; keep: string }) {
  const [paidHere, setPaidHere] = useState(false);
  const order = useOrder(/^[0-9a-f]{32}$/.test(id) ? id : null, paidHere ? false : 6_000);
  const o = order.data;
  if (!/^[0-9a-f]{32}$/.test(id) || (order.isError && order.error instanceof ShopApiError && order.error.status === 404)) {
    return <Told title="This order isn't here">The link may be cut short. Ask whoever sent it for a new one.</Told>;
  }
  if (order.isError && !o) {
    return (
      <JobStuck tone="send" title="Pay" onRetry={() => void order.refetch()}>
        Couldn&apos;t load this order.
      </JobStuck>
    );
  }
  if (!o) return <JobSkeleton tone="send" title="Pay" />;
  const coin = config.coins.find((c) => c.symbol === o.coin && c.type === o.coinType);
  const asks = coin ? payRequest.requestAmountText(coin, o.amount) : "";
  if (!coin || o.network !== config.network) return <Told title="This order can't be paid here">It was made for a different network or coin than this wallet uses.</Told>;
  if (!paidHere) {
    if (o.status === "paid" || o.status === "refunded") {
      return (
        <Told title={o.status === "paid" ? `This order is paid` : "This order was refunded"}>
          {asks}
          {o.shopName ? ` to ${o.shopName}` : ""}
          {o.note ? ` for ${o.note}` : ""}. Nothing more is owed.{" "}
          {o.payDigest ? (
            <a href={wallet.explorerTxUrl(config.network, o.status === "refunded" && o.refundDigest ? o.refundDigest : o.payDigest)} target="_blank" rel="noreferrer" className="font-bold underline underline-offset-4">
              View receipt
            </a>
          ) : null}
        </Told>
      );
    }
    if (o.status === "cancelled") return <Told title="This order was cancelled">Don&apos;t pay it. Ask the shop for a new one.</Told>;
    if (!shop.orderPayable(o, Date.now())) return <Told title="This order has run out">It wasn&apos;t paid in time. Ask the shop for a new one.</Told>;
  }
  return <PayBody ask={{ to: o.owner, coin, amount: o.amount, note: o.note, lines: o.lines, shopName: o.shopName, orderId: o.id }} address={address} viewOnly={viewOnly} config={config} keep={keep} onPaid={() => setPaidHere(true)} />;
}

function PayBody({ ask: req, address, viewOnly, config, keep, onPaid }: { ask: Ask; address: string | null; viewOnly: boolean; config: wallet.WalletConfig; keep: string; onPaid?: () => void }) {
  const { prepare, send, canSign } = useWalletSend();
  const balances = useWalletBalances(address);
  const key = req.orderId ? `order=${req.orderId}` : payRequest.payRequestQuery(req);
  const asks = payRequest.requestAmountText(req.coin, req.amount);
  const exact = `${wallet.formatUnits(req.amount, req.coin.decimals)} ${req.coin.symbol}`;
  const big = bigCoin(req.coin.stable, req.coin.symbol, wallet.formatAmount(req.amount, req.coin.decimals, req.coin.decimals));

  const [prepared, setPrepared] = useState<PreparedSend | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [digest, setDigest] = useState<string | null>(null);
  const [before, setBefore] = useState<{ digest: string; at: number } | null>(null);
  useEffect(() => setBefore(paidBefore(key)), [key]);

  const held = balances.data?.find((b) => b.coin.symbol === req.coin.symbol)?.total;
  const own = address !== null && wallet.parseRecipient(address) === req.to;
  const enough = held !== undefined && held >= req.amount;

  // Build and dry-run the payment as soon as it can be paid, so the button signs at once
  // (a passkey prompt has to follow the tap), and again each minute so it doesn't go stale.
  const [round, setRound] = useState(0);
  // A payment that was sent and not heard of again keeps its bytes: they can only ever run once, and an order knows its payment by them.
  const [unsure, setUnsure] = useState(false);
  useEffect(() => {
    // From the tap until its outcome is known, the payment on its way is the only one there is.
    if (!address || own || !enough || digest || unsure || busy) return;
    let stale = false;
    prepare(address, { coin: req.coin, amount: req.amount, recipient: req.to })
      .then(async (p) => {
        // Tell the shop's order which transaction is coming, before it exists anywhere else:
        // that is what ties this payment to this order and to no other.
        if (req.orderId && !stale) {
          try {
            await orderAction(req.orderId, "intend", TransactionDataBuilder.getDigestFromBytes(p.bytes));
          } catch (e) {
            // Refused: the order can't be paid any more. Unreachable: the payment still works, it is just matched more slowly.
            if (e instanceof ShopApiError && e.status === 409) throw new Error("This order can't be paid any more. Reload the page to see why.");
          }
        }
        return p;
      })
      .then((p) => {
        if (stale) return;
        setPrepared(p);
        setProblem(null);
      })
      .catch((e) => {
        if (stale) return;
        setPrepared(null);
        setProblem(sendErrorMessage(e));
      });
    const again = setTimeout(() => setRound((n) => n + 1), 60_000);
    return () => {
      stale = true;
      clearTimeout(again);
    };
  }, [address, own, enough, digest, unsure, busy, round, prepare, req.coin, req.amount, req.to, req.orderId]);

  // The order can find out what became of it, from the chain. Once it is paid this page says so (OrderPay).
  useEffect(() => {
    if (!unsure || !prepared || !req.orderId) return;
    const id = req.orderId;
    const look = () => void orderAction(id, "check", TransactionDataBuilder.getDigestFromBytes(prepared.bytes)).catch(() => undefined);
    look();
    const again = setInterval(look, 5_000);
    return () => clearInterval(again);
  }, [unsure, prepared, req.orderId]);

  async function pay(p: PreparedSend) {
    setError(null);
    setBusy(true);
    // The order waits for exactly this transaction. One made ready since may have been promised to it as well.
    if (req.orderId) void orderAction(req.orderId, "intend", TransactionDataBuilder.getDigestFromBytes(p.bytes)).catch(() => undefined);
    try {
      const done = await send(p, req.orderId ? `order:${req.orderId}` : undefined);
      rememberPaid(key, done.digest);
      onPaid?.();
      setDigest(done.digest);
      // Tell the order it is paid; the server checks the chain itself. A few tries, while the network catches up.
      if (req.orderId) {
        const id = req.orderId;
        void (async () => {
          for (let i = 0; i < 12; i++) {
            const now = await orderAction(id, "check", done.digest).catch(() => null);
            if (now && now.status !== "open") return;
            await new Promise((r) => setTimeout(r, 600 + i * 300));
          }
        })();
      }
    } catch (e) {
      setError(sendErrorMessage(e));
      const lost = wallet.mayArrive(p.bytes) !== null;
      setUnsure(lost);
      if (lost) return;
      // What was built may be spent or out of date now: build it afresh for the next try.
      setPrepared(null);
      setRound((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  if (digest) {
    return (
      <WalletDone
        tone="send"
        word="Paid"
        amount={big}
        title={`Paid ${asks}`}
        detail={
          <>
            {req.shopName || req.note ? <b className="block font-black">{[req.shopName, req.note].filter(Boolean).join(" · ")}</b> : null}
            <span className="font-mono text-[14px]">
              to {req.to.slice(0, 10)}…{req.to.slice(-6)}
            </span>
          </>
        }
        justNow={`Paid ${asks}${req.shopName ? ` to ${req.shopName}` : req.note ? ` for ${req.note}` : ""} just now`}
        receiptUrl={wallet.explorerTxUrl(config.network, digest)}
      />
    );
  }

  return (
    <Job
      tone="send"
      title="Pay"
      step="ask"
      top={
        <>
          <p className="text-[17px] font-bold">Payment request</p>
          <Big {...big} max={210} className="mt-1" />
          <p className="mt-3 flex items-center gap-2 text-[17px] font-bold">
            <CoinIcon symbol={req.coin.symbol} size={26} /> {req.coin.stable ? `${exact} on Sui` : "on Sui"}
          </p>
        </>
      }
    >
      <Name>Pay to</Name>
      <div className="rounded-[22px] bg-[color:var(--field)] p-4">
        {req.shopName ? (
          <>
            <p className="break-words text-[26px] font-black leading-[1.05] tracking-[-0.035em]">{req.shopName}</p>
            <p className="mb-3 mt-1 text-[14px] leading-snug text-ink-soft">A name chosen by the owner of this address</p>
          </>
        ) : null}
        <div className="flex items-start gap-1">
          <code className="min-w-0 flex-1 break-all font-mono text-[14px] font-medium leading-relaxed">{req.to}</code>
          <CopyButton value={req.to} className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center" />
        </div>
      </div>
      <dl className="mt-3">
        {req.lines.map((l, i) => (
          <Fact key={i} label={`${l.qty} × ${l.name}`}>
            {payRequest.requestAmountText(req.coin, l.price * BigInt(l.qty))}
          </Fact>
        ))}
        {req.note ? (
          <Fact label="For" note="Written by whoever is asking">
            <span className="break-words">{req.note}</span>
          </Fact>
        ) : null}
        {address && !own ? <Fact label="Network fee">{prepared ? (prepared.fee === 0n ? "None" : `${wallet.formatAmount(prepared.fee, 9, 6)} SUI`) : req.coin.gasless ? "None" : "A little SUI"}</Fact> : null}
        {address && !own && held !== undefined ? <Fact label="You have">{`${wallet.formatAmount(held, req.coin.decimals, req.coin.stable ? 2 : 4)} ${req.coin.symbol}`}</Fact> : null}
      </dl>

      {!address ? (
        <JobEnd>
          <p className="text-[16px] leading-snug">Open your ReeF wallet to pay this, or create one in a few seconds. It works with your fingerprint, face or screen lock.</p>
          <PasskeySignIn size="lg" />
          <p className="pt-2 text-[15px] leading-snug text-ink-soft">
            Paying from another wallet? Send exactly <b className="font-black text-ink">{exact}</b> to the address above, on the Sui network only.
          </p>
        </JobEnd>
      ) : own ? (
        <JobEnd>
          <Notice>This is your own request. Send the link to whoever is paying you; you can&apos;t pay yourself.</Notice>
        </JobEnd>
      ) : balances.isError && !balances.data ? (
        <JobEnd>
          <Wrong>Couldn&apos;t load your wallet.</Wrong>
          <Button size="lg" className="w-full" onClick={() => balances.refetch()}>
            Try again
          </Button>
        </JobEnd>
      ) : held === undefined ? (
        <JobEnd>
          <Bone className="h-14 w-full rounded-full" />
        </JobEnd>
      ) : !enough && !unsure ? (
        <JobEnd>
          <Wrong>
            You don&apos;t have enough {req.coin.symbol} for this: it needs {exact}.
          </Wrong>
          <More address={address} coin={req.coin} network={config.network} keep={keep} />
        </JobEnd>
      ) : (
        <JobEnd>
          {before ? (
            <Notice tone="shop">
              You already paid this request from this device on {new Date(before.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.{" "}
              <a href={wallet.explorerTxUrl(config.network, before.digest)} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                See that receipt
              </a>
              . Paying again sends the money a second time.
            </Notice>
          ) : null}
          <p className="text-[15px] leading-snug text-ink-soft">Only pay people and shops you know. A payment can&apos;t be undone.</p>
          {viewOnly ? <p className="text-[15px] font-bold">Preview only: sign in on the live site to pay.</p> : null}
          {problem ? <Wrong>{problem}</Wrong> : null}
          {error ? <Wrong>{error}</Wrong> : null}
          <Button size="lg" className="w-full" disabled={busy || viewOnly || !canSign || !prepared} onClick={() => prepared && pay(prepared)}>
            {busy || (!prepared && !problem) ? <Spinner className="border-on-ink" /> : null}
            {busy ? "Paying…" : !prepared && !problem ? "Getting ready…" : `Pay ${asks}${before ? " again" : ""}`}
          </Button>
        </JobEnd>
      )}
    </Job>
  );
}
