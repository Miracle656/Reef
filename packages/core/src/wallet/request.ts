/**
 * Asking to be paid: a link (and the QR code of it) that says who to pay, how
 * much, in which coin and what for. A shop types an amount, shows the code, and
 * the customer's wallet opens on a page with everything filled in.
 *
 * The link holds everything and nothing is stored: `to`, `coin`, `amount` and
 * `for` ride in the web address. Whoever opens it sees the full address and the
 * amount and still approves the payment with their own passkey, so a link can
 * ask but can never take. A link carries no name for who is asking, because
 * anyone could write any name there.
 */
import type { ActivityItem } from "./activity";
import { WalletInputError, formatAmount, formatUnits, minSendAmount, parseRecipient, toBaseUnits, type WalletCoin, type WalletConfig } from "./index";

/** The page a request opens on. */
export const PAY_PATH = "/wallet/pay";
/** How long the "what for" line may be. */
export const PAY_NOTE_MAX = 60;
/** The most a request may ask for, in whole coins: past this it is a typo or a trick. */
const PAY_MAX_WHOLE = 1_000_000n;

export interface PayRequest {
  /** the address to pay, normalized */
  to: string;
  coin: WalletCoin;
  /** base units */
  amount: bigint;
  /** what the payment is for, as the requester wrote it; null when nothing was written */
  note: string | null;
}

/**
 * A line someone typed, made safe to show to someone else: one line, no control
 * or invisible direction-changing characters, cut to `max` characters. Null
 * when nothing is left.
 */
export function tidyLine(text: string | null | undefined, max: number): string | null {
  if (!text) return null;
  const clean = text
    // control characters, and the invisible ones that reorder or hide text
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯﻿]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return clean ? Array.from(clean).slice(0, max).join("").trim() : null;
}

/** The "what for" line made safe to show, cut to {@link PAY_NOTE_MAX}. */
export const tidyNote = (text: string | null | undefined): string | null => tidyLine(text, PAY_NOTE_MAX);

/** Check an amount someone wants to ask for. Throws a sentence for the form. */
export function requestAmount(typed: string, coin: WalletCoin): bigint {
  let amount: bigint;
  try {
    amount = toBaseUnits(typed, coin.decimals);
  } catch (e) {
    throw new WalletInputError(e instanceof Error ? e.message : "Enter an amount");
  }
  if (amount <= 0n) throw new WalletInputError("Enter an amount");
  const min = minSendAmount(coin);
  if (amount < min) throw new WalletInputError(`The smallest amount you can ask for is ${formatUnits(min, coin.decimals)} ${coin.symbol}`);
  if (amount > PAY_MAX_WHOLE * 10n ** BigInt(coin.decimals)) throw new WalletInputError("That amount is too large for one request");
  return amount;
}

/** The part of the link after the `?`: `to=0x…&coin=USDC&amount=12.5&for=Blue+dress`. */
export function payRequestQuery(req: PayRequest): string {
  const q = new URLSearchParams({ to: parseRecipient(req.to), coin: req.coin.symbol, amount: formatUnits(req.amount, req.coin.decimals) });
  const note = tidyNote(req.note);
  if (note) q.set("for", note);
  return q.toString();
}

/** The whole link, for sharing and for the QR code. `origin` is the site, e.g. `https://intodreef.xyz`. */
export function payRequestUrl(origin: string, req: PayRequest): string {
  return `${origin.replace(/\/+$/, "")}${PAY_PATH}?${payRequestQuery(req)}`;
}

/**
 * Whether a link asks for one thing only. The card a chat app shows and the
 * page a person pays on read it in two places, and a link with two amounts, or
 * an order and an amount, could say $1 on the one and $900 on the other. Next.js
 * also hands its server `nxtPamount` as `amount`. No link ReeF makes does this.
 */
export function asksOnce(query: string | URLSearchParams): boolean {
  const q = typeof query === "string" ? new URLSearchParams(query) : query;
  const times = (name: string) => q.getAll(name).length;
  if (["order", "to", "coin", "amount"].some((name) => times(name) > 1)) return false;
  if (times("order") > 0 && times("to") + times("coin") + times("amount") > 0) return false;
  return ![...q.keys()].some((name) => /^nxt[PI]/i.test(name));
}

/**
 * Read a request back out of a link's query. Everything is checked again here,
 * because a link can be written by anyone: a full Sui address, a coin this
 * wallet has, an exact amount within bounds. Throws {@link WalletInputError}
 * with a sentence for the screen.
 */
export function parsePayRequest(query: string | URLSearchParams, config: WalletConfig): PayRequest {
  const q = typeof query === "string" ? new URLSearchParams(query) : query;
  let to: string;
  try {
    to = parseRecipient(q.get("to") ?? "");
  } catch {
    throw new WalletInputError("This payment link has no valid Sui address in it.");
  }
  const symbol = (q.get("coin") ?? "").trim().toUpperCase();
  const coin = config.coins.find((c) => c.symbol.toUpperCase() === symbol);
  if (!coin) throw new WalletInputError("This payment link asks for a coin this wallet doesn't hold.");
  const typed = q.get("amount") ?? "";
  // Digits and one dot only: no commas, no signs, nothing a person could misread.
  if (!/^\d{1,12}(\.\d{1,18})?$/.test(typed)) throw new WalletInputError("This payment link has no valid amount in it.");
  let amount: bigint;
  try {
    amount = requestAmount(typed, coin);
  } catch {
    throw new WalletInputError("This payment link has no valid amount in it.");
  }
  return { to, coin, amount, note: tidyNote(q.get("for")) };
}

/**
 * If a scanned QR code is a payment request link, the query to open the pay
 * page with; null otherwise. Only the query is kept: the request is read and
 * checked again by the page, on this site, whatever site the code named.
 */
export function payRequestFromScan(scanned: string, config: WalletConfig): string | null {
  const v = scanned.trim();
  if (v.length > 600 || !/^https?:\/\//i.test(v)) return null;
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    return null;
  }
  if (url.pathname.replace(/\/+$/, "") !== PAY_PATH) return null;
  try {
    return payRequestQuery(parsePayRequest(url.searchParams, config));
  } catch {
    return null;
  }
}

/** How a requested amount reads: `$12.50` for a dollar coin, `1.5 SUI` otherwise. */
export function requestAmountText(coin: WalletCoin, amount: bigint): string {
  return coin.stable ? `$${formatAmount(amount, coin.decimals, 2)}` : `${formatAmount(amount, coin.decimals, 4, 0)} ${coin.symbol}`;
}

/**
 * What the balance alone says about a request, which is quick, and that is what
 * a till needs. "paid": it has grown by exactly what was asked since the request
 * went up. "more": it has grown by more, so somebody else's money came in too,
 * and only the history can tell whether this payment is there ({@link findPayment}).
 */
export function balanceSays(before: bigint, now: bigint, amount: bigint): "paid" | "more" | null {
  const came = now - before;
  if (amount <= 0n || came < amount) return null;
  return came === amount ? "paid" : "more";
}

/**
 * The payment that answered a request, in the wallet's history: money in, of
 * exactly this coin and amount, no earlier than `since` (ms). The oldest such
 * one, so a second customer paying the same sum later isn't mistaken for it.
 */
export function findPayment(items: readonly ActivityItem[], req: Pick<PayRequest, "coin" | "amount">, since: number): ActivityItem | null {
  const hits = items.filter(
    (i) => i.kind === "in" && i.at !== null && i.at >= since && i.changes.some((c) => c.symbol === req.coin.symbol && c.amount === req.amount),
  );
  return hits.sort((a, b) => a.at! - b.at!)[0] ?? null;
}

export interface Takings {
  /** dollars received, with 6 decimals */
  total: bigint;
  /** how many payments that was */
  count: number;
}

/**
 * What came in since `since` (ms), in dollar coins, from the history given.
 * Only money received counts: a swap into dollars isn't a sale.
 */
export function takings(items: readonly ActivityItem[], coins: readonly WalletCoin[], since: number): Takings {
  const dollars = new Map(coins.filter((c) => c.stable).map((c) => [c.symbol, c.decimals]));
  let total = 0n;
  let count = 0;
  for (const i of items) {
    if (i.kind !== "in" || i.at === null || i.at < since) continue;
    let got = 0n;
    for (const c of i.changes) {
      const decimals = dollars.get(c.symbol);
      if (decimals === undefined || c.amount <= 0n) continue;
      got += decimals >= 6 ? c.amount / 10n ** BigInt(decimals - 6) : c.amount * 10n ** BigInt(6 - decimals);
    }
    if (got > 0n) {
      total += got;
      count += 1;
    }
  }
  return { total, count };
}
