import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, View } from "react-native";
import { toBase64 } from "@mysten/sui/utils";
import type { apps } from "@umbra/core";
import { ems, sizeIn } from "@umbra/ui/big-type";
import type { Tone } from "@umbra/ui/tones";
import { OUR_SITE } from "@/lib/apps";
import { AppIcon, type Pictured } from "./app-icon";
import { Big, Bone, Eye, Fact, Glyph, Main, Notice, OnTone, Quiet, Sentence, StepIn, T, Tap, Way, Wrong, paintOf, useGround, useRoom } from "./kit";

/** What a site has asked for and the person hasn't answered yet. */
export type Asked =
  | { kind: "connect"; id: number; origin: string }
  | { kind: "message"; id: number; origin: string; bytes: Uint8Array; text: string | null }
  | { kind: "transaction"; id: number; origin: string; execute: boolean; prepared: apps.PreparedAppTx | null; error: string | null }
  /** `id` is null for a link on the page that was tapped, rather than asked for */
  | { kind: "link"; id: number | null; origin: string; url: string };

/** Whose site it is. `app` is its listing, when it is on one's web address; any other site is known by its address alone. */
export interface Site {
  app: Pictured | null;
  host: string;
}

/** What a `Sheet` is made of. The browser has one, for its own menu and for what a site asks: two at once would leave the second unseen on an iPhone. */
export interface Part {
  tone: Tone | (string & {});
  title: string;
  top: ReactNode;
  children?: ReactNode;
  foot?: ReactNode;
}

/** A web address as large as it goes on a line, and over more lines rather than too small to read. */
export function Host({ children }: { children: string }) {
  const size = Math.max(32, Math.floor(sizeIn(ems(children), useRoom(), 84)));
  return (
    <T w="black" size={size} lh={1.04} track={-0.018} allowFontScaling={false} accessibilityRole="header">
      {children}
    </T>
  );
}

/** Who is asking. An app can call itself anything, so its web address is always here, whole. */
const From = ({ site }: { site: Site }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 6, marginBottom: 18 }}>
    <AppIcon app={site.app ?? { name: site.host, iconUrl: null }} size={48} />
    <T w="black" size={19} lh={1.2} track={-0.015} style={{ flex: 1 }}>
      {site.host}
    </T>
  </View>
);

/** One thing that is or isn't so, with its sign. */
const Point = ({ sign, title, children }: { sign: ReactNode; title: string; children: string }) => (
  <View style={{ flexDirection: "row", gap: 14 }}>
    <OnTone tone="profile">
      <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: paintOf("profile") }}>{sign}</View>
    </OnTone>
    <View style={{ flex: 1 }}>
      <T w="black" size={18} lh={1.2} track={-0.02}>
        {title}
      </T>
      <T size={16} color="soft" style={{ marginTop: 2 }}>
        {children}
      </T>
    </View>
  </View>
);

/** What leaves or arrives, as large as it goes. */
function Change({ change, max }: { change: apps.AppTxChange; max: number }) {
  const [amount = "", ...unit] = change.amount.split(" ");
  // A coin ReeF doesn't know is named by its type. That is long, and beside the amount it would shrink it to nothing.
  const known = !change.label.includes("(");
  // Its smallest parts, counted: a long run of digits is read with its commas or not at all.
  const figure = known ? amount : amount.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const small = known ? change.label : unit.join(" ");
  return (
    <View accessible accessibilityLabel={`${change.out ? "Leaves your wallet" : "Arrives in your wallet"}: ${figure} ${known ? small : `${small} ${change.label}`}`}>
      <Big text={figure} small={small ? ` ${small}` : ""} max={max} />
      {known ? null : (
        <T w="bold" size={16} style={{ marginTop: 2 }}>
          {change.label}
        </T>
      )}
    </View>
  );
}

function Money({ real }: { real: boolean }) {
  const g = useGround();
  return (
    <View style={{ height: 34, borderRadius: 17, paddingHorizontal: 14, justifyContent: "center", backgroundColor: real ? g.ink : g.muted }}>
      <T w="bold" size={14.5} color={real ? "onInk" : "ink"} maxFontSizeMultiplier={1.1}>
        {real ? "Real money" : "Test money"}
      </T>
    </View>
  );
}

/** Everything the transaction runs, for whoever wants to read it. */
function Runs({ steps }: { steps: string[] }) {
  const g = useGround();
  const [open, setOpen] = useState(false);
  const turn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(turn, { toValue: open ? 1 : 0, duration: 260, useNativeDriver: true }).start();
  }, [open, turn]);
  return (
    <View style={{ marginTop: 6, borderRadius: 22, backgroundColor: g.field }}>
      <Tap feel="choose" scale={0.985} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ minHeight: 56, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <T w="bold" size={16.5}>
          What it runs ({steps.length})
        </T>
        <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }] }}>
          <Glyph name="unfold" />
        </Animated.View>
      </Tap>
      {open ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 8 }}>
          {steps.map((step, i) => (
            <T key={i} w="mono" size={13.5} color="soft">
              {step}
            </T>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * The two answers. The site chooses when its question comes up: for the first
 * moment, and again when the figures arrive, a tap that was already on its way
 * to something else agrees to nothing.
 */
function Answers({ asked, yes, no = "Reject", ready = true, busy, error, onNo, onYes }: { asked: Asked; yes: string; no?: string; ready?: boolean; busy: boolean; error: string | null; onNo: () => void; onYes: () => void }) {
  const [settled, setSettled] = useState<Asked | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(asked), 500);
    return () => clearTimeout(timer);
  }, [asked]);
  return (
    <>
      {error ? <Wrong>{error}</Wrong> : null}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Quiet label={no} onPress={onNo} disabled={busy} style={{ flex: 1, minHeight: 58, borderRadius: 29 }} />
        <View pointerEvents={settled === asked ? "auto" : "none"} style={{ flex: 1 }}>
          <Main label={yes} onPress={onYes} busy={busy} disabled={!ready} />
        </View>
      </View>
    </>
  );
}

/**
 * The question a site is asking, over it. On the colour, who asks and the one
 * thing it is about: what connects, what moves, where a link goes. Under it,
 * what that means, and the two answers. (components/miniapp-ask.tsx on the web.)
 */
export function askPart({ site, asked, busy, error, failed, unsure, onNo, onYes }: { site: Site; asked: Asked; busy: boolean; error: string | null; /** it was tried and didn't work: there is nothing left to approve */ failed: boolean; /** it was sent and may have worked: closing this isn't a no any more */ unsure: boolean; onNo: () => void; onYes: () => void }): Part {
  const name = site.app?.name ?? "This site";
  const tx = asked.kind === "transaction" ? asked : null;
  const problem = tx?.error ?? (failed ? (error ?? "The transaction couldn't be prepared.") : null);
  const from = <From site={site} />;
  const answers = { asked, busy, error, onNo, onYes };

  if (problem) {
    return {
      tone: "plain",
      title: "Transaction",
      top: (
        <StepIn id="problem" always>
          {from}
          <Sentence>This didn&apos;t go through.</Sentence>
        </StepIn>
      ),
      children: (
        <T selectable size={18} lh={1.35}>
          {problem}
        </T>
      ),
      foot: <Main label="Close" onPress={onNo} disabled={busy} />,
    };
  }

  if (asked.kind === "connect") {
    return {
      tone: "profile",
      title: "Connect",
      top: (
        <>
          {from}
          <Sentence>{`Connect to ${site.app ? name : "this site"}?`}</Sentence>
        </>
      ),
      children: (
        <View style={{ gap: 20 }}>
          <Point sign={<Eye off={false} size={23} />} title="It will see your wallet address">
            And with it your balances and history, which are public on Sui.
          </Point>
          <Point sign={<Glyph name="lock" size={22} width={2.2} />} title="It can't move anything">
            Every transaction still needs your approval here.
          </Point>
          {site.host === OUR_SITE ? null : (
            <T size={16} color="soft">
              ReeF didn&apos;t make {site.app ? name : "this site"} and hasn&apos;t checked it.
            </T>
          )}
        </View>
      ),
      foot: <Answers {...answers} yes="Connect" />,
    };
  }

  if (asked.kind === "message") {
    return {
      tone: "activity",
      title: "Sign a message",
      top: (
        <>
          {from}
          <Sentence>{`${name} wants you to sign a message`}</Sentence>
        </>
      ),
      children: (
        // What it means comes first: a message can be longer than the screen.
        <View style={{ gap: 16 }}>
          <T size={16} color="soft">
            Signing a message moves no money. Sign only what you understand.
          </T>
          <Message text={asked.text} bytes={asked.bytes} />
        </View>
      ),
      foot: <Answers {...answers} yes="Sign" />,
    };
  }

  if (asked.kind === "link") {
    return {
      tone: "plain",
      title: "Open a link",
      top: (
        <View style={{ marginTop: 6 }}>
          <T w="bold" size={17} style={{ marginBottom: 6 }}>
            {site.app?.name ?? site.host} wants to open
          </T>
          <Host>{new URL(asked.url).host}</Host>
        </View>
      ),
      children: (
        <View style={{ gap: 16 }}>
          <T selectable size={17} lh={1.35}>
            {asked.url}
          </T>
          <T size={16} color="soft">
            It opens in your phone&apos;s browser, outside ReeF.
          </T>
        </View>
      ),
      foot: <Answers {...answers} yes="Open" no="Cancel" />,
    };
  }

  const ready = asked.prepared;
  if (!ready) {
    return {
      tone: "send",
      title: "Approve",
      top: (
        <>
          {from}
          <Sentence>{`${name} wants you to approve a transaction`}</Sentence>
        </>
      ),
      children: (
        <>
          <View accessibilityLiveRegion="polite" style={{ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 14 }}>
            <T w="bold" size={17}>
              Trying it out on the network
            </T>
            <Way />
          </View>
          <Bone width="100%" height={56} radius={22} style={{ marginTop: 6 }} />
          <Bone width="100%" height={112} radius={22} style={{ marginTop: 12 }} />
        </>
      ),
      foot: <Answers {...answers} yes="Approve" ready={false} />,
    };
  }

  const real = ready.network === "mainnet";
  const count = ready.changes.length;
  return {
    tone: "send",
    title: "Approve",
    top: (
      <StepIn id="review" always>
        {from}
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 12, rowGap: 8 }}>
          <T w="bold" size={17}>
            What changes in your wallet
          </T>
          <Money real={real} />
        </View>
        {count ? (
          <View style={{ marginTop: 10, gap: count > 2 ? 8 : 4 }}>
            {ready.changes.map((c, i) => (
              <Change key={i} change={c} max={count === 1 ? 150 : count === 2 ? 110 : count < 5 ? 72 : 48} />
            ))}
          </View>
        ) : (
          <Sentence style={{ marginTop: 14 }}>No coins leave or arrive.</Sentence>
        )}
      </StepIn>
    ),
    children: (
      <StepIn id="review" always>
        <Fact label="Network fee" note={real ? undefined : "On Sui testnet"} last>
          {ready.sponsored ? `Paid by ${site.app?.name ?? "this site"}` : ready.fee ? `${ready.fee} SUI` : "None"}
        </Fact>
        <Runs steps={ready.steps} />
        <View style={{ marginTop: 12 }}>
          <Notice>
            <T size={15} lh={1.35}>
              <T w="black" size={15} lh={1.35}>
                {name} wrote this transaction, not ReeF.
              </T>
              {` What is listed here covers coins only: a transaction can also move other things you own (collectibles, positions). Approve only if you trust ${site.app ? "this app" : "this site"}.`}
            </T>
          </Notice>
        </View>
      </StepIn>
    ),
    foot: <Answers {...answers} yes="Approve" no={unsure ? "Close" : "Reject"} />,
  };
}

/** What would be signed: its words when it is words, else what it is made of. */
function Message({ text, bytes }: { text: string | null; bytes: Uint8Array }) {
  const g = useGround();
  return (
    <View accessibilityLabel="The message" style={{ borderRadius: 22, padding: 16, backgroundColor: g.field }}>
      {text !== null ? (
        <T selectable size={18} lh={1.35}>
          {text}
        </T>
      ) : (
        <>
          <T w="bold" size={17}>
            {bytes.length} bytes that aren&apos;t text:
          </T>
          <T w="mono" size={14} style={{ marginTop: 8 }}>
            {toBase64(bytes).slice(0, 120)}…
          </T>
        </>
      )}
    </View>
  );
}
