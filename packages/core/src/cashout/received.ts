/**
 * What a shared "money came in" picture says, for dollars received into the
 * wallet, and the shape of the water it is drawn on. One set of rules for web
 * and phone. Pure functions, no drawing.
 */
import { formatAmount } from "../wallet/index";
import type { ActivityItem } from "../wallet/activity";
import { receiptDateTime } from "./receipt";

/** A line of history, with amounts as the web (bigint) or the phone (string) holds them. */
export type ReceivedItem = Omit<ActivityItem, "changes"> & { changes: { symbol: string; decimals: number; amount: bigint | string }[] };

const DOLLARS = ["USDC", "USDSUI"];

export interface ReceivedCard {
  /** "$1,250", and the cents apart so they can be drawn small */
  whole: string;
  cents: string;
  coin: string;
  date: string | null;
  /** the sender's `.sui` name or short address */
  from: string | null;
  /** the transaction, shortened */
  reference: string | null;
  /** the picture in words, for a screen reader */
  summary: string;
  /** the shared file's name, without "reef-" and the extension */
  fileStem: string;
}

/** The dollar this line brought in, or null if it isn't one. */
function dollarIn(item: ReceivedItem) {
  const first = item.changes[0];
  return item.kind === "in" && first && DOLLARS.includes(first.symbol) && BigInt(first.amount) > 0n ? first : null;
}

export const isReceivedDollar = (item: ReceivedItem): boolean => dollarIn(item) !== null;

export function receivedCardOf(item: ReceivedItem, opts: { senderName: string | null; hideSender: boolean }): ReceivedCard | null {
  const dollar = dollarIn(item);
  if (!dollar) return null;
  const amount = `$${formatAmount(BigInt(dollar.amount), dollar.decimals, dollar.decimals, 2)}`;
  const dot = amount.lastIndexOf(".");
  const sender = item.counterparty;
  const from = opts.hideSender || !sender ? null : (opts.senderName ?? `${sender.slice(0, 6)}…${sender.slice(-4)}`);
  return {
    whole: amount.slice(0, dot),
    cents: amount.slice(dot),
    coin: dollar.symbol,
    date: item.at === null ? null : receiptDateTime(item.at),
    from,
    // anyone can look the transaction up and read the sender there, so hiding one hides both
    reference: opts.hideSender ? null : `${item.digest.slice(0, 8)}…${item.digest.slice(-6)}`,
    summary: `${amount} ${dollar.symbol} came in${from ? ` from ${from}` : ""}`,
    fileStem: `received-${item.digest.slice(0, 8).toLowerCase()}`,
  };
}

/**
 * The water: three waves in a 540 x 320 box that is stretched across the foot
 * of a 1080 x 1350 picture, from `top` down. Far to near, each with its
 * strength. The sender is written on the nearest, in `ink`.
 */
export const TIDE = {
  box: { width: 540, height: 320 },
  top: 750,
  color: "#18c2c2",
  ink: "#04292b",
  waves: [
    ["M0 70 C90 20 170 110 270 70 S450 20 540 62 V320 H0Z", 0.28],
    ["M0 104 C100 150 180 60 290 100 S460 140 540 96 V320 H0Z", 0.55],
    ["M0 142 C90 108 190 176 290 140 S450 108 540 150 V320 H0Z", 1],
  ],
} as const;
