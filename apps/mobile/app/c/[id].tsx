import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Animated, Easing, Pressable, ScrollView, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { claimLink, wallet } from "@umbra/core";
import { DESIGNS, NEUTRAL, SHEET_ROOM, faded, pagePoster, type Design } from "@umbra/ui/claim-art";
import { Big, BigTick, Clock, Field, Glyph, Main, OnPaint, Quiet, Round, T, Tap, useBack, useGround, useKeyboardRoom, useLeave, useRoom } from "@/components/kit";
import { useAuth } from "@/lib/auth";
import { noteJustNow } from "@/lib/just-now";
import { passkeysSupported } from "@/lib/passkey";
import { touch } from "@/lib/touch";
import { useClaimFlow, type ClaimFlow } from "@/lib/use-claim";
import { problemText } from "@/lib/wallet-actions";
import { walletClient } from "@/lib/wallet-client";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
/** What to call the money in a button: the amount, or "it" when there are two coins and the button would burst. */
const itsName = (amount: string | null) => (amount && !amount.includes(" + ") && amount.length <= 12 ? amount : "it all");

/**
 * Where a money link opens on the phone (`https://intodreef.xyz/c/…`): the
 * poster from the picture in the chat, tearing open on the money. The part
 * after the `#` is the key, and it stays in this app.
 */
export default function OpenLink() {
  const { id, "#": fragment } = useLocalSearchParams<{ id: string; "#": string }>();
  const router = useRouter();
  const leave = useLeave();
  const flow = useClaimFlow(id ?? "", fragment ?? "");
  const { view, link, amount, mine, isMaker, look } = flow;
  const [where, setWhere] = useState(false);
  const from = link?.from ?? null;
  const whose = from ? `“${from}” sent you money` : "Someone sent you money";

  const gone = view.name === "gone";
  const dull = view.name === "broken" || view.name === "nothing";
  // The tear waits for the money to be known. A surprise waits for a tap; anything else opens by itself after a beat.
  const [unsealed, setUnsealed] = useState(false);
  const known = view.name === "waiting";
  useEffect(() => {
    if (!known || unsealed || (look.surprise && !isMaker)) return;
    const timer = setTimeout(() => setUnsealed(true), 750);
    return () => clearTimeout(timer);
  }, [known, unsealed, look.surprise, isMaker]);
  const finished = view.name === "done";
  useEffect(() => {
    if (finished) touch.done();
  }, [finished]);

  const home = () => {
    router.dismissAll();
    router.replace("/" as never);
  };
  useBack(view.name === "claiming" ? () => undefined : where ? () => setWhere(false) : finished ? home : leave);

  const open = view.name === "claiming" || view.name === "opening" ? false : known ? unsealed : true;
  const closedLine = view.name === "claiming" ? "Moving it to your wallet" : known ? (look.surprise ? `${whose}. Tap to open` : whose) : "Opening";
  const design = dull ? NEUTRAL : gone ? faded(DESIGNS[look.card]) : DESIGNS[look.card];

  let inside: ReactNode = null;
  if (known || view.name === "claiming") {
    inside =
      where && !isMaker ? (
        <Where flow={flow} onBack={() => setWhere(false)} />
      ) : (
        <>
          <T w="bold" size={18} center>
            {whose}
          </T>
          <Money text={amount ?? ""} />
          {link?.note ? (
            <T size={19} center style={{ marginTop: 14 }}>{`“${link.note}”`}</T>
          ) : null}
          {flow.error ? <Trouble>{flow.error}</Trouble> : null}
          {isMaker ? (
            <>
              <Main label="See your links" onPress={() => router.replace("/link?yours=1" as never)} style={{ marginTop: 24 }} />
              <Fine>This is your own link. It opens for the first person who takes it.</Fine>
            </>
          ) : (
            <>
              <Main label={`Take ${itsName(amount)}`} onPress={() => (mine ? void flow.claim(mine) : setWhere(true))} style={{ marginTop: 24 }} />
              {mine ? <Under label={`Goes to ${short(mine)}. Use another wallet`} onPress={() => setWhere(true)} /> : <Fine>Nothing to pay, no password.</Fine>}
              <Fine>{`It's yours once you take it; until then the sender can take it back.${from ? " The name was typed by the sender." : ""}`}</Fine>
            </>
          )}
        </>
      );
  } else if (view.name === "done") {
    inside = (
      <>
        <View style={{ alignSelf: "center", marginBottom: 6 }}>
          <BigTick size={84} />
        </View>
        <Money text={view.amount} />
        <T w="black" size={42} track={-0.035} lh={1.05} center>
          {view.amount.includes(" + ") ? "are yours" : "is yours"}
        </T>
        {view.mine ? (
          <>
            <Main
              label="Open my wallet"
              onPress={() => {
                noteJustNow(`Got ${view.amount}${from ? ` from ${from}` : ""} just now`);
                home();
              }}
              style={{ marginTop: 26 }}
            />
            <Under
              label="Send it to a Nigerian bank"
              onPress={() => {
                home();
                router.push("/cashout" as never);
              }}
            />
          </>
        ) : (
          <>
            <Fine>{`It went to ${short(view.to)}.`}</Fine>
            <Main label="Done" onPress={home} style={{ marginTop: 20 }} />
          </>
        )}
      </>
    );
  } else if (gone) {
    const you = view.byMe !== null;
    inside = (
      <>
        <Said>{you ? `You already got ${view.byMe || "this"}` : view.how === "returned" ? "The sender took this back" : "Already collected"}</Said>
        <Fine size={16}>
          {you
            ? "It's in the wallet you chose."
            : view.how === "returned"
              ? "Nothing is left in it. Ask them for a new one."
              : `Someone took it${view.at ? ` on ${new Date(view.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : ""}${view.who ? `, into ${short(view.who)}` : ""}. Each link works once.`}
        </Fine>
        <Main label="Go to your wallet" onPress={home} style={{ marginTop: 24 }} />
      </>
    );
  } else if (view.name !== "opening") {
    inside = (
      <>
        <Said>{view.name === "broken" ? "This link won't open" : view.name === "nothing" ? "Nothing in here yet" : "Can't check it right now"}</Said>
        <Fine size={16}>
          {view.name === "broken" ? view.message : view.name === "nothing" ? "If it was only just made, give it a few seconds. This screen keeps looking." : "The network isn't answering. If there's money in it, it's safe. This screen keeps trying."}
        </Fine>
        <Main label="Go to your wallet" onPress={home} style={{ marginTop: 24 }} />
      </>
    );
  }

  return (
    <Poster
      design={finished ? { ...design, wide: ["ALL YOURS"], tall: ["ALL", "YOURS"] } : design}
      open={open}
      closedLine={closedLine}
      busy={view.name === "claiming"}
      onOpen={
        known && !unsealed
          ? () => {
              touch.press();
              setUnsealed(true);
            }
          : undefined
      }
      onClose={view.name === "claiming" || finished ? undefined : leave}
    >
      {inside}
    </Poster>
  );
}

const Said = ({ children }: { children: string }) => (
  <T w="black" size={40} track={-0.035} lh={1.03} center>
    {children}
  </T>
);
const Fine = ({ children, size = 14.5, left }: { children: string; size?: number; left?: boolean }) => (
  <T size={size} center={!left} style={{ marginTop: 10 }}>
    {children}
  </T>
);
const Under = ({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) => (
  <Tap scale={0.97} onPress={onPress} disabled={disabled} style={{ minHeight: 46, marginTop: 4, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.4 : 1 }}>
    <T w="bold" size={15} center style={{ textDecorationLine: "underline" }}>
      {label}
    </T>
  </Tap>
);

/** Something went wrong, said in the card's own ink: red would vanish on half of these colours. */
function Trouble({ children }: { children: string }) {
  const g = useGround();
  return (
    <View accessibilityRole="alert" style={{ marginTop: 16, flexDirection: "row", gap: 10, padding: 14, borderRadius: 18, borderWidth: 2, borderColor: g.ink }}>
      <Glyph name="about" size={20} width={2.4} />
      <T w="bold" size={14.5} style={{ flex: 1 }}>
        {children}
      </T>
    </View>
  );
}

/** The amount, as large as the screen allows. A second coin goes underneath. */
function Money({ text }: { text: string }) {
  const room = Math.min(useRoom(), 430) - 20;
  return (
    <View accessible accessibilityLabel={text} style={{ alignItems: "center", marginTop: 4 }}>
      {text.split(" + ").map((line, i) => {
        const [, figure = line, coin = ""] = /^([^ ]+)( .+)?$/.exec(line) ?? [];
        return <Big key={line} text={(i ? "+" : "") + figure} small={coin.trim() ? ` ${coin.trim()}` : ""} max={i ? 62 : 124} room={room} />;
      })}
    </View>
  );
}

const STRIP = 74;

/**
 * The poster, filling the screen, with a tear across it. Closed, the tear is a
 * strip with one line on it; open, the lower sheet slides down to make room for
 * what is inside. The sheets are drawn once for the screen's size and only
 * moved after that.
 */
function Poster({ design, open, closedLine, busy, onOpen, onClose, children }: { design: Design; open: boolean; closedLine: string; busy: boolean; onOpen?: () => void; onClose?: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardRoom();
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [tall, setTall] = useState(0);
  const said = design.tall.join();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const art = useMemo(() => (size ? pagePoster(design, size.w, size.h, true) : null), [design.sheet, design.words, said, size]);
  const topAt = art?.topAt ?? 140;
  const lean = size ? Math.tan((Math.abs(design.tilt) * Math.PI) / 180) * Math.min(size.w, 520) * 0.5 : 0;
  const at = (open && tall ? topAt + tall : topAt + STRIP) - SHEET_ROOM;

  // The lower sheet goes where it should be, and what is inside shows once there is room for it.
  const y = useRef(new Animated.Value(at)).current;
  const shown = useRef(new Animated.Value(0)).current;
  const first = useRef(true);
  useEffect(() => {
    if (!size) return;
    if (first.current) {
      first.current = false;
      y.setValue(at);
    }
    const go = Animated.parallel([
      Animated.timing(y, { toValue: at, duration: open ? 950 : 500, easing: open ? Easing.bezier(0.3, 1.22, 0.4, 1) : Easing.bezier(0.6, 0, 0.25, 1), useNativeDriver: true }),
      Animated.timing(shown, { toValue: open ? 1 : 0, delay: open ? 180 : 0, duration: open ? 400 : 120, useNativeDriver: true }),
    ]);
    go.start();
    return () => go.stop();
  }, [at, open, shown, size, y]);

  const wrap = (body: string, w: number, h: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`;
  const lower = size ? size.h + SHEET_ROOM : 0;
  const drawn = useMemo(() => (art && size ? { liner: wrap(art.liner, size.w, size.h), top: wrap(art.top, size.w, topAt + 140), bottom: wrap(art.bottom, size.w, lower) } : null), [art, lower, size, topAt]);

  return (
    <OnPaint paint={design.inside} ink={design.ink}>
      {/* the top sheet's colour goes on behind the clock */}
      <View style={{ flex: 1, backgroundColor: design.sheet, paddingTop: insets.top }}>
        <Clock style={isDark(design.sheet) ? "light" : "dark"} />
        <View style={{ flex: 1, backgroundColor: design.inside, overflow: "hidden" }} onLayout={({ nativeEvent: { layout } }) => setSize((was) => (was && was.w === Math.round(layout.width) && Math.abs(was.h - layout.height) < 120 ? was : { w: Math.round(layout.width), h: Math.round(layout.height) }))}>
          {drawn && size ? (
            <>
              <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0 }}>
                <SvgXml xml={drawn.liner} width={size.w} height={size.h} />
              </View>
              <ScrollView bounces={false} overScrollMode="never" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ minHeight: Math.max(size.h, topAt + (open ? tall : 0) + 90) + keyboard }}>
                <Pressable disabled={!onOpen} onPress={onOpen} accessible={false} style={{ flexGrow: 1 }}>
                  <Animated.View pointerEvents={open ? "auto" : "none"} onLayout={(e) => setTall(Math.round(e.nativeEvent.layout.height))} style={{ width: "100%", maxWidth: 430, alignSelf: "center", marginTop: topAt, paddingHorizontal: 22, paddingTop: 40 + lean, paddingBottom: 36 + lean, opacity: shown }}>
                    {children}
                  </Animated.View>
                  <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0 }}>
                    <SvgXml xml={drawn.top} width={size.w} height={topAt + 140} />
                  </View>
                  <Animated.View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, transform: [{ translateY: y }] }}>
                    <SvgXml xml={drawn.bottom} width={size.w} height={lower} />
                  </Animated.View>
                  {/* the strip while it is closed */}
                  {open ? null : (
                    <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: topAt, height: STRIP, paddingHorizontal: 16, flexDirection: "row", gap: 10, alignItems: "center", justifyContent: "center", transform: [{ rotate: `${design.tilt}deg` }] }}>
                      {busy ? <ActivityIndicator color={design.ink} /> : null}
                      <T w="bold" size={18} center numberOfLines={2} accessibilityLiveRegion="polite" style={{ flexShrink: 1 }}>
                        {closedLine}
                      </T>
                    </View>
                  )}
                </Pressable>
              </ScrollView>
            </>
          ) : null}
        </View>
        {onClose ? (
          <View style={{ position: "absolute", top: insets.top + 8, right: 14 }}>
            <Round solid icon="close" label="Close" onPress={onClose} />
          </View>
        ) : null}
      </View>
    </OnPaint>
  );
}

const isDark = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 < 140;
};

/** "Where should it go?": a new wallet, the one they have, or somebody else's kind. */
function Where({ flow, onBack }: { flow: ClaimFlow; onBack: () => void }) {
  const { createWallet, openWallet } = useAuth();
  const [elsewhere, setElsewhere] = useState(flow.mine !== null);
  const [doing, setDoing] = useState<"make" | "find" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { mine } = flow;
  // They tapped to take the money, then made or opened a wallet for it: carry on, with nothing more to tap.
  const had = useRef(mine);
  useEffect(() => {
    if (!mine || had.current === mine) return;
    had.current = mine;
    onBack();
    void flow.claim(mine);
  }, [mine, flow, onBack]);

  if (elsewhere) return <Elsewhere flow={flow} onBack={flow.mine ? onBack : () => setElsewhere(false)} onChosen={onBack} />;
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
  return (
    <>
      <Heading onBack={onBack} disabled={doing !== null}>
        Where should it go?
      </Heading>
      <Fine left size={16}>A wallet on this phone, opened by your fingerprint or face. No password, nothing to write down.</Fine>
      {passkeysSupported() ? (
        <>
          <Main label="Make my wallet" busy={doing === "make"} disabled={doing !== null} onPress={() => run("make", createWallet)} style={{ marginTop: 22 }} />
          <Quiet label="I have a ReeF wallet" disabled={doing !== null} onPress={() => run("find", openWallet)} style={{ marginTop: 10 }} />
        </>
      ) : (
        <Trouble>This phone can&apos;t open a ReeF wallet yet. Set a screen lock and update it, or send the money to another Sui wallet.</Trouble>
      )}
      {error ? <Trouble>{error}</Trouble> : null}
      <Under label="Send it to another Sui wallet" disabled={doing !== null} onPress={() => setElsewhere(true)} />
    </>
  );
}

function Heading({ children, onBack, disabled }: { children: string; onBack: () => void; disabled?: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Round icon="back" label="Back" onPress={onBack} disabled={disabled} />
      <T w="black" size={31} track={-0.03} lh={1.05} style={{ flex: 1 }}>
        {children}
      </T>
    </View>
  );
}

/** A wallet that isn't ReeF's: an address or a .sui name. */
function Elsewhere({ flow, onBack, onChosen }: { flow: ClaimFlow; onBack: () => void; onChosen: () => void }) {
  const [to, setTo] = useState("");
  const [found, setFound] = useState<wallet.Recipient | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hint = wallet.recipientHint(to);
  async function look() {
    setError(null);
    setBusy(true);
    try {
      setFound(await wallet.resolveRecipient(walletClient!, to));
    } catch (e) {
      touch.wrong();
      setError(e instanceof claimLink.ClaimLinkError ? e.message : problemText(e));
    } finally {
      setBusy(false);
    }
  }
  if (found) {
    return (
      <>
        <Heading onBack={() => setFound(null)}>Send it there?</Heading>
        {found.name ? (
          <T w="black" size={22} style={{ marginTop: 14 }}>
            {found.name}
          </T>
        ) : null}
        <T w="mono" size={14} lh={1.5} selectable style={{ marginTop: 10 }}>
          {found.address}
        </T>
        <T size={15} style={{ marginTop: 10 }}>
          This can&apos;t be undone, so check it. Don&apos;t use an exchange&apos;s address: some don&apos;t credit this kind of payment.
        </T>
        <Main
          label="Send it there"
          onPress={() => {
            onChosen();
            void flow.claim(found.address);
          }}
          style={{ marginTop: 18 }}
        />
      </>
    );
  }
  return (
    <>
      <Heading onBack={onBack} disabled={busy}>
        Which wallet?
      </Heading>
      <View style={{ marginTop: 16 }}>
        <Field
          mono
          value={to}
          onChangeText={(v) => {
            setTo(v);
            setError(null);
          }}
          placeholder="name.sui or 0x…"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          accessibilityLabel="The wallet's address or .sui name"
        />
      </View>
      {hint && hint.state !== "ok" ? (
        <T w="bold" size={14.5} style={{ marginTop: 8 }}>
          {hint.text}
        </T>
      ) : null}
      {error ? <Trouble>{error}</Trouble> : null}
      <Main label={busy ? "Looking it up…" : "Next"} busy={busy} disabled={!to.trim() || hint?.state === "problem" || hint?.state === "typing"} onPress={() => void look()} style={{ marginTop: 16 }} />
    </>
  );
}
