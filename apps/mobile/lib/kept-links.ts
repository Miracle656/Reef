/**
 * The money links this phone made, secrets included, in its secure store until
 * each is used up. Signing out forgets them: the money stays where it is, the
 * links still open, and the passkey can take the money back.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react";
import * as SecureStore from "expo-secure-store";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import type { claimLink } from "@umbra/core";

/** A link made on this phone. */
export interface KeptLink {
  /** the public half, as in the web address */
  id: string;
  address: string;
  /** the whole web address, secret included; null once the link is used up */
  url: string | null;
  card: claimLink.CardSlug;
  surprise: boolean;
  from: string | null;
  note: string | null;
  /** what was put in: `$10.00 + 2 SUI` */
  amount: string;
  /** the transaction that makes it, known before it is sent, so a lost answer can be looked up */
  digest: string;
  /** the network has confirmed that transaction */
  confirmed: boolean;
  at: number;
}

/** More than anyone has open at once; old ones can still be found on the chain. */
const KEEP = 100;
/** The secure store takes short values under plain names, so each link has a record of its own and a wallet has a list of them. */
const tag = (address: string) => normalizeSuiAddress(address).slice(2, 14);
const LIST = (owner: string) => `reef.links.${tag(owner)}`;
const ONE = (link: string) => `reef.link.${link}`;

const NONE: KeptLink[] = [];
const kept = new Map<string, KeptLink[]>();
const reading = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

function parseOne(text: string | null): KeptLink | null {
  try {
    const v = JSON.parse(text ?? "null") as KeptLink | null;
    return v && typeof v.id === "string" && typeof v.address === "string" && typeof v.digest === "string" && typeof v.at === "number" ? v : null;
  } catch {
    return null;
  }
}

/** Read a wallet's kept links, once: from then on the app's memory leads and the store follows. */
function load(owner: string): Promise<void> {
  const who = normalizeSuiAddress(owner);
  let work = reading.get(who);
  if (!work) {
    work = (async () => {
      let names: string[] = [];
      try {
        const v = JSON.parse((await SecureStore.getItemAsync(LIST(who))) ?? "[]") as unknown;
        names = Array.isArray(v) ? v.filter((n): n is string => typeof n === "string") : [];
      } catch {
        /* nothing readable is kept */
      }
      const found = await Promise.all(names.map((n) => SecureStore.getItemAsync(ONE(n)).then(parseOne, () => null)));
      kept.set(who, found.filter((l) => l !== null));
      tell();
    })();
    reading.set(who, work);
  }
  return work;
}

let writing: Promise<unknown> = Promise.resolve();

/** Change a wallet's kept links: on the screen at once, and in the store by the time this is done. */
export async function changeLinks(owner: string, to: (links: KeptLink[]) => KeptLink[]): Promise<void> {
  const who = normalizeSuiAddress(owner);
  await load(who);
  const before = kept.get(who) ?? NONE;
  const after = to(before).slice(0, KEEP);
  kept.set(who, after);
  tell();
  writing = writing
    .then(async () => {
      await Promise.all(after.filter((l) => !before.includes(l)).map((l) => SecureStore.setItemAsync(ONE(tag(l.address)), JSON.stringify(l))));
      await SecureStore.setItemAsync(LIST(who), JSON.stringify(after.map((l) => tag(l.address))));
      await Promise.all(before.filter((l) => !after.some((k) => k.address === l.address)).map((l) => SecureStore.deleteItemAsync(ONE(tag(l.address)))));
    })
    // Kept until the app closes, then: the passkey can still take the money back.
    .catch(() => undefined);
  await writing;
}

export const updateLink = (owner: string, address: string, to: Partial<KeptLink>) => changeLinks(owner, (all) => all.map((l) => (l.address === address ? { ...l, ...to } : l)));
export const dropLink = (owner: string, address: string) => changeLinks(owner, (all) => all.filter((l) => l.address !== address));

/** The kept links as they are now, for something that isn't drawing them. */
export const keptNow = (owner: string): KeptLink[] => kept.get(normalizeSuiAddress(owner)) ?? NONE;

/** The name they last put on a link, so they type it once. */
const NAME = "reef.links.my-name";
export const readMyName = (): Promise<string> => SecureStore.getItemAsync(NAME).then((name) => name ?? "", () => "");
export const keepMyName = (name: string | null): Promise<void> => SecureStore.setItemAsync(NAME, name ?? "").catch(() => undefined);

/** Forget a wallet's kept links and the name on them, on signing out. The money isn't touched: the links work, and the passkey can take them back. */
export async function forgetLinks(owner: string): Promise<void> {
  await SecureStore.deleteItemAsync(NAME).catch(() => undefined);
  await changeLinks(owner, () => []);
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

/** The links this phone made for this wallet. The ones that still have a `url` can be sent on: signing out would forget them. */
export function useKeptLinks(owner: string | null): KeptLink[] {
  const who = useMemo(() => (owner ? normalizeSuiAddress(owner) : null), [owner]);
  useEffect(() => {
    if (who) void load(who);
  }, [who]);
  return useSyncExternalStore(subscribe, () => (who ? (kept.get(who) ?? NONE) : NONE));
}
