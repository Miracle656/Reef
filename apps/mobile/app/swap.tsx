import { useEffect, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { swap, wallet } from "@umbra/core";
import { ems } from "@umbra/ui/big-type";
import { useFigures } from "@/components/figures";
import { Amount, Big, Bone, CoinIcon, Fact, Facts, Finished, Glyph, Job, JobStuck, Main, Pad, Pill, Small, StepIn, T, Tap, Wrong, bigCoin, useGround, useLeave, useRoom, useShort, useTiny } from "@/components/kit";
import { Flip, Passing } from "@/components/seam";
import { SignedOut } from "@/components/signed-out";
import { useAuth } from "@/lib/auth";
import { walletConfig } from "@/lib/config";
import { touch } from "@/lib/touch";
import { NotSignedError } from "@/lib/wallet-actions";
import { walletClient } from "@/lib/wallet-client";
import { useBalances, usePrices } from "@/lib/wallet-data";
import { estimateSwap, prepareSwap, runSwap, swapMarket, swapProblem, useSwapRules } from "@/lib/wallet-swap";

type Step =
  | { name: "form" }
  /** quoted, built and tried out on the network; nothing has been signed */
  | { name: "review"; prepared: swap.PreparedSwap }
  | { name: "done"; received: bigint; exact: boolean; digest: string };

const amountText = (coin: wallet.WalletCoin, value: bigint, digits = 4) => `${wallet.formatAmount(value, coin.decimals, digits)} ${coin.symbol}`;
/** The same where the coin is named beside it already. */
const plainText = (coin: wallet.WalletCoin, value: bigint, digits = 4) => (coin.stable ? `$${wallet.formatAmount(value, coin.decimals, digits)}` : amountText(coin, value, digits));
const bigOf = (coin: wallet.WalletCoin, value: bigint, digits: number) => bigCoin(coin.stable, coin.symbol, wallet.formatAmount(value, coin.decimals, digits));

/** How wide the coin beside a figure is, so that the figure can have the rest of the line. */
const chipWidth = (symbol: string, picks: boolean) => Math.ceil(5 + 34 + 8 + ems(symbol) * 17 + (picks ? 6 + 16 + 11 : 15));

/** The coin a side of the swap is in. SUI trades with two dollars, and a tap on one goes to the other (`next`). */
function Chip({ symbol, next, onNext, disabled }: { symbol: string; next?: string; onNext?: () => void; disabled?: boolean }) {
  const g = useGround();
  const look = { width: chipWidth(symbol, Boolean(next)), height: 44, borderRadius: 22, paddingLeft: 5, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: g.muted } as const;
  const inside = (
    <>
      <CoinIcon symbol={symbol} size={34} ring={g.tint ? undefined : g.muted} />
      <T w="black" size={17} track={-0.018} maxFontSizeMultiplier={1}>
        {symbol}
      </T>
      {next ? <Glyph name="either" size={16} width={2.6} /> : null}
    </>
  );
  // A coin that takes another's place comes in.
  return (
    <StepIn id={symbol}>
      {next ? (
        <Tap feel="choose" scale={0.93} hitSlop={6} disabled={disabled} accessibilityLabel={`${symbol}. Change to ${next}`} onPress={onNext} style={look}>
          {inside}
        </Tap>
      ) : (
        <View accessible accessibilityLabel={symbol} style={look}>
          {inside}
        </View>
      )}
    </StepIn>
  );
}

/** One side: how much, as large as its share of the screen, and in which coin. (Not a fixed height: Android would cut the tail of a comma off.) */
const Side = ({ size, chip, children }: { size: number; chip: ReactNode; children: ReactNode }) => (
  <View style={{ minHeight: size, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
    <View style={{ flexShrink: 1 }}>{children}</View>
    <View style={{ marginBottom: Math.round(size * 0.1) }}>{chip}</View>
  </View>
);

/**
 * The two figures of the form. Everything else on it takes 142; then, under them,
 * the facts of the swap with a line about it, or the facts alone. On a very short
 * phone what you have stands in the title's line, and leaves its own to them.
 */
const useSides = () => useFigures(useTiny() ? 121 : 142, [100, 58]);

/** The form on its way: two sides, and the pad. */
function Loading() {
  const [typedSize, comesSize] = useSides();
  return (
    <Job
      tone="swap"
      title="Swap"
      step="loading"
      top={
        <View accessibilityLabel="Loading">
          <View style={{ height: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Bone width={70} height={18} radius={9} />
            <Bone width={186} height={44} radius={22} />
          </View>
          <Bone width="54%" height={Math.round(typedSize * 0.8)} radius={26} style={{ marginTop: Math.round(typedSize * 0.2) + 2 }} />
          <Rule />
          <Bone width={120} height={15} style={{ marginTop: 13, marginBottom: 6 }} />
        </View>
      }
    >
      <Bone width={70} height={18} radius={9} />
      <Bone width="46%" height={Math.round(comesSize * 0.8)} radius={22} style={{ marginTop: 14 }} />
      <Bone width="82%" style={{ marginTop: 22 }} />
      <Bone width="54%" style={{ marginTop: 9 }} />
    </Job>
  );
}

/**
 * "Swap", on the phone: SUI in this wallet for dollars in this wallet, on
 * DeepBook, or the other way round (the arrows between the two coins turn it
 * round). What you give on top, what you get for it underneath, from the market
 * as it is typed. The review then tries the exact swap out on the network, and
 * the passkey signs exactly that: the least it may pay out is inside, so a
 * price that moves too far cancels it.
 */
export default function Swap() {
  const leave = useLeave();
  const { address } = useAuth();
  const balances = useBalances(address);

  if (!walletConfig || !walletClient || !swapMarket) {
    return (
      <JobStuck tone="swap" title="Swap" body="Swaps trade on DeepBook, Sui's own exchange, with real coins. What this wallet holds is test money, and nothing there takes it." action={<Main label="Back to your wallet" onPress={leave} />}>
        Swap isn&apos;t available on the test network
      </JobStuck>
    );
  }
  if (!address) {
    return (
      <SignedOut tone="swap" title="Swap" words="SUI to dollars and back" note="The least you can get is written into what you sign.">
        On DeepBook, Sui&apos;s public order book. ReeF adds no fee.
      </SignedOut>
    );
  }
  if (balances.isLoading) return <Loading />;
  if (!balances.data) {
    return (
      <JobStuck tone="swap" title="Swap" onRetry={() => void balances.refetch()} body="Your money isn't affected.">
        Couldn&apos;t load your wallet
      </JobStuck>
    );
  }
  return <SwapForm key={address} address={address} first={swapMarket} config={walletConfig} balances={balances.data} />;
}

function SwapForm({ address, first, config, balances }: { address: string; first: swap.SwapMarket; config: wallet.WalletConfig; balances: wallet.WalletBalance[] }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { faint } = useGround();
  const page = useRoom();
  const { passkeyWallet } = useAuth();
  const price = usePrices().data?.SUI;

  /** which way the swap goes, and with which dollar */
  const [market, setMarket] = useState(first);
  const rules = useSwapRules(address, market);
  const [amount, setAmount] = useState("");
  const [step, setStep] = useState<Step>({ name: "form" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** what the market says the typed amount would fetch */
  const [quote, setQuote] = useState<swap.SwapEstimate | null>(null);
  const [quoting, setQuoting] = useState(false);
  /** why there is no swap to review; `blocks` when the amount itself is the reason, so trying again can't help */
  const [problem, setProblem] = useState<{ text: string; blocks: boolean } | null>(null);
  const seq = useRef(0);

  const { from, to } = market;
  const buying = market.side === "buy";
  const sui = swap.stepCoin(market);
  const holds = (coin: wallet.WalletCoin) => balances.find((b) => b.coin.symbol === coin.symbol)?.total ?? 0n;
  const held = holds(from);
  /** the network fee is paid in SUI whichever way the swap goes */
  const heldSui = holds(sui);

  let typed: bigint | null = null;
  let unreadable: string | null = null;
  if (amount.trim()) {
    try {
      typed = wallet.toBaseUnits(amount, from.decimals);
    } catch (e) {
      unreadable = swapProblem(e);
    }
  }

  // Fill in the other side from the market, a moment after the typing stops.
  useEffect(() => {
    const mine = ++seq.current;
    setQuote(null);
    setProblem(null);
    if (step.name !== "form" || !rules.data || typed === null || typed <= 0n) {
      setQuoting(false);
      return;
    }
    setQuoting(true);
    const wait = setTimeout(async () => {
      try {
        const q = await estimateSwap(market, address, typed!, held, heldSui, rules.data!);
        if (seq.current === mine) {
          setQuote(q);
          // The price is shown either way; what the wallet is missing only holds the button back.
          if (q.blocked) setProblem({ text: q.blocked, blocks: true });
        }
      } catch (e) {
        if (seq.current === mine) setProblem({ text: swapProblem(e), blocks: e instanceof wallet.WalletInputError });
      } finally {
        if (seq.current === mine) setQuoting(false);
      }
    }, 450);
    return () => {
      clearTimeout(wait);
      seq.current++; // an answer still on its way is for an amount that is no longer on the screen
    };
    // `typed` comes from `amount`; listing the string keeps this from running again on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amount, held, heldSui, market, rules.data, address, step.name]);

  /** what a quick amount fills in; 0 switches it off (that share is under the market's minimum) */
  const share = (percent: bigint) => (rules.data ? swap.quickAmount(market, rules.data, held, percent) : 0n);
  /** SUI in dollars at today's price; dollars say it themselves */
  const inDollars = (coin: wallet.WalletCoin, v: bigint) => (coin.stable || !price || v <= 0n ? "" : ` $${wallet.formatAmount((v * price) / 10n ** BigInt(coin.decimals), 6)}`);
  const dollar = swap.marketDollar(market);
  /** always what one SUI comes to, whichever way the swap goes: the market's own price, before the inviter's part */
  const rateOf = (paid: bigint, got: bigint, forInviter: bigint, show: typeof amountText) => `1 ${sui.symbol} = ${show(dollar, swap.marketRate(market, paid, got, forInviter))}`;

  const set = (v: string) => {
    setAmount(v);
    setError(null);
  };
  const go = (next: swap.SwapMarket) => {
    setMarket(next);
    set("");
  };
  // The other dollar SUI can be swapped with (USDC or Sui Dollar), if there is one.
  const other = swap.swapDollars(config).find((d) => d.symbol !== dollar.symbol);
  const chip = (coin: wallet.WalletCoin) =>
    other && coin.symbol === dollar.symbol ? (
      <Chip
        symbol={coin.symbol}
        next={other.symbol}
        disabled={busy}
        onNext={() => {
          const next = swap.swapMarket(config, market.side, other.symbol as swap.SwapDollar);
          if (next) go(next);
        }}
      />
    ) : (
      <Chip symbol={coin.symbol} />
    );
  const roomFor = (coin: wallet.WalletCoin) => page - chipWidth(coin.symbol, coin.symbol === dollar.symbol && Boolean(other)) - 12;

  const [typedSize, comesSize] = useSides();
  const short = useShort();
  const tiny = useTiny();

  const back = () => {
    setError(null);
    setStep({ name: "form" });
  };

  async function review() {
    if (!rules.data || typed === null) return;
    setError(null);
    setBusy(true);
    try {
      setStep({ name: "review", prepared: await prepareSwap(market, address, typed, held, heldSui, rules.data) });
    } catch (e) {
      touch.wrong();
      setError(swapProblem(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(prepared: swap.PreparedSwap) {
    if (!passkeyWallet) return;
    const look = () => Promise.all([qc.invalidateQueries({ queryKey: ["wallet-balances"] }), qc.invalidateQueries({ queryKey: ["wallet-activity"] })]);
    setError(null);
    setBusy(true);
    try {
      const { digest, outcome } = await runSwap(passkeyWallet, market, address, prepared);
      await look();
      // What really happened if the network told us; otherwise what was reviewed.
      const exact = Boolean(outcome && outcome.received > 0n);
      setStep({ name: "done", received: exact ? outcome!.received : prepared.received, exact, digest });
    } catch (e) {
      touch.wrong();
      setError(swapProblem(e));
      if (e instanceof NotSignedError) return;
      void look();
      // It ran and failed, or was turned down: what was built is spent. The form asks the market again.
      if (!wallet.mayArrive(prepared.bytes)) setStep({ name: "form" });
    } finally {
      setBusy(false);
    }
  }

  if (step.name === "done") {
    const got = `${step.exact ? "" : "about "}${amountText(to, step.received)}`;
    return (
      <Finished
        tone="swap"
        word={step.exact ? "You got" : "You got about"}
        amount={bigOf(to, step.received, 4)}
        title={`You got ${got}`}
        detail="It is in this wallet now."
        justNow={`Swapped for ${got} just now`}
        receiptUrl={wallet.explorerTxUrl(config.network, step.digest)}
        again="Swap again"
        onAgain={() => {
          set("");
          back();
        }}
      />
    );
  }

  if (step.name === "review") {
    const p = step.prepared;
    // The market trades whole steps of SUI; the rest of what was typed stays in the wallet.
    const kept = buying ? (p.amount > p.paid ? p.amount - p.paid : 0n) : p.amount > p.quantity ? p.amount - p.quantity : 0n;
    return (
      <Job
        tone="swap"
        title="Check and swap"
        step="review"
        onBack={back}
        held={busy}
        seam={<Passing tone="swap" going={busy} />}
        top={
          <View style={{ paddingBottom: 14 }}>
            <T w="bold" size={17}>
              You pay
            </T>
            <Big {...bigOf(from, p.paid, 6)} max={short ? 84 : 126} style={{ marginTop: 2 }} />
            <Exact coin={from} amount={p.paid} digits={6} worth={inDollars(from, p.paid)} />
          </View>
        }
        foot={
          <>
            {passkeyWallet ? null : (
              <T w="bold" size={15}>
                Preview only: open your wallet with its passkey to swap.
              </T>
            )}
            {error ? <Wrong>{error}</Wrong> : null}
            <Main label={busy ? "Swapping…" : "Confirm swap"} busy={busy} disabled={!passkeyWallet} onPress={() => void confirm(p)} />
          </>
        }
      >
        <T w="bold" size={17}>
          You get
        </T>
        <Big {...bigOf(to, p.received, 4)} max={short ? 72 : 108} style={{ marginTop: 2 }} />
        <Exact coin={to} amount={p.received} digits={4} worth={inDollars(to, p.received)} />
        <View style={{ marginTop: 12 }}>
          <Fact label="At least" note="or the swap cancels itself">
            {amountText(to, p.minReceived)}
          </Fact>
          <Fact label="Rate">{rateOf(p.paid, p.received, p.forInviter, amountText)}</Fact>
          {p.forInviter > 0n ? (
            <Fact label="To your inviter" note={`${wallet.INVITER_SAID}, for your first six months`}>
              {amountText(dollar, p.forInviter)}
            </Fact>
          ) : null}
          <Fact label="Network fee" last>
            {p.fee === 0n ? "None" : `${wallet.formatAmount(p.fee, 9, 6)} SUI`}
          </Fact>
        </View>
        <T size={15} color="soft" lh={1.35}>
          {rules.data && kept > 0n ? `This market trades ${sui.symbol} in steps of ${amountText(sui, rules.data.step, 2)}, so ${amountText(from, kept)} of what you entered stays in your wallet. ` : ""}
          Trades on DeepBook, Sui&apos;s own exchange, at the price you see. ReeF takes no fee. A swap can&apos;t be undone.
        </T>
      </Job>
    );
  }

  const quick: [string, bigint][] = [
    ["25%", share(25n)],
    ["50%", share(50n)],
    ["Max", share(100n)],
  ];
  const most = quick[2]![1];
  const down = rules.isError && !rules.data;
  /** buying SUI with too little SUI for the network fee: nothing typed can work, so say it before anything is typed */
  const needsSui = buying && heldSui < swap.SWAP_FEE_RESERVE;
  const reserve = amountText(sui, swap.SWAP_FEE_RESERVE, 2);
  const over = typed !== null && typed > held;
  // That there isn't that much is said where what you have stands.
  const wrong = error ?? unreadable ?? (needsSui || (over && problem?.text.startsWith("You only have")) ? null : problem?.text) ?? (down ? "The market isn't answering right now. Your money isn't affected." : null);
  const hint = needsSui
    ? `This wallet has ${amountText(sui, heldSui)}. A swap's network fee is paid in ${sui.symbol}, so it needs ${reserve} before it can swap.`
    : rules.data && most <= 0n
      ? buying
        ? `This wallet has no ${from.symbol} yet. Tap the arrows to swap ${to.symbol} for ${from.symbol} instead.`
        : `${held === 0n ? `This wallet has no ${from.symbol} yet. ` : ""}You need a little over ${amountText(from, rules.data.smallest + swap.SWAP_FEE_RESERVE, 2)} here to make a swap.`
      : null;
  /**
   * Why the swap can't go ahead, said over the pad where it can't be missed: a typed
   * amount that only gets a grey button back looks like a screen that is stuck. On a
   * very short phone it stands where what you get would, which it would cover otherwise.
   */
  const says = wrong ? (
    <Wrong>{wrong}</Wrong>
  ) : hint ? (
    <T w="bold" size={15} lh={1.35} accessibilityLiveRegion="polite">
      {hint}
    </T>
  ) : null;
  /** the market trades whole steps, so it takes a little less than was typed */
  const less = quote && typed !== null && quote.spend !== typed;
  const have = (
    <T w="bold" size={15} color={over ? "danger" : "ink"} numberOfLines={1} accessibilityLiveRegion="polite">
      {over ? "You only have" : "You have"} {wallet.formatAmount(held, from.decimals, 4)}
    </T>
  );
  const takes =
    less && !over ? (
      <T w="bold" size={15} numberOfLines={1}>
        Swaps {plainText(from, quote.spend, buying ? 4 : 2)}
      </T>
    ) : null;

  return (
    <Job
      tone="swap"
      title="Swap"
      step="form"
      right={tiny ? (takes ?? have) : undefined}
      seam={<Flip tone="swap" label={`Swap ${to.symbol} for ${from.symbol} instead`} disabled={busy} onFlip={() => go(swap.flipMarket(market))} />}
      top={
        <View style={{ paddingBottom: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <T w="bold" size={17} numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ flexShrink: 1 }}>
              You pay
            </T>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {quick.map(([label, value]) => (
                <Pill key={label} label={label} on={value > 0n && typed === value} disabled={value <= 0n || busy} onPress={() => set(wallet.formatUnits(value, from.decimals))} style={{ paddingLeft: 14, paddingRight: 14 }} />
              ))}
            </View>
          </View>
          <View style={{ marginTop: 2 }}>
            <Side size={typedSize} chip={chip(from)}>
              <Amount label={`${from.symbol} to swap`} value={amount} prefix={from.stable ? "$" : ""} max={typedSize} room={roomFor(from)} line={false} />
            </Side>
          </View>
          <Rule />
          {tiny ? (
            <View style={{ height: 8 }} />
          ) : (
            <View style={{ marginTop: 9, flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
              {have}
              {takes}
            </View>
          )}
        </View>
      }
      foot={
        <>
          {tiny ? null : says}
          {tiny && needsSui ? null : <Pad value={amount} onValue={set} decimals={from.decimals} disabled={busy} />}
          {needsSui ? (
            <Main label={`Receive ${sui.symbol}`} icon="down" onPress={() => router.push("/receive" as never)} />
          ) : down ? (
            <Main label={rules.isFetching ? "Asking the market…" : "Try again"} busy={rules.isFetching} onPress={() => void rules.refetch()} />
          ) : (
            <Main label={busy ? "Checking the market…" : "Review swap"} busy={busy} disabled={quoting || typed === null || typed <= 0n || Boolean(problem?.blocks)} onPress={() => void review()} />
          )}
        </>
      }
    >
      {/* Level with the lower half of the arrows between the two sides. */}
      <View style={{ marginTop: -23, flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
        <T w="bold" size={17} lh={1.2} maxFontSizeMultiplier={1.1}>
          You get
        </T>
        <T w="bold" size={15} lh={1.35} color="soft">
          You have {wallet.formatAmount(holds(to), to.decimals, 4)}
        </T>
      </View>
      {tiny && says ? (
        <View style={{ marginTop: 8 }}>{says}</View>
      ) : (
        <View accessibilityLiveRegion="polite" style={{ marginTop: 2 }}>
          <Side size={comesSize} chip={chip(to)}>
            {quote ? (
              <StepIn id={String(quote.receive)} always>
                <Big {...(to.stable ? bigOf(to, quote.receive, 4) : { text: wallet.formatAmount(quote.receive, to.decimals, 4) })} max={comesSize} room={roomFor(to)} />
              </StepIn>
            ) : quoting ? (
              <Bone width={Math.round(roomFor(to) * 0.72)} height={Math.round(comesSize * 0.66)} radius={Math.round(comesSize * 0.2)} style={{ marginBottom: Math.round(comesSize * 0.16) }} />
            ) : (
              <Big text={to.stable ? "$0" : "0"} color={faint} max={comesSize} />
            )}
          </Side>
        </View>
      )}
      <View style={{ marginTop: 10 }}>
        {quote && quote.spend > 0n ? (
          <>
            <Facts>
              <Small label="Rate">{rateOf(quote.spend, quote.receive, quote.forInviter, plainText)}</Small>
              {quote.forInviter > 0n ? <Small label={`To your inviter, ${wallet.INVITER_SAID}`}>{plainText(dollar, quote.forInviter)}</Small> : null}
              <Small label="At least">{plainText(to, quote.least)}</Small>
            </Facts>
            {rules.data && (less || (!buying && typed === most)) ? (
              <T size={14.5} color="soft" lh={1.3} style={{ marginTop: 8 }}>
                {less ? `It goes in steps of ${amountText(sui, rules.data.step, 2)}. The rest stays with you.` : `${reserve} stays behind for the network fee.`}
              </T>
            ) : null}
          </>
        ) : says ? null : rules.data && !quoting ? (
          <T size={15} color="soft" lh={1.35}>
            {buying
              ? `Swaps buy at least ${amountText(sui, rules.data.smallest, 2)}, in steps of ${amountText(sui, rules.data.step, 2)}. The network fee is paid in ${sui.symbol}, so the wallet needs ${reserve} already.`
              : `Swaps start at ${amountText(from, rules.data.smallest, 2)} and go in steps of ${amountText(from, rules.data.step, 2)}. ${reserve} stays behind for the network fee.`}
          </T>
        ) : (
          <View accessibilityLabel="Asking the market" style={{ gap: 9, paddingVertical: 4 }}>
            <Bone width="82%" />
            <Bone width="54%" />
          </View>
        )}
      </View>
    </Job>
  );
}

/** The line a figure is typed on, right across. */
const Rule = () => <View style={{ height: 3, backgroundColor: useGround().ink }} />;

/** A side of the review in full: the coin, and all of its amount. */
const Exact = ({ coin, amount, digits, worth }: { coin: wallet.WalletCoin; amount: bigint; digits: number; worth: string }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 9, marginTop: 6 }}>
    <CoinIcon symbol={coin.symbol} size={26} />
    <T w="bold" size={17}>
      {worth ? `About${worth}` : amountText(coin, amount, digits)}
    </T>
  </View>
);
