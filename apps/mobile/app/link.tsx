import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FlatList, View, type NativeScrollEvent, type NativeSyntheticEvent, type TextInput } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { claimLink, fetchWithin, wallet } from "@umbra/core";
import { ClaimCard, MovingCard, TypedCard } from "@/components/claim-card";
import { ShareButtons } from "@/components/share-buttons";
import { Bone, Choice, CoinIcon, EVEN, Fact, Field, Glyph, Job, JobSkeleton, JobStuck, Main, Name, Notice, OnTone, Pad, Pill, Quiet, SIDE, Sentence, Sheet, StepIn, Switch, T, Tap, ToneChip, Wrong, paintOf, useHome, useRoom, useTiny } from "@/components/kit";
import { ToWelcome } from "@/components/to-welcome";
import { useAuth } from "@/lib/auth";
import { UnsureError, shorten, useMakeLink, useOwnLinks, useTakeBack, type OwnLink, type PreparedLink, type ReadyToTakeBack } from "@/lib/claim-link";
import { WALLET_API_URL, walletConfig } from "@/lib/config";
import { keepMyName, readMyName } from "@/lib/kept-links";
import { touch } from "@/lib/touch";
import { claimProblem } from "@/lib/use-claim";
import { problemText } from "@/lib/wallet-actions";
import { useBalances } from "@/lib/wallet-data";
import { ago } from "@/lib/when";

const TITLE = "Money links";
const problemOf = (e: unknown) => (e instanceof claimLink.ClaimLinkError ? e.message : problemText(e, "link"));

/** Send money with a link, and the links sent before (`?yours=1` opens those). */
export default function MoneyLinks() {
  const { address } = useAuth();
  const { yours } = useLocalSearchParams<{ yours?: string }>();
  const balances = useBalances(address);
  if (!address || !walletConfig) return <ToWelcome />;
  if (balances.isLoading) return <JobSkeleton tone="link" title={TITLE} />;
  if (!balances.data) {
    return (
      <JobStuck tone="link" title={TITLE} onRetry={() => void balances.refetch()} body="Your money isn't affected.">
        Couldn&apos;t load your wallet
      </JobStuck>
    );
  }
  return <Maker address={address} balances={balances.data} first={yours ? "yours" : "amount"} />;
}

type Step = { name: "amount" } | { name: "words" } | { name: "check"; prepared: PreparedLink } | { name: "ready"; prepared: PreparedLink } | { name: "yours" };

function Maker({ address, balances, first }: { address: string; balances: wallet.WalletBalance[]; first: "amount" | "yours" }) {
  const router = useRouter();
  const tiny = useTiny();
  const { prepare, make, canSign } = useMakeLink();
  const own = useOwnLinks(address);
  const [step, setStep] = useState<Step>(first === "yours" ? { name: "yours" } : { name: "amount" });
  // Start on the first coin the wallet holds; dollars come first in the wallet's own order.
  const [coins, setCoins] = useState<string[]>(() => [(balances.find((b) => b.total > 0n) ?? balances[0])!.coin.symbol]);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  /** which of the coins the pad is typing */
  const [on, setOn] = useState(0);
  const [look, setLook] = useState<claimLink.LinkLook>(claimLink.PLAIN_LOOK);
  const [from, setFrom] = useState("");
  const [note, setNote] = useState("");
  const noteField = useRef<TextInput>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** the last link's answer got lost: said above the list that will settle it */
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void readMyName().then((name) => setFrom((was) => was || name));
  }, []);

  const symbol = coins[on] ?? coins[0]!;
  const held = balances.find((b) => b.coin.symbol === symbol)!;
  const typed = useMemo(
    () =>
      // In the wallet's own order, so the picture reads "$10.00 + 2 SUI" however it was typed.
      balances.flatMap((b): claimLink.LinkPart[] => {
        if (!coins.includes(b.coin.symbol)) return [];
        try {
          const amount = wallet.toBaseUnits(amounts[b.coin.symbol] || "0", b.coin.decimals);
          return amount > 0n ? [{ coin: b.coin, amount }] : [];
        } catch {
          return [];
        }
      }),
    [amounts, balances, coins],
  );
  const money = claimLink.moneyText(typed);
  /** What the card says while it is being typed: the figures as they are, not tidied. */
  const saying = balances
    .filter((b) => coins.includes(b.coin.symbol))
    .map((b) => (b.coin.stable ? `$${amounts[b.coin.symbol] || "0"}` : `${amounts[b.coin.symbol] || "0"} ${b.coin.symbol}`))
    .join(" + ");
  const problem = useMemo(() => {
    if (typed.length === 0) return null;
    try {
      claimLink.checkParts(typed, balances);
      return null;
    } catch (e) {
      return problemOf(e);
    }
  }, [typed, balances]);
  const wordsProblem = useMemo(() => {
    try {
      claimLink.checkWords({ from, note });
      return null;
    } catch (e) {
      return problemOf(e);
    }
  }, [from, note]);

  const set = (v: string) => {
    setAmounts((all) => ({ ...all, [symbol]: v }));
    setError(null);
  };
  const go = (to: Step) => {
    setError(null);
    setStep(to);
  };
  const reset = () => {
    setAmounts({});
    setCoins((all) => all.slice(0, 1));
    setOn(0);
    setNote("");
  };

  async function next() {
    setError(null);
    setBusy(true);
    try {
      const prepared = await prepare(typed, look, { from, note });
      void keepMyName(prepared.words.from);
      setStep({ name: "check", prepared });
    } catch (e) {
      touch.wrong();
      setError(problemOf(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(prepared: PreparedLink) {
    setError(null);
    setBusy(true);
    try {
      await make(prepared);
      touch.done();
      setStep({ name: "ready", prepared });
    } catch (e) {
      touch.wrong();
      if (e instanceof UnsureError) {
        // Not a failure and not a success: go where it will show which.
        reset();
        setNotice(e.message);
        setStep({ name: "yours" });
      } else setError(problemOf(e));
    } finally {
      setBusy(false);
    }
  }

  if (step.name === "yours") {
    return (
      <YourLinks
        address={address}
        own={own}
        notice={notice}
        onMake={() => {
          setNotice(null);
          go({ name: "amount" });
        }}
        onBack={first === "yours" ? undefined : () => go({ name: "amount" })}
      />
    );
  }

  if (step.name === "ready") {
    return (
      <Ready
        prepared={step.prepared}
        onAgain={() => {
          reset();
          go({ name: "amount" });
        }}
      />
    );
  }

  if (step.name === "check") {
    const p = step.prepared;
    const inside = claimLink.moneyText(p.parts);
    return (
      <Job
        tone="link"
        title="Check it"
        step="check"
        onBack={() => go({ name: "words" })}
        held={busy}
        top={
          <>
            <MovingCard look={{ card: p.look.card, surprise: false }} amount={inside} to="open" />
            <Sentence size={42} style={{ marginTop: 16 }}>{`Put ${inside} in this link?`}</Sentence>
          </>
        }
        foot={
          <>
            {canSign ? null : (
              <T w="bold" size={15}>
                Preview only: open your wallet with its passkey to make a link.
              </T>
            )}
            {error ? <Wrong>{error}</Wrong> : null}
            <Main label={busy ? "Making it…" : `Put ${inside} in`} busy={busy} disabled={!canSign} onPress={() => void confirm(p)} />
          </>
        }
      >
        <Say title="The first person to take it gets it">Send it to one person, privately. Not in a group or a status.</Say>
        <Say title="Take it back any time before that">Nobody opened it? It&apos;s still yours. You&apos;ll find it in Your links, on any of your devices.</Say>
        <Say title={p.fee === 0n ? "No fee" : `Network fee ${wallet.formatAmount(p.fee, 9, 6)} SUI`} last>
          {p.gasless ? "Nothing to make it, nothing to open it." : p.parts.some((x) => x.coin.symbol === "SUI") ? "Opening it costs a tiny bit of the SUI inside." : p.fee === 0n ? "Making it costs nothing this time." : "Paid from your SUI."}
        </Say>
      </Job>
    );
  }

  if (step.name === "words") {
    return (
      <Job
        tone="link"
        title="Who is it from?"
        step="words"
        onBack={() => go({ name: "amount" })}
        held={busy}
        top={<ClaimCard look={look} amount={money} />}
        foot={
          <>
            {error ? <Wrong>{error}</Wrong> : null}
            <Main label={busy ? "One moment…" : `Make a link with ${money}`} busy={busy} disabled={Boolean(wordsProblem) || typed.length < coins.length} onPress={() => void next()} />
          </>
        }
      >
        <Name>Your name</Name>
        <Field next={noteField} accessibilityLabel="Your name" value={from} maxLength={claimLink.FROM_MAX} autoComplete="given-name" textContentType="givenName" placeholder="So they know it's you" onChangeText={setFrom} />
        <Name style={{ marginTop: 18 }} aside={note.length > 60 ? `${note.length} of ${claimLink.NOTE_MAX}` : "Optional"}>
          A note
        </Name>
        <Field ref={noteField} accessibilityLabel="A note" value={note} maxLength={claimLink.NOTE_MAX} placeholder="Enjoy it" onChangeText={setNote} />
        <View style={{ marginTop: 10 }}>
          {wordsProblem ? (
            <Wrong>{wordsProblem}</Wrong>
          ) : (
            <T size={15} color="soft">
              Only the person who opens the link sees these. They aren&apos;t in the picture, and ReeF can&apos;t read them.
            </T>
          )}
        </View>
        <View style={{ marginTop: 18 }}>
          <Switch on={look.surprise} onChange={(surprise) => setLook({ ...look, surprise })} title="Keep the amount a surprise">
            The picture won&apos;t show it.
          </Switch>
        </View>
      </Job>
    );
  }

  // ---- how much, on the card itself ----
  const { coin, total } = held;
  const max = coin.symbol === "SUI" ? (total > claimLink.LINK_FEE_RESERVE ? total - claimLink.LINK_FEE_RESERVE : 0n) : total;
  const unit = 10n ** BigInt(coin.decimals);
  const quick: [string, bigint][] = (coin.stable ? [5n, 10n, 20n, 50n] : [1n, 5n, 10n]).filter((n) => n * unit <= max).slice(0, 3).map((n) => [coin.stable ? `$${n}` : `${n}`, n * unit]);
  if (max > 0n) quick.push(["Max", max]);
  const now = typed.find((p) => p.coin.symbol === symbol)?.amount ?? null;
  const others = balances.filter((b) => !coins.includes(b.coin.symbol) && b.total > 0n);
  const waiting = own.links.filter((l) => l.state === "waiting").length;
  const icon = (s: string) => <CoinIcon symbol={s} size={26} />;
  return (
    <Job
      tone="link"
      title={TITLE}
      step="amount"
      right={
        own.links.length > 0 ? (
          <Pill label="Your links" onPress={() => go({ name: "yours" })}>
            {waiting ? (
              <View style={{ minWidth: 26, height: 26, borderRadius: 13, paddingHorizontal: 7, alignItems: "center", justifyContent: "center", backgroundColor: "#15151a", marginRight: -6 }}>
                <T w="bold" size={13.5} color="onInk" accessibilityLabel={`${waiting} waiting`}>
                  {waiting}
                </T>
              </View>
            ) : null}
          </Pill>
        ) : null
      }
      top={
        <>
          <CardPicker card={look.card} onCard={(card) => setLook((l) => ({ ...l, card }))} amount={saying} />
          <T w="bold" size={15} color={problem ? "danger" : "ink"} center accessibilityLiveRegion="polite" style={{ marginTop: 12 }}>
            {problem ?? (max > 0n ? `You have ${coin.stable ? "$" : ""}${wallet.formatAmount(total, coin.decimals, coin.stable ? 2 : 4)}${coin.stable ? "" : ` ${coin.symbol}`}. Swipe to change the card.` : `This wallet has no ${coin.symbol} yet.`)}
          </T>
          {quick.length > 0 && !tiny ? (
            <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
              {quick.map(([name, v]) => (
                <Pill key={name} label={name} on={now === v} onPress={() => set(wallet.formatUnits(v, coin.decimals))} style={EVEN} />
              ))}
            </View>
          ) : null}
          {coins.length > 1 ? (
            // Both go in the same link: the pad types the one that is on.
            <Choice label="Which amount" even style={{ marginTop: 8 }} value={symbol} options={coins.map((s) => ({ value: s, show: amounts[s] ? `${amounts[s]} ${s}` : s, icon: icon(s) }))} onChange={(s) => setOn(coins.indexOf(s))} />
          ) : (
            <Choice
              label="Coin"
              style={{ marginTop: 8 }}
              value={symbol}
              options={balances.map((b) => ({ value: b.coin.symbol, show: b.coin.symbol, icon: icon(b.coin.symbol) }))}
              onChange={(s) => {
                setCoins([s]);
                setError(null);
              }}
            />
          )}
        </>
      }
      foot={
        <>
          {error ? <Wrong>{error}</Wrong> : null}
          <Pad value={amounts[symbol] ?? ""} onValue={set} decimals={coin.decimals > 6 ? 9 : coin.decimals} />
          <Main label={money && !problem ? `Next, with ${money}` : "Next"} disabled={typed.length < coins.length || Boolean(problem)} onPress={() => go({ name: "words" })} />
        </>
      }
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <T size={15} color="soft" style={{ flex: 1 }}>
          {coins.length > 1 ? "Both go in the same link." : "Send it in any chat. They don't need a wallet to open it."}
        </T>
        {coins.length > 1 ? (
          <Pill
            label={`Take ${coins[1]} out`}
            onPress={() => {
              setAmounts((all) => ({ ...all, [coins[1]!]: "" }));
              setCoins(coins.slice(0, 1));
              setOn(0);
            }}
          />
        ) : others.length > 0 && typed.length > 0 ? (
          <StepIn id="second">
            <ToneChip
              tone="link"
              icon="plus"
              label={`Add ${others[0]!.coin.symbol} too`}
              onPress={() => {
                setCoins([symbol, others[0]!.coin.symbol]);
                setOn(1);
              }}
            />
          </StepIn>
        ) : null}
      </View>
    </Job>
  );
}

/** Something true about the link, said before it is made. */
const Say = ({ title, children, last = false }: { title: string; children: ReactNode; last?: boolean }) => (
  <View style={{ flexDirection: "row", gap: 13, paddingVertical: 12, borderBottomWidth: last ? 0 : 1, borderBottomColor: "rgba(127,127,127,0.25)" }}>
    <OnTone tone="link">
      <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: paintOf("link") }}>
        <Glyph name="check" size={18} width={3} />
      </View>
    </OnTone>
    <View style={{ flex: 1 }}>
      <T w="black" size={18} track={-0.02} lh={1.2}>
        {title}
      </T>
      <T size={15} color="soft" style={{ marginTop: 3 }}>
        {children}
      </T>
    </View>
  </View>
);

/** The cards, one a swipe apart, each showing the amount as it is typed. The one in the middle is the one that is sent. */
function CardPicker({ card, onCard, amount }: { card: claimLink.CardSlug; onCard: (card: claimLink.CardSlug) => void; amount: string }) {
  const room = useRoom();
  const later = useDeferredValue(amount);
  const [start] = useState(() => Math.max(0, claimLink.CARDS.findIndex((c) => c.slug === card)));
  const width = Math.round(room * (useTiny() ? 0.72 : 0.9));
  const step = width + 12;
  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const at = claimLink.CARDS[Math.min(claimLink.CARDS.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / step)))]!;
    if (at.slug === card) return;
    touch.key();
    onCard(at.slug);
  };
  return (
    <FlatList
      horizontal
      data={claimLink.CARDS}
      keyExtractor={(c) => c.slug}
      extraData={amount + later + card}
      showsHorizontalScrollIndicator={false}
      snapToInterval={step}
      decelerationRate="fast"
      disableIntervalMomentum
      initialScrollIndex={start}
      getItemLayout={(_, index) => ({ length: step, offset: step * index, index })}
      initialNumToRender={2}
      windowSize={3}
      onMomentumScrollEnd={settle}
      accessibilityLabel="What they'll see. Swipe to change the card"
      style={{ marginHorizontal: -SIDE, flexGrow: 0 }}
      contentContainerStyle={{ paddingHorizontal: (room + SIDE * 2 - width) / 2, gap: 12 }}
      renderItem={({ item }) => <TypedCard card={item.slug} amount={item.slug === card ? amount : later} style={{ width }} />}
    />
  );
}

/** The link is made: the card, and the ways to hand it over. */
function Ready({ prepared, onAgain }: { prepared: PreparedLink; onAgain: () => void }) {
  const home = useHome();
  const money = claimLink.moneyText(prepared.parts);
  // Chat apps fetch the picture once and give it a few seconds. So wait until our server sees
  // the money and has that very picture drawn, but never for long: the link works either way.
  const [drawn, setDrawn] = useState(false);
  // Shorter to look at, when ReeF could keep a code for it; the long one opens just the same.
  const [url, setUrl] = useState(prepared.url);
  useEffect(() => {
    let gone = false;
    const until = Date.now() + 9_000;
    void (async () => {
      while (!gone && Date.now() < until) {
        const seen = await fetchWithin(5_000, `${WALLET_API_URL}/api/claim/${prepared.id}`)
          .then(async (r) => (r.ok ? ((await r.json()) as { state: string }) : null))
          .catch(() => null);
        if (seen?.state === "waiting") {
          const short = await shorten(prepared.sender, prepared);
          if (gone) return;
          setUrl(short);
          // Opening its page once, as a chat app would, has the picture drawn and kept.
          await fetchWithin(4_000, short.split("#")[0]!)
            .then((r) => r.text())
            .then((page) => /property="og:image" content="([^"]+)"/.exec(page)?.[1]?.replace(/&amp;/g, "&"))
            .then((picture) => (picture ? fetchWithin(4_000, picture) : null))
            .catch(() => null);
          return;
        }
        await new Promise((r) => setTimeout(r, 900));
      }
    })()
      // The money is in the link by now. Whatever goes wrong with its picture or its short address, it has to be able to leave.
      .catch(() => undefined)
      .then(() => {
        if (!gone) setDrawn(true);
      });
    return () => {
      gone = true;
    };
  }, [prepared]);
  return (
    <Job
      tone="link"
      title=""
      step="ready"
      onBack={home}
      right={<Pill label="Make another" onPress={onAgain} />}
      top={
        <View accessibilityRole="alert" style={{ flexGrow: 1, justifyContent: "center", paddingBottom: 10 }}>
          <MovingCard look={prepared.look} amount={money} to="closed" />
          <Sentence size={58} style={{ marginTop: 22 }}>
            Your link is ready
          </Sentence>
          <T size={17} lh={1.35} style={{ marginTop: 12 }}>{`${money} is inside. The first person to take it gets it, so send it to one person.`}</T>
        </View>
      }
      foot={<ShareButtons url={url} tone="link" wait={!drawn} />}
    />
  );
}

const STATE: Record<claimLink.LinkState, { text: string; dot: string }> = {
  waiting: { text: "Waiting", dot: "#ff9d1c" },
  claimed: { text: "Collected", dot: "#16c784" },
  returned: { text: "Taken back", dot: "#8b8b97" },
  unknown: { text: "Checking", dot: "#8b8b97" },
};
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const WEEK = 7 * 24 * 60 * 60_000;
const AT_FIRST = 8;

/** The links this wallet made, as the cards they are, and where each stands. */
function YourLinks({ address, own, notice, onMake, onBack }: { address: string; own: ReturnType<typeof useOwnLinks>; notice: string | null; onMake: () => void; onBack?: () => void }) {
  const { links, loading, error, refetch, lookFurther, looking } = own;
  const room = useRoom();
  const [open, setOpen] = useState<string | null>(null);
  const [many, setMany] = useState(AT_FIRST);
  const chosen = links.find((l) => l.address === open) ?? null;
  // What the sheet shows while it goes down: the link it was opened on.
  const last = useRef<OwnLink | null>(null);
  if (chosen) last.current = chosen;
  const width = (room - 12) / 2;
  const waiting = links.filter((l) => l.state === "waiting");
  const [pulled, setPulled] = useState(false);
  return (
    <>
      <Job
        tone="link"
        title="Your links"
        step="yours"
        onBack={onBack}
        refreshing={pulled}
        onRefresh={() => {
          setPulled(true);
          void refetch().finally(() => setPulled(false));
        }}
        top={<Sentence size={50}>{links.length === 0 ? "Money in a chat" : waiting.length === 0 ? "None waiting" : waiting.length === 1 ? "One is waiting" : `${waiting.length} are waiting`}</Sentence>}
        foot={<Main icon="plus" label="Make a link" onPress={onMake} />}
      >
        {notice ? (
          <View style={{ marginBottom: 20 }}>
            <Notice tone="link">{notice}</Notice>
          </View>
        ) : null}
        {links.length === 0 ? (
          loading ? (
            <View accessibilityLabel="Loading" style={{ flexDirection: "row", gap: 12 }}>
              {[0, 1].map((i) => (
                <View key={i} style={{ width, gap: 10 }}>
                  <Bone width="100%" height={Math.round(width * 0.525)} radius={18} />
                  <Bone width="60%" height={16} />
                </View>
              ))}
            </View>
          ) : (
            <>
              <T size={17} color="soft">
                {error ? "They can't be read right now." : "Links you make show up here, with who has opened theirs."}
              </T>
              {error ? <Quiet label="Try again" onPress={() => void refetch()} style={{ marginTop: 16 }} /> : null}
            </>
          )
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 22 }}>
            {links.slice(0, many).map((l) => (
              <Tap key={l.address} scale={0.97} accessibilityLabel={`${l.amount || "Money"}. ${STATE[l.state].text}`} onPress={() => setOpen(l.address)} style={{ width }}>
                <ClaimCard look={{ card: l.kept?.card ?? "cash", surprise: false }} amount={l.amount} radius={18} used={l.state === "claimed" ? "collected" : l.state === "returned" ? "back" : false} />
                <T w="black" size={18} track={-0.025} lh={1.2} numberOfLines={1} style={{ marginTop: 9 }}>
                  {l.amount || "Money"}
                </T>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 1 }}>
                  <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: STATE[l.state].dot }} />
                  <T size={14} color="soft" style={{ flex: 1 }}>
                    {`${STATE[l.state].text}${l.state === "waiting" && l.at ? `, made ${ago(l.at)}` : l.taken?.at ? ` ${ago(l.taken.at)}` : ""}`}
                  </T>
                </View>
                {l.state === "waiting" && l.at && Date.now() - l.at > WEEK ? (
                  <T size={14} style={{ marginTop: 3 }}>
                    Nobody opened it in a week. Remind them, or take it back.
                  </T>
                ) : null}
              </Tap>
            ))}
          </View>
        )}
        {links.length > many ? (
          <Pill label="Show more" onPress={() => setMany((n) => n + AT_FIRST * 2)} style={{ alignSelf: "flex-start", marginTop: 24 }} />
        ) : lookFurther ? (
          <Pill label={looking ? "Looking…" : "Look further back"} disabled={looking} onPress={lookFurther} style={{ alignSelf: "flex-start", marginTop: 24 }} />
        ) : null}
      </Job>
      {last.current ? <OneLink key={last.current.address} address={address} link={last.current} open={chosen !== null} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

/** One of your links: hand it over again, or take the money back. */
function OneLink({ address, link, open, onClose }: { address: string; link: OwnLink; open: boolean; onClose: () => void }) {
  const { prepare, take: takeNow } = useTakeBack();
  const [asking, setAsking] = useState(false);
  const [ready, setReady] = useState<ReadyToTakeBack | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [back, setBack] = useState<string | null>(null);
  const url = link.kept?.url ?? null;
  // Its short address may have been out of reach when it was made: try again now, quietly.
  useEffect(() => {
    if (open && url && link.state === "waiting") void shorten(address, { id: link.id, address: link.address, url });
  }, [address, open, url, link.id, link.address, link.state]);
  /** Get everything ready while the question is on the screen, so the prompt can follow the tap at once. */
  async function ask() {
    setError(null);
    setReady(null);
    setAsking(true);
    try {
      setReady(await prepare(address, { id: link.id, address: link.address, url }));
    } catch (e) {
      setAsking(false);
      setError(claimProblem(e));
    }
  }
  async function take() {
    if (!ready) return;
    setError(null);
    setBusy(true);
    try {
      const got = await takeNow(ready);
      touch.done();
      setBack(claimLink.moneyText(got.parts) || link.amount);
    } catch (e) {
      touch.wrong();
      setError(claimProblem(e));
      // What was ready is for a balance that may have changed: get it ready again on the next tap.
      setAsking(false);
      setReady(null);
    } finally {
      setBusy(false);
    }
  }
  const used = back || link.state === "returned" ? "back" : link.state === "claimed" ? "collected" : false;
  const alive = !back && (link.state === "waiting" || link.state === "unknown");
  // The answer to its transaction got lost: nobody can say yet that there is money in it.
  const unsure = link.state === "unknown";
  const card = <ClaimCard look={{ card: link.kept?.card ?? "cash", surprise: false }} amount={link.amount} used={used} />;

  if (!alive) {
    return (
      <Sheet
        open={open}
        onClose={onClose}
        tone="link"
        title="Your link"
        top={
          <View accessibilityLiveRegion="polite">
            {card}
            <Sentence size={40} style={{ marginTop: 16 }}>
              {back ? `${back} is back in your wallet` : `${link.amount || "The money"} ${link.state === "claimed" ? "was collected" : "came back to you"}`}
            </Sentence>
            {back ? (
              <T size={17} style={{ marginTop: 10 }}>
                The link doesn&apos;t open anything any more.
              </T>
            ) : null}
          </View>
        }
        foot={<Main label="Done" onPress={onClose} />}
      >
        {back ? undefined : (
          <>
            <Fact label={link.state === "claimed" ? "Collected by" : "Went to"} last={!link.taken?.at}>
              {link.state === "claimed" ? (link.taken?.who ? <T w="mono" size={15}>{short(link.taken.who)}</T> : "Whoever you sent it to") : "This wallet"}
            </Fact>
            {link.taken?.at ? (
              <Fact label="When" last>
                {ago(link.taken.at)}
              </Fact>
            ) : null}
          </>
        )}
      </Sheet>
    );
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      tone="link"
      title="Your link"
      held={busy}
      top={
        <>
          {card}
          <Sentence size={40} style={{ marginTop: 16 }}>{unsure ? `Checking if ${link.amount || "the money"} went in` : `${link.amount || "Money"}, waiting`}</Sentence>
          {link.kept?.note ? <T size={17} style={{ marginTop: 6 }}>{`“${link.kept.note}”`}</T> : null}
        </>
      }
      foot={
        unsure ? (
          <Main label="Done" onPress={onClose} />
        ) : asking ? (
          <StepIn id="take">
            <T w="black" size={24} track={-0.03}>{`Take ${link.amount || "it"} back?`}</T>
            <T size={15.5} color="soft" style={{ marginTop: 2, marginBottom: 14 }}>
              The link stops working for whoever you sent it to.
            </T>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Quiet label="Leave it" disabled={busy} onPress={() => setAsking(false)} style={{ flex: 1 }} />
              <Main label={busy ? "Taking it…" : "Take it back"} busy={busy || !ready} onPress={() => void take()} style={{ flex: 1.3 }} />
            </View>
          </StepIn>
        ) : (
          <>
            {error ? <Wrong>{error}</Wrong> : null}
            {url ? <ShareButtons url={url} tone="link" send="Send it again" /> : null}
            <Quiet label="Take the money back" onPress={() => void ask()} />
          </>
        )
      }
    >
      {unsure ? (
        <T size={16} color="soft">
          The connection dropped while the money was going in, so don&apos;t send this link yet. In a few minutes it is ready to send, or it is gone from your list because the money never left your wallet.
        </T>
      ) : url ? undefined : (
        <T size={16} color="soft">
          This link was made on another device, or before you last signed out, so it can&apos;t be sent again from here. You can still take the money back.
        </T>
      )}
    </Sheet>
  );
}
