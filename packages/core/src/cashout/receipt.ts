/**
 * What a cash-out receipt says, worked out once for the web and the phone: the
 * slip shown when a cash-out is tapped, the picture that is shared, and the
 * line in Activity. It speaks naira and names the person paid; the dollars are
 * the small print. Pure functions, no drawing.
 */
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { formatAmount } from "../wallet/index";
import type { CashoutOrderView } from "./index";

/** The dollars Linq takes (USDC, USDSUI) both have six decimals. */
const DOLLAR_DECIMALS = 6;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type ReceiptTone = "paid" | "pending" | "failed" | "expired";

/** The big slanted stamp across the top right of the slip: where it sits and how strong it is. */
export const RECEIPT_STAMP = {
  /** centre, as a share of the slip's width */
  x: 0.705,
  /** centre, from the slip's top edge */
  top: 61,
  size: 38,
  tilt: 16,
  opacity: 0.33,
} as const;

export const RECEIPT_STAMP_COLORS: Record<"light" | "dark", Record<ReceiptTone, string>> = {
  light: { paid: "#0e8f5f", pending: "#b07800", failed: "#c93a30", expired: "#55555f" },
  dark: { paid: "#16c784", pending: "#ffd166", failed: "#ef6a60", expired: "#a7a7b2" },
};

export interface Receipt {
  tone: ReceiptTone;
  stamp: "SETTLED" | "PENDING" | "FAILED" | "EXPIRED";
  /** one line under the amount when there is something the person must know */
  note: string | null;
  /** "₦22,312.50", and the same split so the kobo can be drawn small */
  naira: string;
  nairaWhole: string;
  nairaKobo: string;
  paidLabel: "You paid" | "You sent" | "You were sending";
  /** "$15.00 USDC" */
  dollars: string;
  /** "$1 = ₦1,487.50" */
  rate: string;
  name: string;
  bank: string;
  /** "•••• 4471" */
  account: string;
  /** "13 Dec 2026, 9:14 AM" */
  date: string;
  day: string;
  /** what to quote to support */
  reference: string;
  /** how long the bank payment took, only when it was actually seen */
  took: { short: string; long: string } | null;
  /** only money that arrived can be shown off as sent */
  canShare: boolean;
}

/** `"15000.00"` -> `"₦15,000.00"`. */
export function formatNgn(amount: string): string {
  const [whole = "0", frac = "00"] = amount.split(".");
  return `₦${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${frac.padEnd(2, "0").slice(0, 2)}`;
}

/** A short, stable code for one cash-out: the start of its order id. */
export function receiptReference(orderId: string): string {
  const hex = orderId.replace(/-/g, "").toUpperCase();
  return `RF-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

/** Banks often hand names back in capitals; shout less. */
function personName(name: string): string {
  if (name !== name.toUpperCase()) return name;
  return name.toLowerCase().replace(/(^|[\s\-'])(\p{L})/gu, (_, gap: string, letter: string) => gap + letter.toUpperCase());
}

function tookBetween(from: number | null | undefined, to: number | null | undefined): Receipt["took"] {
  if (from == null || to == null || to <= from) return null;
  const seconds = Math.max(1, Math.round((to - from) / 1000));
  const [n, unit, short] =
    seconds < 60 ? ([seconds, "second", "s"] as const) : seconds < 3600 ? ([Math.round(seconds / 60), "minute", "m"] as const) : ([Math.round(seconds / 3600), "hour", "h"] as const);
  return { short: `${n}${short}`, long: `${n} ${unit}${n === 1 ? "" : "s"}` };
}

const dayOf = (at: number) => {
  const d = new Date(at);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};
const timeOf = (at: number) => {
  const d = new Date(at);
  return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${d.getHours() < 12 ? "AM" : "PM"}`;
};

/** "13 Dec 2026, 9:14 AM" */
export const receiptDateTime = (at: number) => `${dayOf(at)}, ${timeOf(at)}`;

const dollarsOf = (base: string) => `$${formatAmount(BigInt(base), DOLLAR_DECIMALS, DOLLAR_DECIMALS, 2)}`;

export function receiptOf(order: CashoutOrderView): Receipt {
  const { status } = order;
  const tone: ReceiptTone = status === "paid" ? "paid" : status === "failed" ? "failed" : status === "expired" ? "expired" : "pending";
  // "processing" means the provider has the dollars, whether or not the app's note of it got through.
  const sent = order.depositDigest !== null || status === "processing" || status === "paid" || status === "failed";
  const dollars = dollarsOf(order.amountStable);
  const note =
    status === "awaiting_deposit"
      ? "Waiting for your dollars"
      : status === "processing"
        ? "Your dollars arrived. Paying your bank."
        : status === "failed"
          ? `Your ${dollars} is coming back`
          : status === "expired"
            ? sent
              ? "Your transfer went out but wasn't matched in time. Contact support with this reference."
              : "Your dollars never left"
            : null;
  const naira = formatNgn(order.settledNgn ?? order.amountNgn);
  const dot = naira.lastIndexOf(".");
  return {
    tone,
    stamp: tone === "paid" ? "SETTLED" : tone === "failed" ? "FAILED" : tone === "expired" ? "EXPIRED" : "PENDING",
    note,
    naira,
    nairaWhole: naira.slice(0, dot),
    nairaKobo: naira.slice(dot),
    paidLabel: status === "paid" ? "You paid" : sent ? "You sent" : "You were sending",
    dollars: `${dollars} ${order.coin.toUpperCase()}`,
    rate: `$1 = ${formatNgn(Number(order.rate).toFixed(2))}`,
    name: personName(order.accountName),
    bank: order.bankName,
    account: `•••• ${order.accountNumberMasked.slice(-4)}`,
    date: receiptDateTime(order.createdAtMs),
    day: dayOf(order.createdAtMs),
    reference: receiptReference(order.id),
    took: status === "paid" ? tookBetween(order.depositAtMs, order.paidAtMs) : null,
    canShare: status === "paid",
  };
}

// ---- the shared picture ---------------------------------------------------------

export type SharePictureTone = "light" | "dark";

/**
 * The picture's colours. Both rise from the bottom in the reef colour, the
 * brand mark's; `glow` is that colour and what it passes through on the way
 * into the ground.
 */
export const SHARE_PICTURE: Record<
  SharePictureTone,
  { ground: string; glow: [string, string]; ink: string; strong: string; soft: string; rule: string; mark: string }
> = {
  dark: { ground: "#0e1116", glow: ["#18c2c2", "#0b4448"], ink: "#f3f7f8", strong: "#7cfcd8", soft: "#9fb3bd", rule: "#ffffff29", mark: "#ffffff13" },
  light: { ground: "#f6f5f1", glow: ["#18c2c2", "#b5e5e1"], ink: "#15151a", strong: "#0a6b6b", soft: "#4c5560", rule: "#15151a24", mark: "#15151a0f" },
};

export interface ShareCard {
  /** one sentence, a word at a time, so it can be wrapped and coloured */
  words: { text: string; strong: boolean }[];
  facts: [label: string, value: string][];
  /** the huge faint mark behind it all */
  mark: string;
  day: string;
  reference: string;
}

/** The picture's content, or null for a cash-out that hasn't paid: that is nothing to show anyone. */
export function shareCardOf(order: CashoutOrderView, opts: { hideMoney: boolean }): ShareCard | null {
  const r = receiptOf(order);
  if (!r.canShare) return null;
  const words: ShareCard["words"] = [];
  const say = (text: string, strong = false) => words.push(...text.split(/\s+/).filter(Boolean).map((t) => ({ text: t, strong })));
  say(r.naira, true);
  say("went to");
  say(r.name);
  if (r.took) {
    say(`at ${r.bank} in`);
    // one piece, so the number never ends a line away from its unit
    words.push({ text: `${r.took.long}.`, strong: true });
  } else {
    say(`at ${r.bank}.`);
  }
  return {
    words,
    facts: opts.hideMoney
      ? [
          ["Bank", r.bank],
          ["Account", r.account],
        ]
      : [
          ["Paid with", dollarsOf(order.amountStable)],
          ["Rate", r.rate.replace("$1 = ", "")],
          ["Account", r.account],
        ],
    mark: r.took?.short ?? "₦",
    day: r.day,
    reference: r.reference,
  };
}

// ---- kept receipts and the Activity line ---------------------------------------

/** Receipts a device keeps, by the one-time address each cash-out paid. */
export type KeptReceipts = Record<string, CashoutOrderView>;
const KEEP = 60;

/** The address an Activity row paid is what finds its receipt. */
export function receiptKey(address: string): string {
  return normalizeSuiAddress(address);
}

/** Add what the server just said to what was kept: newer replaces older, and only the latest are held. */
export function keepReceipts(kept: KeptReceipts, orders: readonly CashoutOrderView[]): KeptReceipts {
  const next: KeptReceipts = { ...kept };
  for (const order of orders) {
    const key = receiptKey(order.depositAddress);
    const old = next[key];
    if (!old || order.updatedAtMs >= old.updatedAtMs) next[key] = order;
  }
  return Object.fromEntries(
    Object.entries(next)
      .sort(([, a], [, b]) => b.createdAtMs - a.createdAtMs)
      .slice(0, KEEP),
  );
}

const ROW_STATUS: Record<ReceiptTone, string> = { paid: "Paid", pending: "Pending", failed: "Failed", expired: "Expired" };

/** A cash-out's line in Activity: who was paid and how much naira. */
export function receiptRow(order: CashoutOrderView): { title: string; sub: string; naira: string; dollars: string } {
  const r = receiptOf(order);
  return { title: `To ${r.name}`, sub: `${r.bank} ${r.account} · ${ROW_STATUS[r.tone]}`, naira: r.naira, dollars: `−${dollarsOf(order.amountStable)}` };
}
