import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, Platform, Share, View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import { payRequest, shop, wallet } from "@umbra/core";
import { Code } from "@/components/code";
import { CopyRound, CopyWide } from "@/components/copy-wide";
import { RequestPicture, sharePicture } from "@/components/request-picture";
import { Amount, Big, Choice, CoinIcon, Field, Finished, Job, Main, Name, Pad, Pill, Quiet, Round, StepIn, T, Tabs, Tap, ToneLink, Wrong, bigCoin, useGround, useKeyboard, useRoom, useTiny } from "@/components/kit";
import { ToWelcome } from "@/components/to-welcome";
import { askedText, useAsking } from "@/lib/asking";
import { useAuth } from "@/lib/auth";
import { WALLET_API_URL, walletConfig } from "@/lib/config";
import { useMyShop } from "@/lib/shop";
import { touch } from "@/lib/touch";

type Mode = "address" | "request";
const MODES = [
  { value: "address", show: "My address" },
  { value: "request", show: "Request an amount" },
] as const;

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const big = ({ coin, amount }: payRequest.PayRequest) => bigCoin(coin.stable, coin.symbol, wallet.formatAmount(amount, coin.decimals, coin.decimals));

/**
 * "Receive": the wallet's address as a code to be scanned and as text to copy
 * or share, or a request for an exact amount, which is what a shop shows a
 * customer. The same two sides as on the web (apps/web/components/wallet-receive.tsx).
 */
export default function Receive() {
  const { address } = useAuth();
  if (!address || !walletConfig) return <ToWelcome />;
  return <GetPaid key={address} address={address} />;
}

function GetPaid({ address }: { address: string }) {
  const router = useRouter();
  const room = useRoom();
  const tiny = useTiny();
  const typing = useKeyboard();
  const { height } = useWindowDimensions();
  /** on a shorter phone the code takes the place of the words under it */
  const roomy = height >= 860;
  const [mode, setMode] = useState<Mode>("address");
  const requesting = mode === "request";
  const ask = useAsking(address, requesting);
  const myShop = useMyShop(requesting ? address : null);
  const picture = useRef<View>(null);
  const [drawing, setDrawing] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);

  const { coin, today, waiting, paid, found } = ask;
  const takings = today ? (
    <ToneLink tone="activity" icon="down" onPress={() => router.push("/activity" as never)} line={`${today.count}${today.partly ? "+" : ""} ${today.count === 1 ? "payment" : "payments"}`}>
      {`Received today: $${wallet.formatAmount(today.total, 6)}${today.partly ? "+" : ""}`}
    </ToneLink>
  ) : null;

  if (paid) {
    const got = askedText(paid.req.coin, paid.req.amount);
    return (
      <Finished
        tone="receive"
        word="Paid"
        amount={big(paid.req)}
        title={`Paid ${got}`}
        detail={
          <View accessibilityLiveRegion="polite" style={{ gap: 3 }}>
            <T size={17}>{`${paid.req.note ? `${paid.req.note} · ` : ""}${paid.req.coin.stable ? `${paid.req.coin.symbol} is in your wallet.` : "It is in your wallet."}`}</T>
            {found ? (
              found.from ? (
                <T size={17}>
                  From <T w="mono" size={14.5}>{short(found.from)}</T>
                </T>
              ) : null
            ) : (
              <Looking since={paid.at} />
            )}
          </View>
        }
        justNow={`Got ${got} just now`}
        receiptUrl={found ? wallet.explorerTxUrl(walletConfig!.network, found.digest) : undefined}
        again="New request"
        onAgain={ask.again}
        extra={takings}
      />
    );
  }

  const url = !waiting ? "" : waiting.orderId ? `${WALLET_API_URL}${shop.orderPayPath(waiting.orderId)}` : payRequest.payRequestUrl(WALLET_API_URL, waiting.req);

  async function handOver() {
    setTrouble(null);
    setDrawing(true);
    const wrong = await sharePicture(picture.current);
    if (wrong) touch.wrong();
    setTrouble(wrong);
    setDrawing(false);
  }

  return (
    <>
      {waiting ? <RequestPicture ref={picture} url={url} amount={big(waiting.req)} /> : null}
      {waiting ? (
        <Job
          key="job"
          tone="receive"
          title="Show this code"
          step="waiting"
          onBack={ask.back}
          right={
            <Pill label="Cancel this request" onPress={ask.again}>
              <T w="bold" size={15} maxFontSizeMultiplier={1.1}>
                Cancel
              </T>
            </Pill>
          }
          top={
            <>
              <Big {...big(waiting.req)} max={tiny ? 92 : 140} />
              <T w="bold" size={17} style={{ marginTop: 2 }}>{`${waiting.req.coin.stable ? `in ${waiting.req.coin.symbol}` : "on Sui"}${waiting.req.note ? ` · ${waiting.req.note}` : ""}`}</T>
              <Fill>{(side) => <Code value={url} label={`A code to pay ${askedText(waiting.req.coin, waiting.req.amount)}`} size={side} />}</Fill>
              <View accessible accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: roomy ? 0 : 8 }}>
                <Pulse />
                <T w="black" size={22} lh={1.1} style={{ flex: 1 }}>
                  {ask.checking ? "Money came in. Checking it's this payment…" : "Waiting for payment"}
                </T>
              </View>
              {ask.checking || !roomy ? null : (
                <T size={15} style={{ marginTop: 6 }}>
                  The customer scans this with their phone camera or their ReeF wallet. This screen changes when the money lands.
                </T>
              )}
            </>
          }
          foot={
            <>
              {trouble ? <Wrong>{trouble}</Wrong> : null}
              <View style={{ flexDirection: "row", gap: 10 }}>
                {/* The link alone: a message around it can stop some apps from drawing its picture. */}
                <Main icon="share" label="Share link" style={{ flex: 1 }} onPress={() => void Share.share(Platform.OS === "ios" ? { url } : { message: url }).catch(() => undefined)} />
                {tiny ? (
                  <>
                    <CopyRound size={58} value={url} label="Copy link" />
                    <Round size={58} icon="picture" label="Share as a picture" disabled={drawing} onPress={() => void handOver()} />
                  </>
                ) : null}
              </View>
              {tiny ? null : (
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <CopyWide quiet value={url} label="Copy link" style={{ flex: 1 }} />
                  <Quiet icon="picture" label="As a picture" disabled={drawing} onPress={() => void handOver()} style={{ flex: 1 }} />
                </View>
              )}
            </>
          }
        />
      ) : (
        <Job
          key="job"
          tone="receive"
          title="Receive"
          step="start"
          top={
            <>
              <Tabs label="How to get paid" options={MODES} value={mode} onChange={setMode} />
              <StepIn id={mode} style={{ marginTop: tiny ? 14 : 18 }}>
                {requesting ? (
                  <>
                    <Amount label={coin.stable ? "Amount in dollars" : `Amount in ${coin.symbol}`} value={ask.amount} prefix={coin.stable ? "$" : ""} suffix={coin.stable ? "" : coin.symbol} active={!typing} />
                    {tiny && !ask.problem ? null : (
                      <T w="bold" size={15} color={ask.problem ? "danger" : "ink"} accessibilityLiveRegion="polite" style={{ marginTop: 10 }}>
                        {ask.problem ? `${ask.problem}.` : "Type what you are owed."}
                      </T>
                    )}
                    <Choice label="Coin" style={{ marginTop: 12 }} value={coin.symbol} options={ask.coins.map((c) => ({ value: c.symbol, show: c.symbol, icon: <CoinIcon symbol={c.symbol} size={26} ring={c.symbol === coin.symbol ? "#15151a" : "#6bd1b2"} /> }))} onChange={ask.pick} />
                  </>
                ) : (
                  // As large as it goes with what goes with it still in sight.
                  <Code value={address} label="Your wallet address as a code to scan" size={Math.min(room - 40, Math.round(height * 0.35))} />
                )}
              </StepIn>
            </>
          }
          foot={
            requesting ? (
              <>
                {ask.error ? <Wrong>{ask.error}</Wrong> : null}
                {typing ? null : <Pad value={ask.amount} onValue={ask.type} decimals={coin.decimals > 6 ? 9 : coin.decimals} disabled={ask.busy} />}
                <Main label={ask.asking === null ? "Request" : `Request ${askedText(coin, ask.asking)}`} busy={ask.busy} disabled={ask.asking === null} onPress={() => void ask.create()} />
              </>
            ) : (
              <View style={{ flexDirection: "row", gap: 10 }}>
                <CopyWide value={address} label="Copy my address" style={{ flex: 1 }} />
                <Quiet label="Share" onPress={() => void Share.share({ message: address }).catch(() => undefined)} style={{ minHeight: 58, borderRadius: 29, paddingHorizontal: 24 }} />
              </View>
            )
          }
        >
          <StepIn id={mode}>
            {requesting ? (
              <>
                <Name aside="Optional">What is it for?</Name>
                <Field accessibilityLabel="What is it for?" value={ask.note} onChangeText={ask.setNote} placeholder="Blue dress, size M" maxLength={payRequest.PAY_NOTE_MAX} autoComplete="off" returnKeyType="done" />
                <T size={15} color="soft" style={{ marginTop: 32, marginBottom: 20 }}>
                  The customer scans the code, checks it and pays, with no network fee on dollars.
                </T>
                <View style={{ gap: 10 }}>
                  {takings}
                  <ToneLink tone="shop" icon="shop" onPress={() => router.push("/shop" as never)} line={myShop.data ? "Your price list, your sales and refunds." : "A page with your prices that customers pay from, and a list of every sale."}>
                    {myShop.data ? myShop.data.name : "Open a shop"}
                  </ToneLink>
                </View>
              </>
            ) : (
              <AddressWords address={address} />
            )}
          </StepIn>
        </Job>
      )}
    </>
  );
}

/** A square as large as the room the rest of the screen leaves it. */
function Fill({ children }: { children: (side: number) => ReactNode }) {
  const [side, setSide] = useState(0);
  return (
    <View style={{ flexGrow: 1, flexBasis: 200, marginVertical: 18, justifyContent: "center" }} onLayout={({ nativeEvent: { layout } }) => setSide(Math.floor(Math.min(layout.width, layout.height)))}>
      {side ? children(side) : null}
    </View>
  );
}

/** What the address is good for, what it isn't, and the address itself. */
function AddressWords({ address }: { address: string }) {
  const symbols = walletConfig!.coins.map((c) => c.symbol);
  const coins = symbols.length > 1 ? `${symbols.slice(0, -1).join(", ")} or ${symbols[symbols.length - 1]}` : symbols[0];
  const test = walletConfig!.network === "testnet";
  return (
    <>
      <T w="black" size={20} lh={1.15} track={-0.025}>{`Share this address to get paid in ${coins} on ${test ? "Sui testnet" : "Sui"}.`}</T>
      <T size={15.5} color="soft" style={{ marginTop: 7 }}>
        {test ? "This is test money. Send only Sui testnet coins here." : "Use the Sui network only. Money sent to this address on another network (Ethereum, Base, BNB, Solana) can't be recovered."}
      </T>
      <Name style={{ marginTop: 22, marginBottom: 6 }}>Your address</Name>
      <Spelled address={address} />
    </>
  );
}

/** An address four characters at a time, the way anyone reads out a long number. Its ends stand out: they are what people compare. */
function Spelled({ address }: { address: string }) {
  const size = Math.min(20, Math.floor(useRoom() / 14.5));
  const parts = address.slice(2).match(/.{1,4}/g) ?? [];
  const rows = Array.from({ length: Math.ceil(parts.length / 4) }, (_, i) => parts.slice(i * 4, i * 4 + 4));
  return (
    <View accessible accessibilityLabel={address} style={{ gap: 1 }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: "row", gap: Math.round(size * 0.72) }}>
          <T w="monoBold" size={size} allowFontScaling={false} style={r ? { opacity: 0 } : undefined}>
            0x
          </T>
          {row.map((part, i) => {
            const end = (r === 0 && i === 0) || r * 4 + i === parts.length - 1;
            return (
              <T key={i} w="monoBold" size={size} color={end ? "ink" : "faint"} allowFontScaling={false}>
                {part}
              </T>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** A dot that goes on breathing: the screen is watching for the money. */
function Pulse() {
  const { ink } = useGround();
  const at = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const run = Animated.loop(Animated.timing(at, { toValue: 1, duration: 1500, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    run.start();
    return () => run.stop();
  }, [at]);
  const dot = { width: 14, height: 14, borderRadius: 7, backgroundColor: ink } as const;
  return (
    <View style={{ marginLeft: 6 }}>
      <Animated.View style={{ ...dot, position: "absolute", opacity: at.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }), transform: [{ scale: at.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] }) }] }} />
      <View style={dot} />
    </View>
  );
}

/** The history trails the money by a few seconds; past a minute and a half the way to it is shown instead. */
function Looking({ since }: { since: number }) {
  const router = useRouter();
  const [late, setLate] = useState(() => Date.now() - since > 90_000);
  useEffect(() => {
    if (late) return;
    const timer = setTimeout(() => setLate(true), Math.max(0, since + 90_000 - Date.now()));
    return () => clearTimeout(timer);
  }, [late, since]);
  if (!late) return <T size={17}>Finding the receipt…</T>;
  return (
    <Tap scale={0.98} onPress={() => router.push("/activity" as never)} style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}>
      <T w="bold" size={17} style={{ textDecorationLine: "underline" }}>
        See it in your activity
      </T>
    </Tap>
  );
}
