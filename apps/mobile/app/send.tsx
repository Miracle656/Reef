import { useEffect, useRef, useState } from "react";
import { View, type TextInput } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { wallet } from "@umbra/core";
import { QrScanner } from "@/components/qr-scanner";
import { Amount, Big, Bone, Choice, CoinIcon, EVEN, Fact, Field, Finished, Found, Job, JobSkeleton, JobStuck, Main, Name, Pad, Pill, Round, T, ToneChip, Wrong, bigCoin, useGround, useKeyboard, useTiny } from "@/components/kit";
import { ToWelcome } from "@/components/to-welcome";
import { useAuth } from "@/lib/auth";
import { walletConfig } from "@/lib/config";
import { screenFor } from "@/lib/scanned";
import { touch } from "@/lib/touch";
import { prepareTransfer, problemText, signAndRun, type PreparedTransfer } from "@/lib/wallet-actions";
import { walletClient } from "@/lib/wallet-client";
import { useBalances } from "@/lib/wallet-data";

/** kept back from a SUI balance so the transfer can pay its own fee */
const SUI_FEE_RESERVE = 20_000_000n;

type Prepared = PreparedTransfer & { coin: wallet.WalletCoin; amount: bigint; to: wallet.Recipient };
type Step = { name: "form" } | { name: "review"; prepared: Prepared } | { name: "done"; prepared: Prepared; digest: string };
type Lookup = { for: string; state: "checking" } | { for: string; state: "found"; address: string } | { for: string; state: "problem"; text: string } | null;

const amountText = (coin: wallet.WalletCoin, value: bigint) => `${wallet.formatAmount(value, coin.decimals, coin.decimals)} ${coin.symbol}`;

/**
 * "Send", on the phone. The same steps as the web wallet: an amount and who to
 * (a .sui name or an address), what the network says would happen, then the
 * passkey, which signs exactly what was reviewed.
 */
export default function Send() {
  const { address } = useAuth();
  const balances = useBalances(address);
  if (!address || !walletConfig || !walletClient) return <ToWelcome />;
  if (balances.isLoading) return <JobSkeleton tone="send" title="Send" />;
  if (!balances.data) {
    return (
      <JobStuck tone="send" title="Send" onRetry={() => void balances.refetch()} body="Your money isn't affected.">
        Couldn&apos;t load your wallet
      </JobStuck>
    );
  }
  return <SendForm address={address} held={balances.data} />;
}

function SendForm({ address, held }: { address: string; held: wallet.WalletBalance[] }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { passkeyWallet } = useAuth();
  const typing = useKeyboard();
  const tiny = useTiny();
  const who = useRef<TextInput>(null);

  // The coin whose page led here, or else the first one the wallet actually holds.
  const { coin: from } = useLocalSearchParams<{ coin?: string }>();
  const [symbol, setSymbol] = useState(() => (held.find((b) => b.coin.symbol === from) ?? held.find((b) => b.total > 0n) ?? held[0])!.coin.symbol);
  const [amount, setAmount] = useState("");
  const [recipient, setRecipient] = useState("");
  const [step, setStep] = useState<Step>({ name: "form" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lookup, setLookup] = useState<Lookup>(null);
  const [scanning, setScanning] = useState(false);

  // What a typed .sui name points to, shown as it is typed so a wrong name shows before Review.
  useEffect(() => {
    const name = recipient.trim().toLowerCase();
    if (!wallet.looksLikeName(name)) {
      setLookup(null);
      return;
    }
    let stale = false;
    setLookup({ for: name, state: "checking" });
    const wait = setTimeout(async () => {
      try {
        const found = await wallet.resolveRecipient(walletClient!, name);
        if (!stale) setLookup({ for: found.name ?? name, state: "found", address: found.address });
      } catch (e) {
        if (!stale) setLookup({ for: name, state: "problem", text: problemText(e) });
      }
    }, 500);
    return () => {
      stale = true;
      clearTimeout(wait);
    };
  }, [recipient]);

  const selected = held.find((b) => b.coin.symbol === symbol) ?? held[0]!;
  const coin = selected.coin;
  const max = coin.gasless ? selected.total : selected.total > SUI_FEE_RESERVE ? selected.total - SUI_FEE_RESERVE : 0n;
  // Read the address as it is typed, so a wrong one is caught here and not at Review.
  const hint = wallet.recipientHint(recipient);
  const own = hint?.state === "ok" && hint.address === wallet.parseRecipient(address);
  const toReady = hint ? hint.state === "ok" : lookup?.state === "found";
  let typedAmount: bigint | null = null;
  try {
    typedAmount = amount.trim() ? wallet.toBaseUnits(amount, coin.decimals) : null;
  } catch {
    typedAmount = null;
  }
  const over = typedAmount !== null && typedAmount > selected.total;
  const amountReady = typedAmount !== null && typedAmount > 0n && !over;
  // The amount is there and nobody to send it to: the button leads on, for on a small phone the field is out of sight.
  const asks = amountReady && !recipient.trim() && !typing;

  // A tap fills in an amount: round dollar sums for a dollar coin, shares of the balance otherwise.
  const unit = 10n ** BigInt(coin.decimals);
  const quick: { label: string; value: bigint }[] = coin.stable
    ? [5n, 10n, 50n].filter((n) => n * unit <= max).map((n) => ({ label: `$${n}`, value: n * unit }))
    : max > 0n
      ? [
          { label: "25%", value: max / 4n },
          { label: "50%", value: max / 2n },
        ]
      : [];
  if (max > 0n) quick.push({ label: "Max", value: max });

  const set = (v: string) => {
    setAmount(v);
    setError(null);
  };
  /** Into "To". One of ReeF's own links, pasted there, opens its screen instead: a money link, or a request to be paid. */
  const fill = (v: string) => {
    const screen = v.length > recipient.length + 10 ? screenFor(v) : null;
    if (screen) return router.push(screen as never);
    setRecipient(v);
    setError(null);
  };
  const back = () => {
    setError(null);
    setStep({ name: "form" });
  };

  async function review() {
    setError(null);
    setBusy(true);
    try {
      const value = wallet.toBaseUnits(amount, coin.decimals);
      if (value <= 0n) throw new wallet.WalletInputError("Enter an amount");
      if (value > selected.total) throw new wallet.WalletInputError(`You only have ${amountText(coin, selected.total)}`);
      // A .sui name is looked up here; the address it points to is what is reviewed and signed.
      const to = await wallet.resolveRecipient(walletClient!, recipient);
      setStep({ name: "review", prepared: { coin, amount: value, to, ...(await prepareTransfer(address, coin, value, to.address)) } });
    } catch (e) {
      touch.wrong();
      setError(problemText(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(prepared: Prepared) {
    if (!passkeyWallet) return;
    setError(null);
    setBusy(true);
    try {
      const { digest } = await signAndRun(passkeyWallet, prepared.bytes, "send", "The transfer failed on the network. Nothing was sent.");
      setStep({ name: "done", prepared, digest });
      void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
      void qc.invalidateQueries({ queryKey: ["wallet-activity"] });
    } catch (e) {
      touch.wrong();
      setError(problemText(e));
      if (e instanceof wallet.LostAnswerError) {
        void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
        void qc.invalidateQueries({ queryKey: ["wallet-activity"] });
      }
    } finally {
      setBusy(false);
    }
  }

  if (step.name === "done") {
    const p = step.prepared;
    const sent = amountText(p.coin, p.amount);
    const { name, address: to } = p.to;
    return (
      <Finished
        tone="send"
        word="Sent"
        amount={bigCoin(p.coin.stable, p.coin.symbol, wallet.formatAmount(p.amount, p.coin.decimals, p.coin.decimals))}
        title={`Sent ${sent}`}
        detail={
          <T size={17}>
            to {name ? <T w="black" size={17}>{`${name} `}</T> : null}
            <T w="mono" size={14.5}>{`${to.slice(0, 10)}…${to.slice(-6)}`}</T>
          </T>
        }
        justNow={`Sent ${sent} to ${name ?? `${to.slice(0, 6)}…${to.slice(-4)}`} just now`}
        receiptUrl={wallet.explorerTxUrl(walletConfig!.network, step.digest)}
        again="Send again"
        onAgain={() => {
          setAmount("");
          setRecipient("");
          back();
        }}
      />
    );
  }

  if (step.name === "review") {
    const p = step.prepared;
    return (
      <Job
        tone="send"
        title="Check and send"
        step="review"
        onBack={back}
        held={busy}
        top={
          <>
            <T w="bold" size={17}>
              You send
            </T>
            <Big {...bigCoin(p.coin.stable, p.coin.symbol, wallet.formatAmount(p.amount, p.coin.decimals, p.coin.decimals))} max={190} style={{ marginTop: 2 }} />
            <View style={{ flexDirection: "row", alignItems: "center", gap: 9, marginTop: 8 }}>
              <CoinIcon symbol={p.coin.symbol} size={26} />
              <T w="bold" size={17}>
                {amountText(p.coin, p.amount)}
              </T>
            </View>
          </>
        }
        foot={
          <>
            {passkeyWallet ? null : (
              <T w="bold" size={15}>
                Preview only: open your wallet with its passkey to send.
              </T>
            )}
            {error ? <Wrong>{error}</Wrong> : null}
            <Main label={busy ? "Sending…" : `Send ${amountText(p.coin, p.amount)}`} busy={busy} disabled={!passkeyWallet} onPress={() => void confirm(p)} />
          </>
        }
      >
        <Name>To</Name>
        <Paid to={p.to} />
        <View style={{ marginTop: 10 }}>
          <Fact label="Network fee" last>
            {p.fee === 0n ? "None" : `${wallet.formatAmount(p.fee, 9, 6)} SUI`}
          </Fact>
        </View>
        <T size={15} color="soft">
          Transfers can&apos;t be undone, so check the address.
          {p.coin.gasless && walletConfig!.network === "mainnet" ? " Paying into an exchange for the first time? Send a small amount first." : ""}
        </T>
      </Job>
    );
  }

  return (
    <>
      <Job
        tone="send"
        title="Send"
        step="form"
        top={
          <>
            <Amount label={`Amount in ${coin.symbol}`} value={amount} prefix={coin.stable ? "$" : ""} suffix={coin.stable ? "" : coin.symbol} active={!typing} />
            <T w="bold" size={15} color={over ? "danger" : "ink"} accessibilityLiveRegion="polite" style={{ marginTop: 10 }}>
              {over ? `You only have ${amountText(coin, selected.total)}.` : `You have ${amountText(coin, selected.total)}. ${coin.gasless ? "No fee to send" : "A small network fee to send"}.`}
            </T>
            {tiny ? null : (
              <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
                {quick.map((q) => (
                  <Pill key={q.label} label={q.label} on={typedAmount === q.value} onPress={() => set(wallet.formatUnits(q.value, coin.decimals))} style={EVEN} />
                ))}
              </View>
            )}
            <Choice
              label="Coin"
              style={{ marginTop: 8 }}
              value={coin.symbol}
              options={held.map((b) => ({ value: b.coin.symbol, show: b.coin.symbol, icon: <CoinIcon symbol={b.coin.symbol} size={26} ring={b.coin.symbol === coin.symbol ? "#15151a" : "#8396e6"} /> }))}
              onChange={(v) => {
                setSymbol(v);
                setError(null);
              }}
            />
          </>
        }
        foot={
          <>
            {error ? <Wrong>{error}</Wrong> : null}
            {typing ? null : <Pad value={amount} onValue={set} decimals={coin.decimals > 6 ? 9 : coin.decimals} disabled={busy} />}
            {asks ? (
              <Main label="Next: who it's for" onPress={() => who.current?.focus()} />
            ) : (
              <Main label={busy ? "Checking…" : amountReady ? `Review ${wallet.formatAmount(typedAmount!, coin.decimals, coin.stable ? 2 : 4)} ${coin.symbol}` : "Review"} busy={busy} disabled={!amountReady || !toReady} onPress={() => void review()} />
            )}
          </>
        }
      >
        <Name aside={<ToneChip tone="link" icon="link" label="No wallet? Send a link" onPress={() => router.push("/link" as never)} />}>To</Name>
        <Field
          ref={who}
          value={recipient}
          onChangeText={fill}
          placeholder="name.sui or 0x… address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          returnKeyType="done"
          accessibilityLabel="Who to send to"
          right={
            <View style={{ flexDirection: "row", gap: 6 }}>
              {recipient ? null : <Round icon="paste" label="Paste" onPress={() => void Clipboard.getStringAsync().then((v) => v.trim() && fill(v.trim()))} />}
              <Round icon="scan" label="Scan a QR code" solid onPress={() => setScanning(true)} />
            </View>
          }
        />
        {hint ? (
          <Found good={hint.state === "ok"} bad={hint.state === "problem"}>
            {hint.state === "ok" ? (own ? "A valid Sui address. It is this wallet: you would be sending to yourself." : "A valid Sui address.") : hint.text}
          </Found>
        ) : null}
        {lookup ? (
          <Found good={lookup.state === "found"} bad={lookup.state === "problem"}>
            {lookup.state === "checking" ? (
              <View accessibilityLabel={`Looking up ${lookup.for}`} style={{ paddingVertical: 3 }}>
                <Bone width="80%" height={14} />
              </View>
            ) : lookup.state === "found" ? (
              <T size={15}>
                <T w="black" size={15}>
                  {lookup.for}
                </T>
                {" is a registered name. It points to "}
                <T w="mono" size={14}>{`${lookup.address.slice(0, 10)}…${lookup.address.slice(-6)}`}</T>
              </T>
            ) : (
              lookup.text
            )}
          </Found>
        ) : null}
      </Job>
      {/* The camera only fills in "To". The address is still shown for review before anything is signed. */}
      <QrScanner
        open={scanning}
        onClose={() => setScanning(false)}
        onFound={(found) => {
          setScanning(false);
          fill(found);
        }}
        onOpen={(screen) => {
          setScanning(false);
          router.push(screen as never);
        }}
      />
    </>
  );
}

/** Who it goes to: the name as large as it reads well, and the whole address it stands for. */
function Paid({ to }: { to: wallet.Recipient }) {
  const g = useGround();
  return (
    <View style={{ borderRadius: 22, padding: 16, backgroundColor: g.field }}>
      {to.name ? (
        <T w="black" size={26} lh={1.15} style={{ marginBottom: 4 }}>
          {to.name}
        </T>
      ) : null}
      <T w="mono" size={14.5} lh={1.55} selectable>
        {to.address}
      </T>
      {to.name ? (
        <T size={14} color="soft" style={{ marginTop: 8 }}>
          The address this name points to right now. Check it is who you mean.
        </T>
      ) : null}
    </View>
  );
}
