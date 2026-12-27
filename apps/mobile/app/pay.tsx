import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Linking, Platform, Share, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { TransactionDataBuilder } from "@mysten/sui/transactions";
import { payRequest, shop, wallet } from "@umbra/core";
import { CopyRound } from "@/components/copy-wide";
import { Big, Bone, CoinIcon, Fact, Finished, Job, JobSkeleton, JobStuck, Main, Name, Notice, Quiet, T, Tap, Wrong, bigCoin, useGround, useHome } from "@/components/kit";
import { WalletMark } from "@/components/wallet-mark";
import { askedText } from "@/lib/asking";
import { useAuth } from "@/lib/auth";
import { WALLET_API_URL, walletConfig } from "@/lib/config";
import { useOnrampInfo } from "@/lib/onramp";
import { passkeysSupported } from "@/lib/passkey";
import { paidBefore, rememberPaid } from "@/lib/pay-request";
import { ShopApiError, orderAction, useOrder } from "@/lib/shop";
import { touch } from "@/lib/touch";
import { prepareTransfer, problemText, signAndRun, type PreparedTransfer } from "@/lib/wallet-actions";
import { useBalances } from "@/lib/wallet-data";

const TITLE = "Pay";

/** What is being asked for, whether it came as a link or as an order kept on ReeF's server. */
type Ask = payRequest.PayRequest & { lines: shop.OrderLine[]; shopName: string | null; orderId: string | null };

/**
 * "Pay": someone asked to be paid, by a link or a QR code (`q` is the part of
 * the link after the `?`). The screen shows exactly what is asked and to which
 * address, and the payment is still approved here with the payer's own
 * passkey. The link fills the screen in; it can't do anything else. The same
 * rules as the web wallet's /wallet/pay (`payRequest` and `shop` in @umbra/core).
 */
export default function Pay() {
  const { q } = useLocalSearchParams<{ q?: string }>();
  const query = typeof q === "string" ? q : "";

  const orderId = new URLSearchParams(query).get("order");
  const read = useMemo((): { order: string } | { req: payRequest.PayRequest } | { problem: string } | null => {
    if (!walletConfig) return null;
    if (!payRequest.asksOnce(query)) return { problem: "It asks for two different things." };
    if (orderId !== null) return { order: orderId };
    try {
      return { req: payRequest.parsePayRequest(query, walletConfig) };
    } catch (e) {
      return { problem: problemText(e, "payment") };
    }
  }, [query, orderId]);

  if (!read) {
    return (
      <JobStuck tone="send" title={TITLE}>
        The wallet isn&apos;t part of this build
      </JobStuck>
    );
  }
  if ("problem" in read) return <Told title="This link can't be paid">{`${read.problem} Ask whoever sent it for a new one.`}</Told>;
  // Another request opened over this one starts from nothing: what was made ready for the first is never signed for the second.
  if ("order" in read) return <OrderPay key={query} id={read.order} />;
  return <PayBody key={query} ask={{ ...read.req, lines: [], shopName: null, orderId: null }} />;
}

/** Nothing to pay here, and why. */
function Told({ title, children, receipt }: { title: string; children: string; receipt?: string | null }) {
  const home = useHome();
  return (
    <JobStuck
      tone="send"
      title={TITLE}
      body={children}
      action={
        <>
          <Main label="Go to your wallet" onPress={home} />
          {receipt ? <Quiet label="View receipt" onPress={() => void Linking.openURL(wallet.explorerTxUrl(walletConfig!.network, receipt))} /> : null}
        </>
      }
    >
      {title}
    </JobStuck>
  );
}

/** An order: read from the server, and shown for paying only while it can still be paid. */
function OrderPay({ id }: { id: string }) {
  const config = walletConfig!;
  // From the tap on Pay it is this phone's own payment that is awaited: the order turning "paid" must not take its place.
  const [paying, setPaying] = useState(false);
  const valid = /^[0-9a-f]{32}$/.test(id);
  const order = useOrder(valid ? id : null, paying ? false : 6_000);
  const o = order.data;
  if (!valid || (order.isError && order.error instanceof ShopApiError && order.error.status === 404)) {
    return <Told title="This order isn't here">The link may be cut short. Ask whoever sent it for a new one.</Told>;
  }
  if (order.isError && !o) {
    return (
      <JobStuck tone="send" title={TITLE} body="Nothing was paid." onRetry={() => void order.refetch()}>
        Couldn&apos;t load this order
      </JobStuck>
    );
  }
  if (!o) return <JobSkeleton tone="send" title={TITLE} />;
  const coin = config.coins.find((c) => c.symbol === o.coin && c.type === o.coinType);
  if (!coin || o.network !== config.network) return <Told title="This order can't be paid here">It was made for a different network or coin than this wallet uses.</Told>;
  if (!paying) {
    if (o.status === "paid" || o.status === "refunded") {
      return (
        <Told title={o.status === "paid" ? "This order is paid" : "This order was refunded"} receipt={o.status === "refunded" && o.refundDigest ? o.refundDigest : o.payDigest}>
          {`${askedText(coin, o.amount)}${o.shopName ? ` to ${o.shopName}` : ""}${o.note ? ` for ${o.note}` : ""}. Nothing more is owed.`}
        </Told>
      );
    }
    if (o.status === "cancelled") return <Told title="This order was cancelled">Don&apos;t pay it. Ask the shop for a new one.</Told>;
    if (!shop.orderPayable(o, Date.now())) return <Told title="This order has run out">It wasn&apos;t paid in time. Ask the shop for a new one.</Told>;
  }
  return <PayBody ask={{ to: o.owner, coin, amount: o.amount, note: o.note, lines: o.lines, shopName: o.shopName, orderId: o.id }} onPaying={setPaying} />;
}

/** Where more of a coin can come from. Naira turns into USDC and nothing else, and only for whoever Add money is open to. */
function More({ address, coin }: { address: string; coin: wallet.WalletCoin }) {
  const router = useRouter();
  const add = useOnrampInfo(coin.symbol === "USDC" ? address : null);
  if (add.isLoading) return <Bone width="100%" height={58} radius={29} />;
  const Receive = add.data?.available ? Quiet : Main;
  return (
    <>
      {add.data?.available ? <Main label="Add money" onPress={() => router.push("/add" as never)} /> : null}
      <Receive label={`Receive ${coin.symbol}`} onPress={() => router.push("/receive" as never)} />
      {walletConfig!.network === wallet.SWAP_NETWORK ? <Quiet label={`Swap to ${coin.symbol}`} onPress={() => router.push("/swap" as never)} /> : null}
    </>
  );
}

function PayBody({ ask: req, onPaying }: { ask: Ask; onPaying?: (paying: boolean) => void }) {
  const qc = useQueryClient();
  const config = walletConfig!;
  const { address, passkeyWallet } = useAuth();
  const balances = useBalances(address);
  const key = req.orderId ? `order=${req.orderId}` : payRequest.payRequestQuery(req);
  const asks = askedText(req.coin, req.amount);
  const exact = `${wallet.formatUnits(req.amount, req.coin.decimals)} ${req.coin.symbol}`;
  const big = bigCoin(req.coin.stable, req.coin.symbol, wallet.formatAmount(req.amount, req.coin.decimals, req.coin.decimals));

  const [prepared, setPrepared] = useState<PreparedTransfer | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [digest, setDigest] = useState<string | null>(null);
  const [before, setBefore] = useState<{ digest: string; at: number } | null>(null);
  useEffect(() => {
    let live = true;
    void paidBefore(key).then((v) => live && setBefore(v));
    return () => {
      live = false;
    };
  }, [key]);

  const held = balances.data?.find((b) => b.coin.symbol === req.coin.symbol)?.total;
  const own = address !== null && wallet.parseRecipient(address) === req.to;
  const enough = held !== undefined && held >= req.amount;

  // Build and try out the payment as soon as it can be paid, so the button signs exactly what
  // was tried, and again each minute so it doesn't go stale.
  const [round, setRound] = useState(0);
  // A payment that was sent and not heard of again keeps its bytes: they can only ever run once, and an order knows its payment by them.
  const [unsure, setUnsure] = useState(false);
  useEffect(() => {
    // From the tap until its outcome is known, the payment on its way is the only one there is.
    if (!address || own || !enough || digest || unsure || busy) return;
    let stale = false;
    (async () => {
      try {
        const built = await prepareTransfer(address, req.coin, req.amount, req.to);
        if (stale) return;
        // Tell the shop's order which transaction is coming, before it exists anywhere else:
        // that is what ties this payment to this order and to no other.
        if (req.orderId) {
          try {
            await orderAction(req.orderId, "intend", TransactionDataBuilder.getDigestFromBytes(built.bytes));
          } catch (e) {
            // Refused: the order can't be paid any more. Unreachable: the payment still works, it is just matched more slowly.
            if (e instanceof ShopApiError && e.status === 409) throw new Error("This order can't be paid any more. Go back and open it again to see why.");
          }
        }
        if (stale) return;
        setPrepared(built);
        setProblem(null);
      } catch (e) {
        if (stale) return;
        setPrepared(null);
        setProblem(problemText(e, "payment"));
      }
    })();
    const again = setTimeout(() => setRound((n) => n + 1), 60_000);
    return () => {
      stale = true;
      clearTimeout(again);
    };
  }, [address, own, enough, digest, unsure, busy, round, req.coin, req.amount, req.to, req.orderId]);

  // The order can find out what became of it, from the chain. Once it is paid this screen says so (OrderPay).
  useEffect(() => {
    if (!unsure || !prepared || !req.orderId) return;
    const id = req.orderId;
    const look = () => void orderAction(id, "check", TransactionDataBuilder.getDigestFromBytes(prepared.bytes)).catch(() => undefined);
    look();
    const again = setInterval(look, 5_000);
    return () => clearInterval(again);
  }, [unsure, prepared, req.orderId]);

  async function pay(p: PreparedTransfer) {
    if (!passkeyWallet) return;
    setError(null);
    setBusy(true);
    onPaying?.(true);
    // The order waits for exactly this transaction. One made ready since may have been promised to it as well.
    if (req.orderId) void orderAction(req.orderId, "intend", TransactionDataBuilder.getDigestFromBytes(p.bytes)).catch(() => undefined);
    try {
      const done = await signAndRun(passkeyWallet, p.bytes, "send", "The payment failed on the network. Nothing was sent.", req.orderId ? `order:${req.orderId}` : undefined);
      void rememberPaid(key, done.digest);
      setDigest(done.digest);
      void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
      void qc.invalidateQueries({ queryKey: ["wallet-activity"] });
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
      touch.wrong();
      onPaying?.(false);
      setError(problemText(e, "payment"));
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
    const said = [req.shopName, req.note].filter(Boolean).join(" · ");
    return (
      <Finished
        tone="send"
        word="Paid"
        amount={big}
        title={`Paid ${asks}`}
        detail={
          <View style={{ gap: 3 }}>
            {said ? (
              <T w="black" size={19} lh={1.2}>
                {said}
              </T>
            ) : null}
            <T size={17}>
              to <T w="mono" size={14.5}>{`${req.to.slice(0, 10)}…${req.to.slice(-6)}`}</T>
            </T>
          </View>
        }
        justNow={`Paid ${asks}${req.shopName ? ` to ${req.shopName}` : req.note ? ` for ${req.note}` : ""} just now`}
        receiptUrl={wallet.explorerTxUrl(config.network, digest)}
      />
    );
  }

  const twice = before !== null;
  let foot: ReactNode;
  if (!address) foot = <NoWallet />;
  else if (own) {
    const url = `${WALLET_API_URL}${req.orderId ? shop.orderPayPath(req.orderId) : `${payRequest.PAY_PATH}?${key}`}`;
    foot = <Main icon="share" label="Share the link" onPress={() => void Share.share(Platform.OS === "ios" ? { url } : { message: url }).catch(() => undefined)} />;
  } else if (balances.isError && !balances.data) {
    foot = (
      <>
        <Wrong>Couldn&apos;t load your wallet. Your money isn&apos;t affected.</Wrong>
        <Main label="Try again" onPress={() => void balances.refetch()} />
      </>
    );
  } else if (held === undefined) foot = <Bone width="100%" height={58} radius={29} />;
  else if (!enough && !unsure) {
    foot = (
      <>
        <Wrong>{`You don't have enough ${req.coin.symbol} for this: it needs ${exact}.`}</Wrong>
        <More address={address} coin={req.coin} />
      </>
    );
  } else {
    foot = (
      <>
        {passkeyWallet ? null : (
          <T w="bold" size={15}>
            Preview only: open your wallet with its passkey to pay.
          </T>
        )}
        {problem ? <Wrong>{problem}</Wrong> : null}
        {error ? <Wrong>{error}</Wrong> : null}
        {problem && !prepared ? (
          <Main
            label="Try again"
            onPress={() => {
              setProblem(null);
              setRound((n) => n + 1);
            }}
          />
        ) : (
          <Main label={busy ? "Paying…" : !prepared ? "Getting ready…" : `Pay ${asks}${twice ? " again" : ""}`} busy={busy || !prepared} disabled={!passkeyWallet} onPress={() => prepared && void pay(prepared)} />
        )}
      </>
    );
  }

  return (
    <Job
      tone="send"
      title={TITLE}
      step="ask"
      held={busy}
      top={
        <>
          <T w="bold" size={17}>
            Payment request
          </T>
          <Big {...big} max={200} style={{ marginTop: 2 }} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 9, marginTop: 8 }}>
            <CoinIcon symbol={req.coin.symbol} size={26} />
            <T w="bold" size={17}>
              {req.coin.stable ? `${exact} on Sui` : "on Sui"}
            </T>
          </View>
        </>
      }
      foot={foot}
    >
      {own ? (
        <View style={{ marginBottom: 22 }}>
          <Notice tone="receive">This is your own request. Send the link to whoever is paying you; you can&apos;t pay yourself.</Notice>
        </View>
      ) : twice ? (
        <View style={{ marginBottom: 22 }}>
          <Notice tone="shop">
            <T w="bold" size={15} lh={1.35}>
              {`You already paid this request from this phone on ${new Date(before.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}. Paying again sends the money a second time.`}
            </T>
            <Tap scale={0.98} hitSlop={8} onPress={() => void Linking.openURL(wallet.explorerTxUrl(config.network, before.digest))} style={{ alignSelf: "flex-start", minHeight: 36, justifyContent: "center" }}>
              <T w="black" size={15} style={{ textDecorationLine: "underline" }}>
                See that receipt
              </T>
            </Tap>
          </Notice>
        </View>
      ) : null}
      <Name>Pay to</Name>
      <PayTo to={req.to} shopName={req.shopName} />
      <View style={{ marginTop: 8 }}>
        {req.lines.map((l, i) => (
          <Fact key={i} label={`${l.qty} × ${l.name}`}>
            {askedText(req.coin, l.price * BigInt(l.qty))}
          </Fact>
        ))}
        {req.note ? (
          <Fact label="For" note="Written by whoever is asking" last={!address || own}>
            {req.note}
          </Fact>
        ) : null}
        {address && !own ? (
          <>
            <Fact label="Network fee">{prepared ? (prepared.fee === 0n ? "None" : `${wallet.formatAmount(prepared.fee, 9, 6)} SUI`) : req.coin.gasless ? "None" : "A little SUI"}</Fact>
            <Fact label="You have" last>
              {held === undefined ? balances.isError ? "Not known right now" : <Bone width={92} height={18} radius={9} /> : `${wallet.formatAmount(held, req.coin.decimals, req.coin.stable ? 2 : 4)} ${req.coin.symbol}`}
            </Fact>
          </>
        ) : null}
      </View>
      {own ? null : (
        <T size={15} color="soft" style={{ marginTop: 6 }}>
          {address ? "Only pay people and shops you know. A payment can't be undone." : `Paying from another wallet? Send exactly ${exact} to the address above, on the Sui network only.`}
        </T>
      )}
    </Job>
  );
}

/** Who asks: the address, which is what gets paid, and the picture it draws; the name first when it is a shop's. */
function PayTo({ to, shopName }: { to: string; shopName: string | null }) {
  const g = useGround();
  return (
    <View style={{ borderRadius: 22, padding: 14, gap: 12, backgroundColor: g.field }}>
      {shopName ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <WalletMark address={to} size={52} />
          <View style={{ flex: 1 }}>
            <T w="black" size={24} lh={1.1}>
              {shopName}
            </T>
            <T size={14} color="soft" style={{ marginTop: 2 }}>
              A name chosen by the owner of this address
            </T>
          </View>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        {shopName ? null : <WalletMark address={to} size={52} />}
        <T w="mono" size={14.5} lh={1.5} selectable style={{ flex: 1 }}>
          {to}
        </T>
        <CopyRound value={to} label="Copy the address" />
      </View>
    </View>
  );
}

/** Nobody's wallet is open on this phone: make one or open theirs, and the request is still here. */
function NoWallet() {
  const { createWallet, openWallet } = useAuth();
  const [doing, setDoing] = useState<"make" | "find" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = (what: "make" | "find", work: () => Promise<void>) => {
    setError(null);
    setDoing(what);
    void work()
      .catch((e: unknown) => {
        touch.wrong();
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setDoing(null));
  };
  if (!passkeysSupported()) return <Wrong>This phone can&apos;t open a ReeF wallet yet. Set a screen lock and update it, then open this link again.</Wrong>;
  return (
    <>
      {error ? (
        <Wrong>{error}</Wrong>
      ) : (
        <T w="bold" size={15} lh={1.35}>
          Open your ReeF wallet to pay this, or make one in a few seconds. It works with your fingerprint, face or screen lock.
        </T>
      )}
      <Main label="I have a ReeF wallet" busy={doing === "find"} disabled={doing !== null} onPress={() => run("find", openWallet)} />
      <Quiet label="Make my wallet" disabled={doing !== null} onPress={() => run("make", createWallet)} />
    </>
  );
}
