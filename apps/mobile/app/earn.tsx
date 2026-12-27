import { useEffect, useRef, useState, type RefObject } from "react";
import { Animated, Easing, View } from "react-native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { earn, wallet } from "@umbra/core";
import { useFigures } from "@/components/figures";
import { Amount, Big, BigBalance, Bone, CoinIcon, Fact, Finished, Glyph, Job, JobStuck, Main, Numbered, OnTone, Pad, Pill, Quiet, StepIn, T, Tap, Words, Wrong, bigCoin, paintOf, useGround, useLeave, useRoom, useShort, useTiny } from "@/components/kit";
import { Passing } from "@/components/seam";
import { SignedOut } from "@/components/signed-out";
import { useAuth } from "@/lib/auth";
import { walletConfig } from "@/lib/config";
import { earnProblem, prepareEarn, runEarn, useEarn, yearly, type EarnInfo, type PreparedEarn } from "@/lib/earn";
import { useHidden } from "@/lib/hidden";
import { touch } from "@/lib/touch";
import { NotSignedError } from "@/lib/wallet-actions";
import { walletClient } from "@/lib/wallet-client";
import { useBalances } from "@/lib/wallet-data";

type Step =
  | { name: "list" }
  | { name: "form"; action: earn.EarnAction; coin: wallet.WalletCoin }
  /** built by the server, run and checked here; nothing has been signed */
  | { name: "review"; prepared: PreparedEarn }
  | { name: "done"; prepared: PreparedEarn; digest: string };

const text = (c: wallet.WalletCoin, v: bigint, digits = 2) => `${wallet.formatAmount(v, c.decimals, digits)} ${c.symbol}`;
const bigOf = (c: wallet.WalletCoin, v: bigint) => bigCoin(c.stable, c.symbol, wallet.formatAmount(v, c.decimals, 2));
/** "$8.48" as `Big` takes it: the cents small. */
const split = (dollars: string) => {
  const [whole = "", cents] = dollars.split(".");
  return { text: whole, small: cents ? `.${cents}` : "" };
};

const RISKS: readonly (readonly [string, string])[] = [
  ["The rate moves.", "It is what borrowers are paying today, not a promise. Part of it may be paid in a reward token."],
  ["Withdrawals can wait.", "Your dollars are lent out. If most of the pool is on loan, you may have to try again later."],
  ["It isn't a bank.", "Your dollars go to NAVI, a lending protocol on Sui, not to ReeF. NAVI can pause, and lending protocols have lost money before. Nothing here is insured."],
  ["Each step needs a little SUI", "for the network fee, unlike sending dollars."],
];

/** What anyone putting money here should know: one line always in view, the rest a tap away. */
function Risks() {
  const { muted } = useGround();
  const [open, setOpen] = useState(false);
  const turn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(turn, { toValue: open ? 1 : 0, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [open, turn]);
  return (
    <View style={{ borderRadius: 28, backgroundColor: paintOf("plain") }}>
      <Tap scale={0.98} accessibilityLabel="This isn't a bank account. The rate moves, withdrawals can wait, and nothing is insured." accessibilityState={{ expanded: open }} onPress={() => setOpen((o) => !o)} style={{ padding: 18, flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T w="black" size={24} lh={1.08} track={-0.035}>
            This isn&apos;t a bank account.
          </T>
          <T size={16} lh={1.35} style={{ marginTop: 6 }}>
            The rate moves, withdrawals can wait, and nothing is insured.
          </T>
        </View>
        <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: muted }}>
          <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }] }}>
            <Glyph name="unfold" size={20} width={2.6} />
          </Animated.View>
        </View>
      </Tap>
      {open ? (
        <StepIn id="risks" always style={{ paddingHorizontal: 18, paddingBottom: 20, gap: 12 }}>
          {RISKS.map(([title, body]) => (
            <T key={title} size={16} lh={1.4}>
              <T w="black" size={16}>
                {title}
              </T>
              {` ${body}`}
            </T>
          ))}
        </StepIn>
      ) : null}
    </View>
  );
}

/** The three things that happen, in order. */
const HowItWorks = () => (
  <View style={{ gap: 18, paddingHorizontal: 2 }}>
    <T w="black" size={28} track={-0.03} accessibilityRole="header">
      How it works
    </T>
    <Numbered
      tone="earn"
      items={[
        ["You deposit dollars", "They leave your wallet and are lent out on NAVI."],
        ["Borrowers pay you", "What they pay is the rate. It is added to your deposit as it goes."],
        ["Take it back when you like", "Your deposit and what it earned return to this wallet."],
      ]}
    />
  </View>
);

/** The page on its way: a few words, and a place for each coin. */
const Loading = () => (
  <Job
    tone="earn"
    title="Earn"
    step="loading"
    top={
      <View accessibilityLabel="Loading" style={{ gap: 9 }}>
        <Bone width="84%" height={52} radius={18} />
        <Bone width="92%" height={52} radius={18} />
        <Bone width="48%" height={52} radius={18} />
        <Bone width="78%" height={16} radius={8} style={{ marginTop: 12 }} />
      </View>
    }
  >
    <View style={{ gap: 12 }}>
      <Bone width="100%" height={262} radius={28} />
      <Bone width="100%" height={220} radius={28} />
    </View>
  </Job>
);

/**
 * "Earn", on the phone: lend the wallet's dollars on NAVI and take them back.
 * The same shape as sending: say how much, see what the network says would
 * happen, then the passkey signs exactly that (lib/earn.ts has the checks).
 */
export default function Earn() {
  const leave = useLeave();
  const { address } = useAuth();
  const balances = useBalances(address);
  const info = useEarn(address);

  const coins = walletConfig ? earn.earnCoins(walletConfig) : [];
  if (!walletClient || coins.length === 0) {
    return (
      <JobStuck tone="earn" title="Earn" body="Earn lends real dollars on NAVI. What this wallet holds is test money, and nobody borrows that." action={<Main label="Back to your wallet" onPress={leave} />}>
        Earn isn&apos;t available on the test network
      </JobStuck>
    );
  }
  if (!address) {
    return (
      <SignedOut tone="earn" title="Earn" words="Let your dollars earn" note="It isn't a bank account: the rate moves, withdrawals can wait, and nothing is insured.">
        Lend them out on NAVI for a rate that moves, and take them back when you like.
      </SignedOut>
    );
  }
  if (balances.isLoading || info.isLoading) return <Loading />;
  // Without either there is no honest page: "you have none" would only mean that nobody could look.
  if (!balances.data || !info.data) {
    return (
      <JobStuck tone="earn" title="Earn" body="Your money isn't affected." onRetry={() => void (balances.data ? info : balances).refetch()}>
        {balances.data ? "Earn can't be read right now" : "Couldn't load your wallet"}
      </JobStuck>
    );
  }
  if (!info.data.available) {
    return (
      <JobStuck tone="earn" title="Earn" body="NAVI isn't giving its rates. Your money isn't affected." onRetry={() => void info.refetch()}>
        Earn isn&apos;t available right now
      </JobStuck>
    );
  }
  return <Mine key={address} address={address} coins={coins} balances={balances.data} info={info.data} failed={info.isError} refresh={() => Promise.all([info.refetch(), balances.refetch()])} />;
}

function Mine({ address, coins, balances, info, failed, refresh }: { address: string; coins: wallet.WalletCoin[]; balances: wallet.WalletBalance[]; info: EarnInfo; failed: boolean; refresh: () => Promise<unknown> }) {
  const qc = useQueryClient();
  const { passkeyWallet } = useAuth();
  const short = useShort();
  const [step, setStep] = useState<Step>({ name: "list" });
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** the total as it was last seen, for the next one to roll from */
  const seen = useRef<string | undefined>(undefined);
  /** counts what was asked for, so that an answer to a form somebody has left goes nowhere */
  const asked = useRef(0);

  const held = (c: wallet.WalletCoin) => balances.find((b) => b.coin.symbol === c.symbol)?.total ?? 0n;
  const supplied = (c: wallet.WalletCoin) => info.positions.find((p) => p.symbol === c.symbol)?.supplied ?? 0n;
  const rate = (c: wallet.WalletCoin) => info.rates.find((r) => r.symbol === c.symbol);

  const open = (action: earn.EarnAction, coin: wallet.WalletCoin) => {
    setAmount("");
    setError(null);
    setStep({ name: "form", action, coin });
  };

  async function review(action: earn.EarnAction, coin: wallet.WalletCoin, available: bigint) {
    const mine = ++asked.current;
    setError(null);
    setBusy(true);
    try {
      const value = wallet.toBaseUnits(amount, coin.decimals);
      earn.checkEarnAmount(action, coin, value, available);
      const prepared = await prepareEarn(address, action, coin, value);
      if (asked.current === mine) setStep({ name: "review", prepared });
    } catch (e) {
      if (asked.current !== mine) return;
      touch.wrong();
      setError(earnProblem(e, action));
    } finally {
      if (asked.current === mine) setBusy(false);
    }
  }

  async function confirm(p: PreparedEarn) {
    if (!passkeyWallet) return;
    const look = () => Promise.all(["earn", "wallet-balances", "wallet-activity"].map((key) => qc.invalidateQueries({ queryKey: [key] })));
    setError(null);
    setBusy(true);
    try {
      const { digest } = await runEarn(passkeyWallet, p);
      await look();
      setStep({ name: "done", prepared: p, digest });
    } catch (e) {
      touch.wrong();
      setError(earnProblem(e, p.action));
      if (e instanceof NotSignedError) return;
      void look();
      // It ran and failed, or was turned down: what was built is spent, so it is prepared again from the form.
      if (!wallet.mayArrive(p.bytes)) setStep({ name: "form", action: p.action, coin: p.coin });
    } finally {
      setBusy(false);
    }
  }

  if (step.name === "done") {
    const p = step.prepared;
    const deposit = p.action === "deposit";
    const what = `${deposit ? "Deposited" : "Withdrew"} ${text(p.coin, p.moved)}`;
    return (
      <Finished
        tone="earn"
        word={deposit ? "Deposited" : "Withdrew"}
        amount={bigOf(p.coin, p.moved)}
        title={what}
        detail={deposit ? "It is earning on NAVI now." : "It is back in this wallet."}
        justNow={`${what} just now`}
        receiptUrl={wallet.explorerTxUrl(walletConfig!.network, step.digest)}
        again="Back to Earn"
        onAgain={() => {
          setAmount("");
          setStep({ name: "list" });
        }}
      />
    );
  }

  if (step.name === "review") {
    const p = step.prepared;
    const deposit = p.action === "deposit";
    const r = rate(p.coin);
    const year = yearly(p.moved, r?.apy);
    return (
      <Job
        tone="earn"
        title={deposit ? "Check and deposit" : "Check and withdraw"}
        step="review"
        onBack={() => {
          setError(null);
          setStep({ name: "form", action: p.action, coin: p.coin });
        }}
        held={busy}
        seam={<Passing tone="earn" going={busy} up={!deposit} />}
        top={
          <View style={{ paddingBottom: 14 }}>
            <T w="bold" size={17}>
              {deposit ? "You deposit" : "You get back"}
            </T>
            <Big {...bigOf(p.coin, p.moved)} max={short ? 104 : 170} style={{ marginTop: 2 }} />
            <View style={{ flexDirection: "row", alignItems: "center", gap: 9, marginTop: 8 }}>
              <CoinIcon symbol={p.coin.symbol} size={26} />
              <T w="bold" size={17}>
                {text(p.coin, p.moved, p.coin.decimals)}
              </T>
            </View>
          </View>
        }
        foot={
          <>
            {passkeyWallet ? null : (
              <T w="bold" size={15}>
                Preview only: open your wallet with its passkey to do this.
              </T>
            )}
            {error ? <Wrong>{error}</Wrong> : null}
            <Main label={busy ? "Working…" : deposit ? "Confirm deposit" : "Confirm withdrawal"} busy={busy} disabled={!passkeyWallet} onPress={() => void confirm(p)} />
          </>
        }
      >
        {deposit && r ? (
          <>
            <T w="bold" size={17}>
              It goes into NAVI, on Sui, to earn
            </T>
            <Big text={`${r.apy.toFixed(2)}%`} small=" a year" max={short ? 76 : 112} style={{ marginTop: 2 }} />
            <T size={16} color="soft" lh={1.35} style={{ marginTop: 4 }}>
              {`That is today's rate, and it changes.${r.rewardApy > 0 ? ` ${r.rewardApy.toFixed(2)}% of it is a reward token.` : ""}`}
            </T>
          </>
        ) : null}
        <View style={{ marginVertical: 8 }}>
          {deposit ? null : <Fact label="From">NAVI, on Sui</Fact>}
          {deposit && year ? <Fact label="In a year at that rate">{year.startsWith("$") ? `About ${year}` : year}</Fact> : null}
          <Fact label="Network fee" last>
            {p.fee === 0n ? "None" : `${wallet.formatAmount(p.fee, 9, 6)} SUI`}
          </Fact>
        </View>
        <T size={15} color="soft" lh={1.4}>
          {deposit ? "Your dollars leave this wallet and are lent out. You can ask for them back at any time, and they come when the pool has them free." : "This was run on the network just now and it would go through."}
        </T>
      </Job>
    );
  }

  if (step.name === "form") {
    const { action, coin } = step;
    return (
      <Form
        action={action}
        coin={coin}
        available={action === "deposit" ? held(coin) : supplied(coin)}
        rate={rate(coin)}
        amount={amount}
        onAmount={(v) => {
          setAmount(v);
          setError(null);
        }}
        error={error}
        busy={busy}
        onBack={() => {
          asked.current++;
          setBusy(false);
          setError(null);
          setStep({ name: "list" });
        }}
        onReview={(available) => void review(action, coin, available)}
      />
    );
  }

  return <List coins={coins} held={held} supplied={supplied} rate={rate} seen={seen} failed={failed} refresh={refresh} onOpen={open} />;
}

/** How much, and what comes of it. */
function Form({ action, coin, available, rate, amount, onAmount, error, busy, onBack, onReview }: { action: earn.EarnAction; coin: wallet.WalletCoin; available: bigint; rate: earn.EarnRate | undefined; amount: string; onAmount: (v: string) => void; error: string | null; busy: boolean; onBack: () => void; onReview: (available: bigint) => void }) {
  const { faint } = useGround();
  const deposit = action === "deposit";
  const tiny = useTiny();
  // Everything here but the two figures; under them, two lines of words. A very short phone has the rate under the title instead.
  const [typedSize, comesSize] = useFigures(tiny ? 131 : 178, [50]);
  const what = deposit ? (rate ? `Earning ${rate.apy.toFixed(2)}% a year today` : "Lent out on NAVI") : "Back to this wallet";

  let typed: bigint | null = null;
  try {
    typed = amount.trim() ? wallet.toBaseUnits(amount, coin.decimals) : null;
  } catch {
    typed = null;
  }
  /** the same rule that is asked before anything is built: too little, or more than there is */
  let refused: string | null = null;
  if (typed) {
    try {
      earn.checkEarnAmount(action, coin, typed, available);
    } catch (e) {
      refused = earnProblem(e, action);
    }
  }
  const ready = Boolean(typed) && !refused;
  // Putting in: what that would earn. Taking out: what stays there.
  const year = deposit && typed ? yearly(typed, rate?.apy) : null;
  const crumbs = Boolean(year && !year.startsWith("$"));
  const comes = deposit ? split(crumbs ? "$0.01" : (year ?? "$0")) : bigOf(coin, ready ? available - typed! : available);

  return (
    <Job
      tone="earn"
      title={`${deposit ? "Deposit" : "Withdraw"} ${coin.name}`}
      note={tiny ? what : undefined}
      step={`form-${action}-${coin.symbol}`}
      onBack={onBack}
      top={
        <>
          {tiny ? null : (
            <View style={{ height: 26, marginBottom: 4, flexDirection: "row", alignItems: "center", gap: 9 }}>
              <CoinIcon symbol={coin.symbol} size={26} />
              <T w="bold" size={17} numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ flexShrink: 1 }}>
                {what}
              </T>
            </View>
          )}
          <View style={{ height: typedSize + 9, justifyContent: "flex-end" }}>
            <Amount label={`${coin.symbol} amount`} value={amount} prefix="$" max={typedSize} />
          </View>
          <View style={{ minHeight: 44, marginTop: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <T w="bold" size={15} color={refused ? "danger" : "ink"} accessibilityLiveRegion="polite" style={{ flexShrink: 1 }}>
              {refused ?? `${deposit ? "In your wallet" : "Deposited"}: ${text(coin, available)}`}
            </T>
            <Pill label="Use all" on={available > 0n && typed === available} disabled={available <= 0n || busy} onPress={() => onAmount(wallet.formatUnits(available, coin.decimals))} />
          </View>
        </>
      }
      foot={
        <>
          {error && !tiny ? <Wrong>{error}</Wrong> : null}
          <Pad value={amount} onValue={onAmount} decimals={coin.decimals} disabled={busy} />
          <Main label={busy ? "Checking…" : ready ? `Review ${text(coin, typed!)}` : "Review"} busy={busy} disabled={!ready} onPress={() => onReview(available)} />
        </>
      }
    >
      {error && tiny ? (
        // On a very short phone it would cover this figure over the pad, so it stands here instead.
        <Wrong>{error}</Wrong>
      ) : (
        <>
          <T w="bold" size={17} lh={1.3}>
            {deposit ? (crumbs ? "In a year that would earn less than" : "In a year that would earn about") : "Stays on NAVI, earning"}
          </T>
          <View style={{ minHeight: comesSize, justifyContent: "flex-end", marginTop: 2 }}>
            <Big {...comes} color={(deposit ? year : ready) ? undefined : faint} max={comesSize} />
          </View>
        </>
      )}
      <T size={15} color="soft" lh={1.35} style={{ marginTop: 8 }}>
        {deposit ? "At today's rate, and the rate moves." : "It comes back when the pool has it free."} The network fee is paid in SUI, so the wallet needs a little.
      </T>
    </Job>
  );
}

/** What is earning now, or what could be, and each dollar that can. */
function List({ coins, held, supplied, rate, seen, failed, refresh, onOpen }: { coins: wallet.WalletCoin[]; held: (c: wallet.WalletCoin) => bigint; supplied: (c: wallet.WalletCoin) => bigint; rate: (c: wallet.WalletCoin) => earn.EarnRate | undefined; seen: RefObject<string | undefined>; failed: boolean; refresh: () => Promise<unknown>; onOpen: (action: earn.EarnAction, coin: wallet.WalletCoin) => void }) {
  const router = useRouter();
  const g = useGround();
  const hidden = useHidden();
  const inside = useRoom(36);
  const [pulled, setPulled] = useState(false);

  const show = (c: wallet.WalletCoin, v: bigint) => (hidden ? `•••• ${c.symbol}` : text(c, v));
  const total = coins.reduce((sum, c) => sum + supplied(c), 0n);
  const totalText = wallet.formatAmount(total, 6);
  const lent = coins.filter((c) => supplied(c) > 0n).length;
  // What the page is for, in dollars: what is earning now, and what the wallet's idle dollars could earn.
  const best = coins.reduce<{ coin: wallet.WalletCoin; apy: number } | null>((top, c) => {
    const apy = rate(c)?.apy ?? 0;
    return held(c) > 0n && apy > (top?.apy ?? 0) ? { coin: c, apy } : top;
  }, null);
  const could = best && !hidden ? yearly(held(best.coin), best.apy) : null;
  const earningYear = coins.reduce((sum, c) => sum + (Number(supplied(c)) / 1e6) * ((rate(c)?.apy ?? 0) / 100), 0);
  const earning = earningYear < 0.01 ? "less than $0.01" : `$${earningYear.toFixed(2)}`;

  useEffect(() => {
    seen.current = totalText;
  }, [seen, totalText]);

  return (
    <Job
      tone="earn"
      title="Earn"
      step="list"
      refreshing={pulled}
      onRefresh={() => {
        setPulled(true);
        void refresh().finally(() => setPulled(false));
      }}
      top={
        total > 0n ? (
          <>
            <T w="bold" size={17}>
              Earning right now
            </T>
            <BigBalance text={totalText} from={seen.current ?? totalText} hidden={hidden} max={210} />
            <T w="bold" size={18} lh={1.35} style={{ marginTop: 8 }}>
              {hidden ? "is lent out on NAVI, at a rate that moves." : `is lent out on NAVI, earning about ${earning} a year at today's rate.`}
            </T>
          </>
        ) : (
          <>
            <Words tall={62}>Let your dollars earn while they sit.</Words>
            <T w="bold" size={18} lh={1.35} style={{ marginTop: 10 }}>
              {best && could ? `Your ${text(best.coin, held(best.coin))} would earn about ${could} a year at today's rate.` : "Lend them out on NAVI for a rate that moves, and take them back when you like."}
            </T>
          </>
        )
      }
    >
      <View style={{ gap: 12 }}>
        {failed ? (
          <View style={{ alignItems: "flex-start", gap: 12, marginBottom: 8 }}>
            <Wrong>Earn can&apos;t be read right now. Your money isn&apos;t affected.</Wrong>
            <Pill label="Try again" on onPress={() => void refresh()} />
          </View>
        ) : null}
        {coins.map((coin) => {
          const r = rate(coin);
          const mine = held(coin);
          const dep = supplied(coin);
          // Each of these is said once: the top has it already when it is about one coin.
          const does = lent > 1 && !hidden ? yearly(dep, r?.apy) : null;
          const would = hidden || (total === 0n && best?.coin.symbol === coin.symbol) ? null : yearly(mine, r?.apy);
          return (
            <View key={coin.symbol} style={{ borderRadius: 28, backgroundColor: g.field, padding: 18 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 11 }}>
                <CoinIcon symbol={coin.symbol} size={36} ring={g.field} />
                <T w="black" size={20} track={-0.025} accessibilityRole="header" style={{ flex: 1 }}>
                  {coin.name}
                </T>
              </View>
              {r ? <Big text={`${r.apy.toFixed(2)}%`} small=" a year" max={92} room={inside} style={{ marginTop: 6 }} /> : null}
              <T size={15.5} color="soft" lh={1.35} style={{ marginTop: 4 }}>
                {!r ? "NAVI isn't giving its rate right now." : r.rewardApy > 0 ? `${r.baseApy.toFixed(2)}% in dollars + ${r.rewardApy.toFixed(2)}% in a reward token` : "Paid in dollars"}
              </T>
              {dep > 0n || mine > 0n ? (
                <View style={{ marginTop: 6 }}>
                  {dep > 0n ? (
                    <Fact label="Deposited" note={does ? `earning about ${does} a year` : undefined}>
                      {show(coin, dep)}
                    </Fact>
                  ) : null}
                  <Fact label="In your wallet" note={would ? `would earn about ${would} a year` : undefined} last>
                    {mine > 0n ? show(coin, mine) : `No more ${coin.symbol}`}
                  </Fact>
                </View>
              ) : (
                <T size={15.5} lh={1.35} style={{ marginTop: 12 }}>
                  You have no {coin.symbol} in your wallet yet.
                </T>
              )}
              <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
                {mine > 0n ? <Main label={dep > 0n ? "Add more" : `Deposit ${coin.symbol}`} onPress={() => onOpen("deposit", coin)} style={{ flex: 1 }} /> : null}
                {dep > 0n ? <Quiet label="Withdraw" onPress={() => onOpen("withdraw", coin)} style={{ flex: 1 }} /> : null}
                {mine <= 0n && dep <= 0n ? <Quiet label={`Receive ${coin.symbol}`} icon="down" onPress={() => router.push("/receive" as never)} style={{ flex: 1 }} /> : null}
              </View>
            </View>
          );
        })}
      </View>
      <View style={{ marginTop: 28, gap: 30 }}>
        {total > 0n ? null : <HowItWorks />}
        <OnTone tone="plain">
          <Risks />
        </OnTone>
        {total > 0n ? <HowItWorks /> : null}
      </View>
    </Job>
  );
}
