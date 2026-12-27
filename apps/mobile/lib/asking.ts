import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { payRequest, wallet } from "@umbra/core";
import { walletConfig } from "./config";
import { useNewestActivity } from "./pay-request";
import { createOrder, orderAction, useOrder } from "./shop";
import { touch } from "./touch";
import { problemText } from "./wallet-actions";
import { walletClient } from "./wallet-client";

/** An amount asked for, to its last digit (`$12.50`, `0.00001 SUI`): a button says exactly what it does. */
export const askedText = (coin: wallet.WalletCoin, amount: bigint) => (coin.stable ? `$${wallet.formatAmount(amount, coin.decimals, coin.decimals)}` : `${wallet.formatAmount(amount, coin.decimals, coin.decimals, 0)} ${coin.symbol}`);

/** A request on the screen: what was asked, and what this wallet held of that coin when it went up. */
export type Asked = {
  req: payRequest.PayRequest;
  since: number;
  before: bigint;
  /** the order kept on ReeF's server for this request; null when it couldn't be made and the link itself carries the request */
  orderId: string | null;
};
type Step = { name: "form" } | ({ name: "waiting" } & Asked) | ({ name: "paid"; at: number } & Asked);

/**
 * Asking to be paid an exact amount: type it, show the code, and the screen
 * says "Paid" when the money lands. The code is a link to ReeF's pay page with
 * the amount filled in; whoever pays still checks and approves it on their own
 * phone. The same rules as the web wallet's (apps/web/components/wallet-receive.tsx).
 * `on` is whether asking is what is on the screen: nothing is read until it is.
 */
export function useAsking(address: string, on: boolean) {
  const qc = useQueryClient();
  const config = walletConfig!;
  // Dollars first: that is what a price is in.
  const coins = [...config.coins].sort((a, b) => Number(b.stable) - Number(a.stable));
  const [symbol, setSymbol] = useState(coins[0]!.symbol);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [step, setStep] = useState<Step>({ name: "form" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** the code last shown, until it is paid or cancelled */
  const last = useRef<Asked | null>(null);

  const coin = coins.find((c) => c.symbol === symbol) ?? coins[0]!;
  const waiting = step.name === "waiting" ? step : null;
  const paid = step.name === "paid" ? step : null;

  const held = async (c: wallet.WalletCoin) => (await wallet.getWalletBalances(walletClient!, address, [c]))[0]?.total ?? 0n;

  // While the code is up, look at the balance every couple of seconds: that is the quickest way to know.
  const watch = useQuery({
    queryKey: ["pay-request-watch", address, waiting?.req.coin.symbol, waiting?.since],
    enabled: Boolean(waiting && walletClient),
    refetchInterval: 2_500,
    gcTime: 0,
    queryFn: () => held(waiting!.req.coin),
  });
  /** what the balance says since the code went up: this payment, more money than it, or nothing yet */
  const came = waiting && watch.data !== undefined ? payRequest.balanceSays(waiting.before, watch.data, waiting.req.amount) : null;
  useEffect(() => {
    // Without an order, exactly this amount arriving is all there is to go by. With one, "paid" is the order being paid.
    if (!waiting || waiting.orderId || came !== "paid") return;
    setStep({ ...waiting, name: "paid", at: Date.now() });
    void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
    void qc.invalidateQueries({ queryKey: ["wallet-activity"] });
  }, [waiting, came, qc]);

  // The order itself: a ReeF payer's wallet marks it paid the moment it pays.
  const order = useOrder(waiting?.orderId ?? null, waiting ? 2_000 : false);
  /** money came in, and whether it is this payment is being looked up */
  const [checking, setChecking] = useState(false);
  const total = watch.data?.toString();
  useEffect(() => {
    // Money came in, from anybody. A payment from another wallet says nothing to ReeF, so ask the server to
    // find it, or the history when there is no order. Again from the start each time the balance changes.
    if (!came || !waiting) return;
    const id = waiting.orderId;
    let stopped = false;
    let tries = 0;
    let next: ReturnType<typeof setTimeout> | undefined;
    const look = async () => {
      // Two minutes on it was somebody else's money. The code is still up, so go on looking, less often.
      const slowly = tries++ >= 40;
      setChecking(!slowly);
      if (id) {
        const now = await orderAction(id, "check").catch(() => null);
        if (stopped) return;
        if (now && now.status !== "open") return void qc.setQueryData(["shop", "order", id], now);
      } else await qc.refetchQueries({ queryKey: ["wallet-activity-newest"], type: "active" });
      if (!stopped) next = setTimeout(look, slowly ? 12_000 : 3_000);
    };
    void look();
    return () => {
      stopped = true;
      clearTimeout(next);
      setChecking(false);
    };
  }, [came, total, waiting?.orderId, waiting?.since, qc]);

  // The history says who paid and gives the receipt; it trails the balance by a few seconds.
  const [payment, setPayment] = useState<{ for: number; digest: string; from: string | null } | null>(null);
  useEffect(() => {
    if (!waiting?.orderId || order.data?.id !== waiting.orderId || order.data.status !== "paid") return;
    setPayment({ for: waiting.since, digest: order.data.payDigest!, from: order.data.payer });
    setStep({ ...waiting, name: "paid", at: Date.now() });
    void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
    void qc.invalidateQueries({ queryKey: ["wallet-activity"] });
    void qc.invalidateQueries({ queryKey: ["shop", "sales"] });
  }, [waiting, order.data, qc]);
  const found = paid && payment?.for === paid.since ? payment : null;
  const newest = useNewestActivity(on ? address : null, paid && !found ? 4_000 : 45_000);
  useEffect(() => {
    const ask = paid ?? (waiting && !waiting.orderId && came ? waiting : null);
    if (!ask || found || !newest.data) return;
    const hit = payRequest.findPayment(newest.data.items, ask.req, ask.since);
    if (!hit) return;
    setPayment({ for: ask.since, digest: hit.digest, from: hit.counterparty });
    if (paid) return;
    setStep({ ...ask, name: "paid", at: Date.now() });
    void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
  }, [paid, waiting, came, found, newest.data, qc]);

  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const today = newest.data ? payRequest.takings(newest.data.items, config.coins, midnight.getTime()) : null;
  // The newest page may not reach back to this morning on a busy day.
  const oldest = newest.data?.items[newest.data.items.length - 1]?.at ?? null;
  const partly = Boolean(newest.data?.more && oldest !== null && oldest >= midnight.getTime());

  let asking: bigint | null = null;
  /** why what is typed can't be asked for; nothing typed yet is no trouble */
  let problem: string | null = null;
  try {
    asking = payRequest.requestAmount(amount, coin);
  } catch (e) {
    if (Number(amount) > 0) problem = problemText(e, "request");
  }

  async function create() {
    setError(null);
    if (asking === null) return;
    if (!walletClient) return setError("The wallet isn't available here");
    const value = asking;
    const tidy = payRequest.tidyNote(note);
    // Back from the code and nothing changed: the same request goes up again, not a second one for the same money.
    const same = last.current;
    if (same && same.req.coin.symbol === coin.symbol && same.req.amount === value && same.req.note === tidy) return setStep({ ...same, name: "waiting" });
    setBusy(true);
    try {
      const before = await held(coin);
      // Kept on ReeF's server so this payment is told apart from every other. If that can't be done, the link alone still works.
      const made = await createOrder({ owner: address, coin: coin.symbol, amount: value, ...(tidy ? { note: tidy } : {}) }).catch(() => null);
      // A little before now: the network's clock and this phone's don't agree to the second.
      const asked: Asked = { req: { to: address, coin, amount: value, note: tidy }, since: Date.now() - 30_000, before, orderId: made?.id ?? null };
      last.current = asked;
      setStep({ ...asked, name: "waiting" });
    } catch {
      touch.wrong();
      setError("Couldn't reach the network. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  /** From the code back to the form. The request stays good: its link may be with somebody already. */
  function back() {
    setError(null);
    setStep({ name: "form" });
  }

  /** Start over: after a payment, or to cancel the request on the screen. */
  function again() {
    // Nobody is going to pay it now: take it off the list of orders waiting for this amount.
    if (waiting?.orderId) void orderAction(waiting.orderId, "cancel").catch(() => undefined);
    last.current = null;
    setAmount("");
    setNote("");
    back();
  }

  return {
    coins,
    coin,
    pick: (s: string) => {
      setSymbol(s);
      setError(null);
    },
    amount,
    type: (v: string) => {
      setAmount(v);
      setError(null);
    },
    note,
    setNote,
    busy,
    error,
    asking,
    problem,
    create,
    back,
    again,
    waiting,
    checking,
    paid,
    found,
    today: today && today.count > 0 ? { ...today, partly } : null,
  };
}
