import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, Keyboard, Linking, PixelRatio, Platform, Share, View, useWindowDimensions, type TextInput } from "react-native";
import * as Sharing from "expo-sharing";
import { captureRef } from "react-native-view-shot";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { TransactionDataBuilder } from "@mysten/sui/transactions";
import { payRequest, shop, wallet, type passkey } from "@umbra/core";
import { GLYPH } from "@umbra/ui/glyphs";
import { TONE } from "@umbra/ui/tones";
import { Days } from "@/components/days";
import { Amount, Big, BigBalance, BigTick, Bone, Choice, CoinIcon, CopyPill, Fact, Facts, Field, Glyph, Job, JobSkeleton, JobStuck, Main, Name, Notice, Pad, Pill, Quiet, Round, SIDE, Sentence, Sheet, Small, StepIn, T, Tabs, Tap, ToneLink, WIDEST, Wrong, bigCoin, useGround, useKeyboard, useRoom, useShort, useTiny } from "@/components/kit";
import { Chip } from "@/components/payments";
import { Awning, CounterSign, SIGN_TALL, Sign } from "@/components/shopfront";
import { ToWelcome } from "@/components/to-welcome";
import { Lines } from "@/components/wallet-screen";
import { useAuth } from "@/lib/auth";
import { WALLET_API_URL, walletConfig } from "@/lib/config";
import { ShopApiError, ShopChangedError, recordRefund, refundMayCome, refundWont, useMyShop, useSales, useSaveShop, type ShopDraft } from "@/lib/shop";
import { touch } from "@/lib/touch";
import { prepareTransfer, problemText, signAndRun, type PreparedTransfer } from "@/lib/wallet-actions";

const TITLE = "Shop";
type Owner = passkey.PasskeyWallet | null;
/** One side of the shop: what is on the colour, what is under it, what is pinned to the foot, and the pop-up it opens. */
type Parts = { top: ReactNode; body: ReactNode; foot: ReactNode; sheet: ReactNode };

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const errorText = (e: unknown) => (e instanceof ShopApiError ? e.message : problemText(e, "refund"));
/** What is wrong with a price. */
const priceText = (e: unknown) => problemText(e, "price").replace("ask for", "charge");
const linkTo = (handle: string) => `${WALLET_API_URL}${shop.shopPath(handle)}`;
const bare = (url: string) => url.replace(/^https?:\/\//, "");

/**
 * "Shop", on the phone: the wallet's shop. Its sales, with refunds, and the
 * page customers pay from (a name, a link and a price list), which the owner's
 * passkey signs each time it changes. The same shop as on the web wallet: both
 * talk to the same server.
 */
export default function Shop() {
  const { address, passkeyWallet } = useAuth();
  if (!address || !walletConfig) return <ToWelcome />;
  // Another wallet starts it afresh.
  return <Mine key={address} address={address} owner={passkeyWallet} />;
}

function Mine({ address, owner }: { address: string; owner: Owner }) {
  const mine = useMyShop(address);
  // There was no shop when this screen was opened, and now there is: say so once.
  const began = useRef(false);
  if (mine.data === null) began.current = true;
  const [greeted, setGreeted] = useState(false);

  if (mine.isLoading) return <JobSkeleton tone="shop" title={TITLE} />;
  if (mine.data === undefined) {
    return (
      <JobStuck tone="shop" title={TITLE} onRetry={() => void mine.refetch()}>
        {mine.error instanceof ShopApiError && mine.error.status === 503 ? "Shops aren't switched on here yet" : "Couldn't load your shop"}
      </JobStuck>
    );
  }
  if (mine.data === null) return <NewShop owner={owner} />;
  if (began.current && !greeted) return <Opened current={mine.data} onDone={() => setGreeted(true)} />;
  return <YourShop address={address} owner={owner} current={mine.data} />;
}

function NewShop({ owner }: { owner: Owner }) {
  const page = usePage(owner, null);
  return (
    <>
      <Job tone="shop" title={TITLE} step="new" held={page.busy} top={page.top} foot={page.foot}>
        {page.body}
      </Job>
      {page.sheet}
    </>
  );
}

const SIDES = [
  { value: "sales", show: "Sales" },
  { value: "page", show: "Shop page" },
] as const;

function YourShop({ address, owner, current }: { address: string; owner: Owner; current: shop.Shop }) {
  const [side, setSide] = useState<(typeof SIDES)[number]["value"]>("sales");
  // Both sides stay as they are: what was typed on the one is still there after a look at the other.
  const sales = useTakings(address, owner, current, side === "sales");
  const page = usePage(owner, current);
  const on: Parts = side === "sales" ? sales : page;
  const [pulled, setPulled] = useState(false);
  const refresh = () => {
    setPulled(true);
    void sales.refresh().finally(() => setPulled(false));
  };
  return (
    <>
      <Job
        tone="shop"
        title={TITLE}
        step="shop"
        held={page.busy}
        refreshing={pulled}
        onRefresh={side === "sales" ? refresh : undefined}
        top={
          <>
            <Tabs label="Your shop" options={SIDES} value={side} onChange={setSide} />
            <StepIn id={side} style={{ paddingTop: 22 }}>
              {on.top}
            </StepIn>
          </>
        }
        foot={on.foot}
      >
        <StepIn id={side}>{on.body}</StepIn>
      </Job>
      {on.sheet}
    </>
  );
}

// ---- the link: to open, to send, to be scanned --------------------------------------

/** The link to the shop, to open or to copy. */
function ShopLink({ handle }: { handle: string }) {
  const g = useGround();
  const url = linkTo(handle);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 26, padding: 4, paddingLeft: 18, backgroundColor: g.muted }}>
      <Tap scale={0.98} accessibilityRole="link" accessibilityLabel="Open your shop's page" onPress={() => void Linking.openURL(url)} style={{ flex: 1, height: 44, justifyContent: "center" }}>
        <T w="bold" size={15} numberOfLines={1}>
          {bare(url)}
        </T>
      </Tap>
      <CopyPill value={url} label="Copy the link to your shop" />
    </View>
  );
}

/** What an owner does with a shop all day: send its link, or hold up its code. */
function HandOut({ current }: { current: shop.Shop }) {
  const [showing, setShowing] = useState(false);
  const url = linkTo(current.handle);
  return (
    <>
      <View style={{ flexDirection: "row", gap: 10 }}>
        {/* The link alone: a message around it can stop some apps from drawing the picture. */}
        <Main icon="share" label="Share link" onPress={() => void Share.share(Platform.OS === "ios" ? { url } : { message: url }).catch(() => undefined)} style={{ flex: 1.15 }} />
        <Quiet icon="qr" label="Show code" onPress={() => setShowing(true)} style={{ flex: 1 }} />
      </View>
      <Counter current={current} open={showing} onClose={() => setShowing(false)} />
    </>
  );
}

/** The shop's code, large enough to be scanned across a counter, on the sign that can be printed. */
function Counter({ current, open, onClose }: { current: shop.Shop; open: boolean; onClose: () => void }) {
  const { height } = useWindowDimensions();
  const room = useRoom();
  const sign = useRef<View>(null);
  const [tall, setTall] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // All of it has to be on the screen at once: what the sheet's title, its line and its button leave is the sign's.
  const width = Math.floor(Math.min(room, (height * 0.92 - 236) / SIGN_TALL));

  async function share() {
    setError(null);
    setBusy(true);
    try {
      if (!(await Sharing.isAvailableAsync())) throw new ShopApiError("This phone can't share pictures.", 0, null);
      // 1080 pixels wide: Android takes pixels here, iOS takes points
      const unit = Platform.OS === "ios" ? PixelRatio.get() : 1;
      const uri = await captureRef(sign, { format: "png", result: "tmpfile", width: 1080 / unit, height: Math.round((1080 / width) * tall) / unit });
      await Sharing.shareAsync(uri, { mimeType: "image/png", UTI: "public.png" });
    } catch (e) {
      touch.wrong();
      setError(e instanceof ShopApiError ? e.message : "The sign couldn't be shared. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      tone="shop"
      title="Let them scan it"
      top={
        <View style={{ alignItems: "center", gap: 14, paddingTop: 4 }}>
          <View style={{ borderRadius: 26, overflow: "hidden" }}>
            {/* collapsable off: Android drops a plain view otherwise, and then there is nothing to photograph */}
            <View ref={sign} collapsable={false} onLayout={(e) => setTall(e.nativeEvent.layout.height)}>
              <CounterSign name={current.name} url={linkTo(current.handle)} width={width} />
            </View>
          </View>
          <T size={15} center>
            Hold it up at the counter, or share the sign and print it.
          </T>
        </View>
      }
      foot={
        <>
          {error ? <Wrong>{error}</Wrong> : null}
          <Main icon="share" label={busy ? "One moment…" : "Share the sign"} busy={busy} disabled={!tall} onPress={() => void share()} />
        </>
      }
    />
  );
}

/** A shop that has just been made: its awning comes down, and its link is ready to hand out. */
function Opened({ current, onDone }: { current: shop.Shop; onDone: () => void }) {
  const { width } = useWindowDimensions();
  // On a short phone the name gives way, so that the link is still above the buttons.
  const tall = useShort() ? 54 : 74;
  useEffect(() => touch.done(), []);
  return (
    <Job
      tone="shop"
      title={TITLE}
      step="opened"
      right={<Pill label="My sales" onPress={onDone} />}
      top={
        <View style={{ flexGrow: 1 }}>
          <Awning dark open width={Math.min(width, WIDEST)} style={{ marginHorizontal: -SIDE }} />
          <View accessibilityLiveRegion="polite" style={{ flexGrow: 1, justifyContent: "flex-end", paddingTop: 24, paddingBottom: 10 }}>
            <Sign text={`${current.name} is open`} tall={tall} max={150} />
            <T size={17} lh={1.35} style={{ marginTop: 16, marginBottom: 20 }}>
              Your page is live. Send the link to your customers, or let them scan it at the counter. What they pay lands in this wallet.
            </T>
            <ShopLink handle={current.handle} />
          </View>
        </View>
      }
      foot={<HandOut current={current} />}
    />
  );
}

// ---- the shop page: name, link, price list -------------------------------------------

type Row = { id: string; name: string; price: string };
const rowsOf = (s: shop.Shop | null): Row[] => {
  const coin = walletConfig!.coins.find((c) => c.symbol === s?.coin) ?? walletConfig!.coins[0]!;
  return (s?.items ?? []).map((i) => ({ id: i.id, name: i.name, price: wallet.formatUnits(i.price, coin.decimals) }));
};

/** The page customers pay from, as its owner writes it. `current` is the shop as it is saved, or null for a new one. */
function usePage(owner: Owner, current: shop.Shop | null): Parts & { busy: boolean } {
  const save = useSaveShop();
  const room = useRoom();
  const g = useGround();
  const linkField = useRef<TextInput>(null);
  const aboutField = useRef<TextInput>(null);
  const config = walletConfig!;
  const dollars = config.coins.filter((c) => c.stable);
  const [name, setName] = useState(current?.name ?? "");
  const [handle, setHandle] = useState(current?.handle ?? "");
  /** until the link is typed by hand, it follows the name */
  const [handleTyped, setHandleTyped] = useState(Boolean(current));
  const [about, setAbout] = useState(current?.about ?? "");
  const [symbol, setSymbol] = useState(current?.coin ?? dollars[0]?.symbol ?? config.coins[0]?.symbol ?? "");
  const coin = config.coins.find((c) => c.symbol === symbol) ?? config.coins[0]!;
  const [rows, setRows] = useState<Row[]>(() => rowsOf(current));
  /** the item being written; `n` makes each opening a new sheet */
  const [item, setItem] = useState<{ row: Row; fresh: boolean; n: number } | null>(null);
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  /** the shop these fields were filled from: read again meanwhile, it may be newer than what stands here */
  const from = useRef(current);
  /** Write what is saved into the form. */
  const follow = (s: shop.Shop) => {
    from.current = s;
    setName(s.name);
    setHandle(s.handle);
    setHandleTyped(true);
    setAbout(s.about);
    setSymbol(s.coin);
    setRows(rowsOf(s));
  };
  /** something is being written here that isn't saved */
  const edited = useRef(false);

  // Changed on another of the owner's devices: this form follows, or saving it would put the old page back.
  const read = useRef(current?.updatedAtMs);
  useEffect(() => {
    if (!current || read.current === current.updatedAtMs) return;
    read.current = current.updatedAtMs;
    if (!edited.current) follow(current);
  }, [current]);

  const shownHandle = handleTyped ? handle : shop.suggestHandle(name);
  const changed = () => {
    edited.current = true;
    setError(null);
    setSaved(false);
  };
  const write = (row: Row, fresh: boolean) => {
    Keyboard.dismiss();
    setItem((was) => ({ row, fresh, n: (was?.n ?? 0) + 1 }));
    setWriting(true);
  };
  const remove = (id: string) => {
    setRows((all) => all.filter((x) => x.id !== id));
    changed();
  };
  const priceOf = (price: string) => {
    try {
      return payRequest.requestAmountText(coin, payRequest.requestAmount(price, coin));
    } catch {
      return price || "No price yet";
    }
  };

  async function submit() {
    if (!owner) return;
    setError(null);
    const items: shop.ShopItem[] = [];
    for (const l of rows) {
      if (!l.name.trim() && !l.price.trim()) continue; // an empty row
      if (!l.name.trim()) return setError("Every item needs a name.");
      try {
        items.push({ id: l.id, name: l.name, price: payRequest.requestAmount(l.price, coin) });
      } catch (e) {
        return setError(`${l.name.trim()}: ${priceText(e)}`);
      }
    }
    const draft: ShopDraft = { handle: shownHandle, name, about, coin: coin.symbol, items };
    setBusy(true);
    try {
      from.current = await save(owner, draft, from.current);
      edited.current = false;
      if (current) touch.done();
      setSaved(true);
    } catch (e) {
      touch.wrong();
      setError(errorText(e));
      if (e instanceof ShopChangedError && e.now) {
        edited.current = false;
        follow(e.now);
      }
    } finally {
      setBusy(false);
    }
  }

  const saying = about.trim() || (current || name.trim() ? null : "A page with your name and prices. Customers pick what they want and pay you in dollars, straight into this wallet.");
  return {
    busy,
    top: (
      <>
        {/* The sign their customers see, as it is being written. */}
        <Sign text={name.trim() || (current ? "Your shop name" : "Sell from your wallet")} tall={52} faint={Boolean(current) && !name.trim()} steady={Boolean(current) || Boolean(name.trim())} />
        <T size={17} lh={1.35} style={{ marginTop: 14, opacity: saying ? 1 : 0.6 }}>
          {saying ?? "A line about what you sell"}
        </T>
        {current ? (
          <View style={{ marginTop: 18 }}>
            <ShopLink handle={current.handle} />
          </View>
        ) : (
          <Facts style={{ marginTop: 18 }}>
            <Small label="Fee on dollars">$0</Small>
            <Small label="To be paid">~2 seconds</Small>
            <Small label="To refund">1 tap</Small>
          </Facts>
        )}
      </>
    ),
    body: (
      <>
        <Name>Shop name</Name>
        <Field
          next={linkField}
          accessibilityLabel="Shop name"
          value={name}
          maxLength={shop.SHOP_NAME_MAX}
          autoCapitalize="words"
          autoComplete="off"
          placeholder="Ada's Fashion"
          onChangeText={(v) => {
            setName(v);
            changed();
          }}
        />

        <Name style={{ marginTop: 20 }}>Shop link</Name>
        <Field
          ref={linkField}
          next={aboutField}
          accessibilityLabel="Shop link"
          value={shownHandle}
          maxLength={30}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          placeholder="adas-fashion"
          onChangeText={(v) => {
            setHandle(v.toLowerCase().replace(/[^a-z0-9-]/g, ""));
            setHandleTyped(true);
            changed();
          }}
        />
        <T size={15} color="soft" numberOfLines={1} style={{ marginTop: 8 }}>
          {`${bare(WALLET_API_URL)}/shop/`}
          <T w={shownHandle ? "bold" : "medium"} size={15} color={shownHandle ? "ink" : "faint"}>
            {shownHandle || "adas-fashion"}
          </T>
        </T>

        <Name aside="Optional" style={{ marginTop: 20 }}>
          About
        </Name>
        <Field
          ref={aboutField}
          accessibilityLabel="About"
          value={about}
          maxLength={shop.SHOP_ABOUT_MAX}
          autoComplete="off"
          returnKeyType="done"
          placeholder="Dresses, made in Lagos"
          onChangeText={(v) => {
            setAbout(v);
            changed();
          }}
        />

        {dollars.length > 1 ? (
          <>
            <Name style={{ marginTop: 20 }}>Get paid in</Name>
            <Choice
              label="Coin"
              value={coin.symbol}
              options={dollars.map((c) => ({ value: c.symbol, show: c.symbol, icon: <CoinIcon symbol={c.symbol} size={26} ring={c.symbol === coin.symbol ? g.ink : g.muted} /> }))}
              onChange={(v) => {
                setSymbol(v);
                changed();
              }}
            />
          </>
        ) : null}

        <Name aside={rows.length ? `${rows.length} ${rows.length === 1 ? "item" : "items"}` : undefined} style={{ marginTop: 28 }}>
          Price list
        </Name>
        <View style={{ borderTopLeftRadius: 22, borderTopRightRadius: 22, overflow: "hidden" }}>
          <Awning width={room} />
        </View>
        <View style={{ gap: 10, marginTop: 10 }}>
          {rows.map((r) => (
            <Goods key={r.id} name={r.name} price={priceOf(r.price)} onOpen={() => write(r, false)} onRemove={() => remove(r.id)} />
          ))}
          {rows.length < shop.SHOP_MAX_ITEMS ? (
            <Tap scale={0.985} accessibilityLabel="Add an item" onPress={() => write({ id: shop.randomId(4), name: "", price: "" }, true)} style={{ minHeight: 72, borderRadius: 22, paddingVertical: 12, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: g.muted }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: g.ink }}>
                <Glyph name="plus" size={21} width={2.8} color={g.onInk} />
              </View>
              <View style={{ flex: 1 }}>
                <T w="black" size={17} track={-0.02} lh={1.2}>
                  {rows.length ? "Add another item" : "Add your first item"}
                </T>
                {rows.length ? null : (
                  <T size={14.5} color="soft" lh={1.3} style={{ marginTop: 2 }}>
                    Or leave the list empty and customers type any amount.
                  </T>
                )}
              </View>
            </Tap>
          ) : null}
        </View>
        <T size={14.5} color="soft" style={{ marginTop: 18 }}>
          Your passkey signs the page, so only you can change it.
        </T>
      </>
    ),
    foot: (
      <>
        {owner ? null : (
          <T w="bold" size={15}>
            Preview only: open your wallet with its passkey to save.
          </T>
        )}
        {/* Beside the button, not the field: the keyboard would hide it there. */}
        {current && shownHandle !== current.handle ? <Notice>Your old link stops being yours, and anybody can take it.</Notice> : null}
        {error ? <Wrong>{error}</Wrong> : null}
        {saved && current ? (
          <View accessibilityLiveRegion="polite">
            <ToneLink tone="safe" icon="check" line={bare(linkTo(current.handle))} out onPress={() => void Linking.openURL(linkTo(current.handle))}>
              Saved. Your shop is live
            </ToneLink>
          </View>
        ) : null}
        <Main label={busy ? "Saving…" : current ? "Save changes" : "Open my shop"} busy={busy} disabled={!owner || Array.from(name.trim()).length < 2 || shownHandle.length < 3} onPress={() => void submit()} />
      </>
    ),
    sheet: item ? (
      <Item
        key={item.n}
        coin={coin}
        first={item.row}
        fresh={item.fresh}
        open={writing}
        onClose={() => setWriting(false)}
        onDone={(row) => {
          setRows((all) => (all.some((x) => x.id === row.id) ? all.map((x) => (x.id === row.id ? row : x)) : [...all, row]));
          setWriting(false);
          changed();
        }}
        onRemove={() => {
          remove(item.row.id);
          setWriting(false);
        }}
      />
    ) : null,
  };
}

/** One thing on the price list, as its owner sees it: a tap opens it. */
function Goods({ name, price, onOpen, onRemove }: { name: string; price: string; onOpen: () => void; onRemove: () => void }) {
  const g = useGround();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 22, paddingRight: 10, backgroundColor: g.field }}>
      <Tap scale={0.985} accessibilityLabel={`${name}, ${price}. Change it`} onPress={onOpen} style={{ flex: 1, minHeight: 74, justifyContent: "center", paddingVertical: 12, paddingLeft: 18 }}>
        <T w="black" size={18.5} track={-0.025} lh={1.15}>
          {name}
        </T>
        <T w="bold" size={16.5} lh={1.25} style={{ marginTop: 2 }}>
          {price}
        </T>
      </Tap>
      <Round icon="close" label={`Remove ${name}`} onPress={onRemove} />
    </View>
  );
}

/** A thing to sell: what it costs, as large as a payment, and what it is called. */
function Item({ coin, first, fresh, open, onClose, onDone, onRemove }: { coin: wallet.WalletCoin; first: Row; fresh: boolean; open: boolean; onClose: () => void; onDone: (row: Row) => void; onRemove: () => void }) {
  const typing = useKeyboard();
  const field = useRef<TextInput>(null);
  const [name, setName] = useState(first.name);
  const [price, setPrice] = useState(first.price);
  const [error, setError] = useState<string | null>(null);
  // A new one is named first, once the sheet has come up.
  useEffect(() => {
    if (!fresh) return;
    const timer = setTimeout(() => field.current?.focus(), 420);
    return () => clearTimeout(timer);
  }, [fresh]);
  const done = () => {
    try {
      if (!name.trim()) throw new wallet.WalletInputError("Every item needs a name.");
      if (!Number(price)) throw new wallet.WalletInputError("Every item needs a price.");
      payRequest.requestAmount(price, coin);
      onDone({ id: first.id, name, price });
    } catch (e) {
      touch.wrong();
      setError(priceText(e));
    }
  };
  // Its name first, then what it costs: the pad comes up when the keyboard goes.
  const next = typing && !price;
  // All of it on the screen at once, over the pad or the keyboard: on a shorter phone the amount gives way, then the words above things.
  const { height } = useWindowDimensions();
  const tiny = useTiny();
  return (
    <Sheet
      open={open}
      onClose={onClose}
      tone="shop"
      title={fresh ? "Add an item" : "Change this item"}
      top={
        typing && height < 860 ? null : (
          <>
            {height < 800 ? null : (
              <T w="bold" size={17} style={{ marginTop: 4 }}>
                Price
              </T>
            )}
            <Amount label="Price" value={price} prefix={coin.stable ? "$" : ""} suffix={coin.stable ? "" : coin.symbol} max={tiny ? 90 : Math.min(150, Math.round(height * 0.16))} active={!typing} />
          </>
        )
      }
      foot={
        <>
          {error ? <Wrong>{error}</Wrong> : null}
          {typing ? null : (
            <Pad
              value={price}
              decimals={coin.decimals > 6 ? 9 : coin.decimals}
              onValue={(v) => {
                setPrice(v);
                setError(null);
              }}
            />
          )}
          <View style={{ flexDirection: "row", gap: 10 }}>
            {fresh ? null : <Quiet danger label="Remove" onPress={onRemove} style={{ flex: 1 }} />}
            <Main label={next ? "Next" : fresh ? "Add it" : "Done"} disabled={!name.trim() && !price} onPress={next ? Keyboard.dismiss : done} style={{ flex: 1.6 }} />
          </View>
        </>
      }
    >
      {tiny && !typing ? null : <Name>What it is</Name>}
      <Field
        ref={field}
        accessibilityLabel="Name of the item"
        value={name}
        maxLength={shop.SHOP_ITEM_NAME_MAX}
        autoComplete="off"
        returnKeyType="done"
        placeholder="Blue dress"
        onChangeText={(v) => {
          setName(v);
          setError(null);
        }}
      />
    </Sheet>
  );
}

// ---- sales, and refunds ---------------------------------------------------------------

/** What the shop took, today and in the last seven days, and every sale under its day. Asked for only while it is `shown`. */
function useTakings(address: string, owner: Owner, current: shop.Shop, shown: boolean): Parts & { refresh: () => Promise<unknown> } {
  const router = useRouter();
  const config = walletConfig!;
  const sales = useSales(shown ? current : null);
  const save = useSaveShop();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** the sale that is open; `n` makes each opening a new sheet */
  const [chosen, setChosen] = useState<{ order: shop.ShopOrder; n: number } | null>(null);
  const [open, setOpen] = useState(false);
  const orders = sales.data;
  const refresh = () => sales.refetch();

  if (!orders) {
    const name = <Sign text={current.name} tall={52} />;
    if (sales.isLoading) {
      return {
        refresh,
        sheet: null,
        top: (
          <>
            <T w="bold" size={17} numberOfLines={1}>{`${current.name}, today`}</T>
            <Bone width="62%" height={122} radius={30} style={{ marginTop: 10 }} />
            <Bone width={110} height={16} radius={8} style={{ marginTop: 14, marginBottom: 6 }} />
          </>
        ),
        body: <Lines rows={5} />,
        foot: <HandOut current={current} />,
      };
    }
    if (sales.isError) {
      return {
        refresh,
        sheet: null,
        top: name,
        body: (
          <>
            <T w="black" size={26} track={-0.04}>
              Couldn&apos;t load your sales
            </T>
            <T size={16} color="soft" style={{ marginTop: 8 }}>
              Your shop is still open, and what customers pay still lands in this wallet.
            </T>
            <Quiet label={sales.isFetching ? "Trying…" : "Try again"} disabled={sales.isFetching} onPress={() => void refresh()} style={{ marginTop: 18 }} />
          </>
        ),
        foot: <HandOut current={current} />,
      };
    }
    // The shop was made on another device: this one has no key to its sales yet.
    return {
      refresh,
      sheet: null,
      top: name,
      body: (
        <>
          <T w="black" size={26} track={-0.04}>
            This phone can&apos;t see your sales yet
          </T>
          <T size={16} color="soft" style={{ marginTop: 8 }}>
            Your sales say who bought what, so each device needs your say-so to read them.
          </T>
        </>
      ),
      foot: (
        <>
          {error ? <Wrong>{error}</Wrong> : null}
          <Main
            label="Show my sales on this phone"
            busy={busy}
            disabled={!owner}
            onPress={async () => {
              if (!owner) return;
              setError(null);
              setBusy(true);
              try {
                await save(owner, { handle: current.handle, name: current.name, about: current.about, coin: current.coin, items: current.items }, current);
              } catch (e) {
                touch.wrong();
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
          />
        </>
      ),
    };
  }

  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  // Dollars only, and what was refunded isn't takings.
  const dollarsOf = (o: shop.ShopOrder) => (config.coins.find((c) => c.symbol === o.coin)?.stable ? o.amount - (o.refundAmount ?? 0n) : 0n);
  const paid = orders.filter((o) => o.status === "paid");
  const today = paid.filter((o) => (o.paidAtMs ?? 0) >= midnight.getTime());
  const todayTotal = today.reduce((n, o) => n + dollarsOf(o), 0n);
  // The last seven days, today last. A very busy shop's list may not reach back that far: then there is no week to draw.
  const starts = Array.from({ length: 8 }, (_, i) => {
    const d = new Date(midnight);
    d.setDate(d.getDate() - 6 + i);
    return d.getTime();
  });
  const reach = orders.length < shop.SALES_SHOWN || (orders[orders.length - 1]?.paidAtMs ?? 0) < starts[0]!;
  const week = starts.slice(0, 7).map((from, i) => ({ from, total: paid.filter((o) => (o.paidAtMs ?? 0) >= from && (o.paidAtMs ?? 0) < starts[i + 1]!).reduce((n, o) => n + dollarsOf(o), 0n) }));

  return {
    refresh,
    top: (
      <>
        <T w="bold" size={17} numberOfLines={1}>{`${current.name}, today`}</T>
        <BigBalance text={wallet.formatAmount(todayTotal, 6)} max={190} />
        <T w="bold" size={17} style={{ marginTop: 4 }}>
          {today.length === 0 ? "No sales yet today" : `${today.length}${reach || today.length < orders.length ? "" : " or more"} ${today.length === 1 ? "sale" : "sales"}`}
        </T>
        {reach && week.some((d) => d.total > 0n) ? <Week days={week} /> : null}
      </>
    ),
    body:
      orders.length === 0 ? (
        <>
          <T w="black" size={28} track={-0.04} lh={1.12}>
            Your first sale shows up here
          </T>
          <T size={16} color="soft" style={{ marginTop: 8, marginBottom: 20 }}>
            Send customers the link to your shop, or let them scan its code. Each sale is listed as it is paid.
          </T>
          <ToneLink tone="receive" icon="scan" line="Receive, then Request an amount" onPress={() => router.push("/receive" as never)}>
            Charge someone at the counter
          </ToneLink>
        </>
      ) : (
        <Days items={orders} at={(o) => o.paidAtMs} id={(o) => o.id} many={["sale", "sales"]}>
          {(o, time) => (
            <SaleRow
              order={o}
              time={time}
              onOpen={() => {
                setChosen((was) => ({ order: o, n: (was?.n ?? 0) + 1 }));
                setOpen(true);
              }}
            />
          )}
        </Days>
      ),
    foot: <HandOut current={current} />,
    sheet: chosen ? <Sale key={chosen.n} order={orders.find((o) => o.id === chosen.order.id) ?? chosen.order} open={open} onClose={() => setOpen(false)} address={address} owner={owner} /> : null,
  };
}

/** What came in on each of the last seven days, as bars. */
function Week({ days }: { days: { from: number; total: bigint }[] }) {
  const tallest = useShort() ? 62 : 84;
  const most = days.reduce((m, d) => (d.total > m ? d.total : m), 1n);
  const text = (v: bigint) => {
    const n = Number(v) / 1e6;
    return n >= 10_000 ? `$${Math.round(n / 1000)}k` : n >= 100 ? `$${Math.round(n).toLocaleString("en-US")}` : `$${n.toFixed(n % 1 ? 2 : 0)}`;
  };
  const named = days.map((d, i) => ({ ...d, day: i === days.length - 1 ? "Today" : new Date(d.from).toLocaleDateString(undefined, { weekday: "short" }) }));
  return (
    <View accessible accessibilityLabel={`The last seven days. ${named.map((d) => `${d.day}, ${d.total > 0n ? text(d.total) : "nothing"}`).join(". ")}`} style={{ flexDirection: "row", alignItems: "flex-end", gap: 6, marginTop: 18 }}>
      {named.map((d, i) => (
        <View key={d.from} style={{ flex: 1 }}>
          {d.total > 0n ? (
            <T w="bold" size={12.5} lh={1.2} center numberOfLines={1} maxFontSizeMultiplier={1}>
              {text(d.total)}
            </T>
          ) : null}
          <Bar height={Math.max(10, Math.round((Number(d.total) / Number(most)) * tallest))} now={i === named.length - 1} delay={i * 45} />
          <T size={12.5} lh={1.2} center numberOfLines={1} maxFontSizeMultiplier={1}>
            {d.day}
          </T>
        </View>
      ))}
    </View>
  );
}

function Bar({ height, now, delay }: { height: number; now: boolean; delay: number }) {
  const g = useGround();
  const up = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const rise = Animated.timing(up, { toValue: 1, duration: 600, delay, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true });
    rise.start();
    return () => rise.stop();
  }, [delay, up]);
  return <Animated.View style={{ height, marginVertical: 6, borderRadius: Math.min(12, height / 2), backgroundColor: now ? g.ink : g.border, transformOrigin: "50% 100%", transform: [{ scaleY: up }] }} />;
}

/** The arrow of something that was given back. */
const BACK = "M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11";

const titleOf = (o: shop.ShopOrder) => (o.lines.length ? o.lines.map((l) => `${l.qty} × ${l.name}`).join(", ") : (o.note ?? "Payment"));
const coinOf = (o: shop.ShopOrder) => walletConfig!.coins.find((c) => c.symbol === o.coin);

function SaleRow({ order: o, time, onOpen }: { order: shop.ShopOrder; time: string; onOpen: () => void }) {
  const coin = coinOf(o);
  const back = o.status === "refunded";
  const amount = coin ? payRequest.requestAmountText(coin, o.amount) : o.amount.toString();
  const under = [o.payer ? short(o.payer) : "", time].filter(Boolean).join(" · ");
  return (
    <Tap scale={0.98} disabled={!coin} onPress={onOpen} accessibilityLabel={`${titleOf(o)}. ${amount}${back ? ", refunded" : ""}. ${under}`} style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10, paddingHorizontal: 4 }}>
      <Chip paint={back ? TONE.plain : TONE.shop} d={back ? BACK : GLYPH.shop} />
      <View style={{ flex: 1 }}>
        <T w="black" size={17} track={-0.02} lh={1.2} numberOfLines={1}>
          {titleOf(o)}
        </T>
        <T size={14} color="soft" numberOfLines={1}>
          {under}
        </T>
      </View>
      <View style={{ alignItems: "flex-end" }}>
        <T w="black" size={17} track={-0.025} lh={1.2} color={back ? "soft" : "ink"} style={back ? { textDecorationLine: "line-through" } : undefined}>
          {amount}
        </T>
        {back ? (
          <T size={14} color="soft">
            Refunded
          </T>
        ) : null}
      </View>
    </Tap>
  );
}

/** One sale: what was bought, by whom, and the way to give the money back. */
function Sale({ order, open, onClose, address, owner }: { order: shop.ShopOrder; open: boolean; onClose: () => void; address: string; owner: Owner }) {
  const qc = useQueryClient();
  const config = walletConfig!;
  const [prepared, setPrepared] = useState<PreparedTransfer | null>(null);
  const [busy, setBusy] = useState<"checking" | "sending" | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** the money went back just now, and whether the shop's list says so yet */
  const [done, setDone] = useState<{ digest: string; listed: boolean } | null>(null);
  const coin = coinOf(order);
  if (!coin) return null;
  const amount = payRequest.requestAmountText(coin, order.amount);
  const big = <Big {...bigCoin(coin.stable, coin.symbol, wallet.formatAmount(order.amount, coin.decimals, coin.decimals))} max={150} style={{ marginTop: 2 }} />;
  const chain = (digest: string) => () => void Linking.openURL(wallet.explorerTxUrl(config.network, digest));

  async function start() {
    setError(null);
    setBusy("checking");
    try {
      setPrepared(await prepareTransfer(address, coin!, order.amount, order.payer!));
    } catch (e) {
      touch.wrong();
      setError(problemText(e, "refund"));
    } finally {
      setBusy(null);
    }
  }

  async function confirm(p: PreparedTransfer) {
    if (!owner) return;
    setError(null);
    setBusy("sending");
    const coming = TransactionDataBuilder.getDigestFromBytes(p.bytes);
    try {
      await refundMayCome(order.id, coming);
      const { digest } = await signAndRun(owner, p.bytes, "send", "The refund failed on the network. Nothing was sent.", `refund:${order.id}`);
      void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
      void qc.invalidateQueries({ queryKey: ["wallet-activity"] });
      // The money is back with the customer. Now the list.
      const listed = await recordRefund(order.id, digest);
      touch.done();
      setPrepared(null);
      setDone({ digest, listed });
      await qc.invalidateQueries({ queryKey: ["shop", "sales"] });
    } catch (e) {
      if (!wallet.mayArrive(p.bytes)) await refundWont(order.id, coming);
      touch.wrong();
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  if (done) {
    return (
      <Sheet
        open={open}
        onClose={onClose}
        tone="shop"
        title="Refund"
        top={
          <StepIn id="refunded" always>
            <View accessibilityLiveRegion="polite" style={{ paddingTop: 26 }}>
              <BigTick size={104} />
              <Sentence size={50} style={{ marginTop: 26 }}>{`${amount} sent back`}</Sentence>
              <T size={17} style={{ marginTop: 12 }}>
                To{" "}
                <T w="mono" size={15}>
                  {short(order.payer!)}
                </T>
                .{done.listed ? "" : " Your list will catch up shortly."}
              </T>
            </View>
          </StepIn>
        }
        foot={
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Main label="Done" onPress={onClose} style={{ flex: 1.3 }} />
            <Quiet label="View refund" onPress={chain(done.digest)} style={{ flex: 1 }} />
          </View>
        }
      />
    );
  }

  if (prepared) {
    return (
      <Sheet
        open={open}
        onClose={onClose}
        tone="shop"
        title="Refund this sale?"
        held={busy === "sending"}
        top={
          <StepIn id="refund" always>
            <T w="bold" size={17}>
              You send back
            </T>
            {big}
            <T w="bold" size={17} style={{ marginTop: 8 }}>
              to{" "}
              <T w="mono" size={15.5}>
                {short(order.payer!)}
              </T>
            </T>
          </StepIn>
        }
        foot={
          <>
            {owner ? null : (
              <T w="bold" size={15}>
                Preview only: open your wallet with its passkey to refund.
              </T>
            )}
            {error ? <Wrong>{error}</Wrong> : null}
            <Main label={busy ? "Refunding…" : `Refund ${amount}`} busy={busy !== null} disabled={!owner} onPress={() => void confirm(prepared)} />
            <Quiet
              label="Keep the sale"
              disabled={busy !== null}
              onPress={() => {
                setError(null);
                setPrepared(null);
              }}
            />
          </>
        }
      >
        <T size={16}>It comes out of this wallet and can&apos;t be undone.</T>
        <T size={15} color="soft" style={{ marginTop: 6 }}>
          Paid from an exchange? This goes to the exchange, not to the customer. Ask for their own address and use Send instead.
        </T>
        <Fact label="Network fee" last>
          {prepared.fee > 0n ? `${wallet.formatAmount(prepared.fee, 9, 6)} SUI` : "None"}
        </Fact>
      </Sheet>
    );
  }

  const back = order.status === "refunded";
  const links = [
    { label: "View receipt", digest: order.payDigest },
    { label: "View refund", digest: order.refundDigest },
  ];
  return (
    <Sheet
      open={open}
      onClose={onClose}
      tone="shop"
      title={back ? "Refunded sale" : "Sale"}
      top={
        <>
          <T w="bold" size={17}>
            {back ? "Paid, then sent back" : "Paid to you"}
          </T>
          {big}
          <T w="bold" size={17} style={{ marginTop: 8 }}>
            {order.paidAtMs ? new Date(order.paidAtMs).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""}
          </T>
        </>
      }
      foot={
        <>
          {error ? <Wrong>{error}</Wrong> : null}
          <View style={{ flexDirection: "row", gap: 10 }}>
            {links.map((l) => (l.digest ? <Quiet key={l.label} label={l.label} onPress={chain(l.digest)} style={{ flex: 1 }} /> : null))}
            {!back && order.payer ? <Quiet label={busy ? "Checking…" : "Refund it"} disabled={busy !== null || !owner} onPress={() => void start()} style={{ flex: 1 }} /> : null}
          </View>
        </>
      }
    >
      {order.lines.map((l, i) => (
        <Fact key={i} label={`${l.qty} × ${l.name}`}>
          {payRequest.requestAmountText(coin, l.price * BigInt(l.qty))}
        </Fact>
      ))}
      {order.note ? <Fact label="Note">{order.note}</Fact> : null}
      <Fact label="From" last>
        {order.payer ? (
          <T w="mono" size={15}>
            {short(order.payer)}
          </T>
        ) : (
          "Not one clear address"
        )}
      </Fact>
      {!back && !order.payer ? (
        <T size={15} color="soft" style={{ marginTop: 8 }}>
          This payment didn&apos;t come from one clear address, so it can&apos;t be refunded from here.
        </T>
      ) : null}
    </Sheet>
  );
}
