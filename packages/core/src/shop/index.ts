/**
 * A shop in the wallet: a page with a name and a price list, orders that are
 * kept, and a list of sales. This is the half every app can load: the shapes,
 * the limits and the exact bytes a wallet signs. The rules that need storage
 * and the chain are in `./service` (server-only).
 *
 * How it stays honest without holding anyone's money or keys:
 *  - A shop is a document its owner's wallet signed. Nothing else can change it.
 *  - An order is paid when the chain shows a payment of exactly its amount to
 *    the shop's address, and one payment settles one order, never two.
 *  - A refund is the shop sending the money back; the chain shows that too.
 *  - The server never moves money. It keeps the list.
 */
import { z } from "zod";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { posesAsReef } from "../names";

/** How old a signed shop document may be when it arrives. */
export const SHOP_FRESH_MS = 10 * 60_000;
export const SHOP_NAME_MAX = 40;
export const SHOP_ABOUT_MAX = 160;
export const SHOP_ITEM_NAME_MAX = 60;
export const SHOP_MAX_ITEMS = 60;
/** Devices that may read a shop's sales at one time. */
export const SHOP_MAX_READERS = 5;
/** How many different things, and how many of one thing, an order may hold. */
export const ORDER_MAX_LINES = 30;
export const ORDER_MAX_QTY = 99;
export const ORDER_NOTE_MAX = 60;
/** The newest sales a shop is shown; older ones are kept. */
export const SALES_SHOWN = 200;
/** An order nobody paid stops being payable after this long. */
export const ORDER_OPEN_MS = 7 * 24 * 3600_000;

/** Names nobody may take: they read as ReeF itself, or as a page of the site. */
export const RESERVED_HANDLES: readonly string[] = ["reef", "reefwallet", "intodreef", "admin", "support", "help", "official", "team", "security", "api", "wallet", "shop", "pay", "sui", "mysten", "mystenlabs", "usdc", "circle"];

/** One line of text: no control or invisible direction-changing characters, runs of space made one. */
export function tidyLine(text: string): string {
  return text
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯﻿]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const line = (max: number, min = 0) =>
  z
    .string()
    .max(max * 4)
    .transform(tidyLine)
    .refine((s) => Array.from(s).length >= min && Array.from(s).length <= max, { message: `must be ${min} to ${max} characters` });

const Owner = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/)
  .transform((a) => normalizeSuiAddress(a));
const Timestamp = z.number().int().positive();
/** base units, as digits: JSON has no 64-bit integer */
const Units = z.string().regex(/^[1-9]\d{0,17}$/);

/** The shop's web name: `intodreef.xyz/shop/<handle>`. Lowercase letters, digits and single dashes, 3 to 30. What may be read; what a shop can't be called from now on is in {@link notYours}. */
export const HandleSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .min(3)
  .max(30)
  .refine((h) => !RESERVED_HANDLES.includes(h.replace(/-/g, "")), { message: "that name is reserved" });

export const ShopItemSchema = z.object({
  /** stays the same when the item is renamed or repriced */
  id: z.string().regex(/^[a-z0-9]{4,16}$/),
  name: line(SHOP_ITEM_NAME_MAX, 1),
  /** in the shop's coin */
  price: Units,
});
export type ShopItemWire = z.infer<typeof ShopItemSchema>;

export const ShopMessageSchema = z.object({
  owner: Owner,
  handle: HandleSchema,
  name: line(SHOP_NAME_MAX, 2),
  about: line(SHOP_ABOUT_MAX),
  /** the coin every price is in, by its symbol */
  coin: z.string().regex(/^[A-Z0-9]{2,10}$/),
  items: z
    .array(ShopItemSchema)
    .max(SHOP_MAX_ITEMS)
    .refine((items) => new Set(items.map((i) => i.id)).size === items.length, { message: "two items share an id" }),
  /** SHA-256 (hex) of each device's sales key: holding a key lets a device read the sales */
  readers: z.array(z.string().regex(/^[0-9a-f]{64}$/)).max(SHOP_MAX_READERS),
  timestamp: Timestamp,
});
export type ShopMessage = z.infer<typeof ShopMessageSchema>;

export const SignedShopSchema = z.object({
  message: ShopMessageSchema,
  /** base64 personal-message signature by `message.owner` over {@link canonicalShopBytes} */
  signature: z.string().min(1).max(4096),
  /** `updatedAtMs` of the shop this was written over, null when there was none. Apps from before 2026-12-27 don't say. */
  base: z.number().int().nullable().optional(),
});

/**
 * The exact bytes the wallet signs: a fixed tag and a JSON array with every
 * field in a fixed order, so one signature can't be read as anything else.
 */
export function canonicalShopBytes(m: ShopMessage): Uint8Array {
  const fields = [m.owner, m.handle, m.name, m.about, m.coin, m.items.map((i) => [i.id, i.name, i.price]), m.readers, m.timestamp];
  return new TextEncoder().encode(`reef:shop:1\n${JSON.stringify(fields)}`);
}

export interface ShopItem {
  id: string;
  name: string;
  /** base units of the shop's coin */
  price: bigint;
}

/** A shop as anyone may see it. */
export interface Shop {
  owner: string;
  handle: string;
  name: string;
  about: string;
  coin: string;
  items: ShopItem[];
  /** hashes of the sales keys; safe to show, useless without the key */
  readers: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

export const CreateOrderSchema = z
  .object({
    /** the shop's address: where the money goes */
    owner: Owner,
    /** for an amount typed at the till: the coin and how much */
    coin: z.string().regex(/^[A-Za-z0-9]{2,10}$/).optional(),
    amount: Units.optional(),
    /** for an order from the price list: what, and how many */
    items: z
      .array(z.object({ id: z.string().regex(/^[a-z0-9]{4,16}$/), qty: z.number().int().min(1).max(ORDER_MAX_QTY) }))
      .min(1)
      .max(ORDER_MAX_LINES)
      .optional(),
    note: line(ORDER_NOTE_MAX).optional(),
  })
  .refine((o) => (o.items ? o.amount === undefined && o.coin === undefined : o.amount !== undefined && o.coin !== undefined), {
    message: "an order is either an amount in a coin, or items from the price list",
  });

export type OrderStatus = "open" | "paid" | "refunded" | "cancelled";

export interface OrderLine {
  name: string;
  /** each, in base units, as it was when the order was made */
  price: bigint;
  qty: number;
}

export interface ShopOrder {
  /** long and random: knowing it is what lets someone see and pay the order */
  id: string;
  owner: string;
  network: string;
  /** symbol */
  coin: string;
  coinType: string;
  decimals: number;
  /** base units */
  amount: bigint;
  note: string | null;
  lines: OrderLine[];
  /** the shop's name when the order was made; null for a wallet with no shop */
  shopName: string | null;
  status: OrderStatus;
  /** the transaction a payer said they are about to send, before it is on the chain */
  intentDigest: string | null;
  payer: string | null;
  payDigest: string | null;
  paidAtMs: number | null;
  refundDigest: string | null;
  refundAmount: bigint | null;
  refundedAtMs: number | null;
  createdAtMs: number;
  expiresAtMs: number;
}

/** Whether an order can still be paid at `now`. */
export function orderPayable(order: Pick<ShopOrder, "status" | "expiresAtMs">, now: number): boolean {
  return order.status === "open" && now < order.expiresAtMs;
}

/** What the lines of an order come to. */
export function linesTotal(lines: readonly Pick<OrderLine, "price" | "qty">[]): bigint {
  return lines.reduce((sum, l) => sum + l.price * BigInt(l.qty), 0n);
}

/** An order as it travels in JSON (amounts as digits). */
export type ShopOrderWire = Omit<ShopOrder, "amount" | "refundAmount" | "lines" | "intentDigest"> & {
  amount: string;
  refundAmount: string | null;
  lines: { name: string; price: string; qty: number }[];
};

export function orderToWire(o: ShopOrder): ShopOrderWire {
  // The intent is the payer's business until it is on the chain; it is not sent out.
  const { intentDigest: _hidden, ...rest } = o;
  return { ...rest, amount: o.amount.toString(), refundAmount: o.refundAmount?.toString() ?? null, lines: o.lines.map((l) => ({ ...l, price: l.price.toString() })) };
}

export function orderFromWire(w: ShopOrderWire): ShopOrder {
  return { ...w, intentDigest: null, amount: BigInt(w.amount), refundAmount: w.refundAmount === null ? null : BigInt(w.refundAmount), lines: w.lines.map((l) => ({ ...l, price: BigInt(l.price) })) };
}

export type ShopWire = Omit<Shop, "items"> & { items: ShopItemWire[] };
export const shopToWire = (s: Shop): ShopWire => ({ ...s, items: s.items.map((i) => ({ ...i, price: i.price.toString() })) });
export const shopFromWire = (w: ShopWire): Shop => ({ ...w, items: w.items.map((i) => ({ ...i, price: BigInt(i.price) })) });

/** A new item id, or a new sales key, from the device's own randomness. */
export function randomId(bytes: number): string {
  const b = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

const RESERVED_LINK = "That shop link is reserved. Pick another.";

/** What is wrong with a shop somebody typed, signed or not yet, as a sentence for the form. */
export function shopProblem(error: z.ZodError): string {
  const wrong = error.issues.map((i) => ({ part: i.path[0] === "message" ? i.path[1] : i.path[0], reserved: i.message.includes("reserved") }));
  // The link follows the name while it is typed, so where both are wrong it is about the name.
  const { part, reserved } = wrong.find((w) => w.part === "name") ?? wrong[0] ?? {};
  switch (part) {
    case "name":
      return "Give the shop a name of 2 to 40 characters.";
    case "handle":
      return reserved ? RESERVED_LINK : "The shop link can have lowercase letters, digits and dashes, 3 to 30 characters.";
    case "items":
      return "Check the items: each needs a name and a price.";
    default:
      return "That shop couldn't be read. Check the name, the link and the prices.";
  }
}

/**
 * Why a shop can't be called that: nobody opens one in ReeF's own name. A
 * sentence for the form, or null. A shop that has the name or the link already
 * keeps it, because its owner still has to be able to change a price.
 */
export function notYours(typed: Pick<Shop, "name" | "handle">, open: Pick<Shop, "name" | "handle"> | null): string | null {
  if (typed.name !== open?.name && posesAsReef(typed.name)) return "That name is ReeF's own. Give the shop a name of its own.";
  return typed.handle !== open?.handle && posesAsReef(typed.handle) ? RESERVED_LINK : null;
}

/** SHA-256 of a sales key, as hex: what a shop document lists in `readers`. */
export async function readerHash(key: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, "0")).join("");
}

/** Turn what someone typed as a shop name into a handle to suggest: "Ada's Fashion" -> "adas-fashion". */
export function suggestHandle(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30)
    .replace(/-+$/g, "");
}

/** The page an order is paid on. */
export const orderPayPath = (id: string) => `/wallet/pay?order=${id}`;
/** A shop's own page. */
export const shopPath = (handle: string) => `/shop/${handle}`;
