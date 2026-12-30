"use client";

/**
 * Invites in this browser: the invite somebody opened, kept until they make a
 * wallet; telling ReeF's server that they did; and the inviter's own link and
 * number. The rules, and what a link does and doesn't give away, are in
 * `invite` of `@umbra/core`.
 *
 * Making a wallet comes first. Nothing here is waited for while one is made,
 * and nothing here can stop it: what can't be kept or sent is let go.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ANSWER_MS, PAYOUT_MS, fetchWithin, invite, type passkey } from "@umbra/core";

/** The invite opened last in this browser: `{ code, at }`. */
const FROM = "reef:invite:from";
/** New wallets that haven't been counted yet: what each one signed. */
const JOINS = "reef:invite:joins";

/** Some browsers refuse storage. What they are given is then kept until the tab closes. */
const memory = new Map<string, string>();
function read(key: string): unknown {
  let raw = memory.get(key) ?? null;
  try {
    raw ??= window.localStorage.getItem(key);
  } catch {
    /* storage is blocked */
  }
  try {
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}
function keep(key: string, value: unknown) {
  const raw = JSON.stringify(value);
  try {
    window.localStorage.setItem(key, raw);
    memory.delete(key);
  } catch {
    memory.set(key, raw);
  }
}
function drop(key: string) {
  memory.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* storage is blocked */
  }
}

// ---- somebody new ---------------------------------------------------------------

/** An invite was opened by somebody with no wallet here. It counts for whoever sent it if they make one, on whichever page they do. */
export function rememberInvite(code: string): void {
  if (invite.isInviteCode(code)) keep(FROM, { code, at: Date.now() });
}

/** They have a wallet already, so nobody brought them. */
export const forgetInvite = (): void => drop(FROM);

/**
 * What a wallet being made signs if an invite led to it, or null. It is asked
 * for between the tap and the passkey's prompt, so it doesn't wait for anything.
 */
export function joinFor(owner: string): invite.InviteJoin | null {
  const from = read(FROM) as { code?: unknown; at?: unknown } | null;
  if (typeof from?.code !== "string" || typeof from.at !== "number" || !invite.isInviteCode(from.code)) return null;
  const now = Date.now();
  if (now - from.at > invite.INVITE_LASTS_MS) {
    forgetInvite();
    return null;
  }
  return { code: from.code, owner, timestamp: now };
}

/** The wallet is made: have it counted. Whatever goes wrong is tried again while the page is open, and when one is next opened here. */
export function joined(message: invite.InviteJoin, signature: string): void {
  forgetInvite();
  keepWaiting([...waiting().filter((j) => j.signature !== signature), { message, signature }]);
  void sendWaitingJoins();
}

function waiting(): invite.SignedJoin[] {
  const kept = read(JOINS);
  if (!Array.isArray(kept)) return [];
  return kept.flatMap((one) => {
    const join = invite.SignedJoinSchema.safeParse(one);
    return join.success ? [join.data] : [];
  });
}
const keepWaiting = (joins: invite.SignedJoin[]): void => (joins.length > 0 ? keep(JOINS, joins) : drop(JOINS));

/** Signing out: this browser forgets the wallet, so also a join that names it. */
export const forgetJoins = (): void => drop(JOINS);

let sending = false;
/** What wasn't counted is sent again this much later: an inviter earns nothing on a swap made before it is. */
const AGAIN_MS = 5 * 60_000;
let again: ReturnType<typeof setTimeout> | undefined;

/** Send the joins still waiting in this browser, one after the other, those that come in meanwhile too. */
export async function sendWaitingJoins(): Promise<void> {
  if (sending) return;
  sending = true;
  const tried = new Set<string>();
  try {
    for (;;) {
      const next = waiting().find((j) => !tried.has(j.signature));
      if (!next) return;
      tried.add(next.signature);
      if (await settled(next)) keepWaiting(waiting().filter((j) => j.signature !== next.signature));
    }
  } finally {
    sending = false;
    clearTimeout(again);
    if (waiting().length > 0) again = setTimeout(() => void sendWaitingJoins(), AGAIN_MS);
  }
}

/** Whether a join is over: counted, too old, or refused by the service (400 and 401). After any other answer, or none, it is sent again another time. */
async function settled(join: invite.SignedJoin): Promise<boolean> {
  if (Date.now() - join.message.timestamp > invite.INVITE_LASTS_MS) return true;
  try {
    const res = await fetchWithin(ANSWER_MS, "/api/invite/join", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(join),
      // Somebody who goes straight on to another page is still counted.
      keepalive: true,
    });
    return res.ok || res.status === 400 || res.status === 401;
  } catch {
    return false;
  }
}

// ---- the one who invites ----------------------------------------------------------

export interface MyInvite {
  /** reads the number. Never shown, and never put in a link */
  key: string;
  code: string;
  url: string;
}

/** This wallet's own invite. It is worked out here, the same every time, and nobody is asked. Null until it is. */
export function useMyInvite(wallet: passkey.PasskeyWallet | null): MyInvite | null {
  const [mine, setMine] = useState<{ address: string; invite: MyInvite } | null>(null);
  useEffect(() => {
    if (!wallet) return;
    let gone = false;
    void (async () => {
      const key = await invite.inviteKey(wallet);
      const code = await invite.inviteCode(key);
      if (!gone) setMine({ address: wallet.address, invite: { key, code, url: invite.inviteUrl(window.location.origin, code) } });
    })();
    return () => {
      gone = true;
    };
  }, [wallet]);
  return wallet && mine?.address === wallet.address ? mine.invite : null;
}

export interface InviteTally {
  /** how many wallets were made through it */
  joined: number;
  /** what it earned; null while ReeF takes no fee */
  money: invite.InviteMoney | null;
}
const tallyOf = (code: string | undefined) => ["invite", "tally", code];

const post = (path: string, body: unknown, ms: number) => fetchWithin(ms, path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** How many wallets were made through an invite, and what it earned. A look that fails leaves what was read before. */
export function useInviteTally(mine: MyInvite | null) {
  return useQuery({
    queryKey: tallyOf(mine?.code),
    enabled: mine !== null,
    refetchInterval: 60_000,
    queryFn: async (): Promise<InviteTally> => {
      const res = await post("/api/invite/count", { key: mine!.key }, ANSWER_MS);
      if (!res.ok) throw new Error(`Couldn't read how many joined (${res.status})`);
      const { joined, money } = (await res.json()) as { joined?: unknown; money?: unknown };
      if (typeof joined !== "number") throw new Error("Couldn't read how many joined");
      return { joined, money: money ? invite.InviteMoneySchema.parse(money) : null };
    },
  });
}

/**
 * Have what an invite earned paid to its wallet; gives back how much arrived.
 * Nobody signs: it can only go to the wallet the invite was made from.
 */
export function useCollect(wallet: passkey.PasskeyWallet, mine: MyInvite | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<bigint> => {
      const res = await post("/api/invite/collect", { address: wallet.address, credentialId: wallet.credentialId }, PAYOUT_MS).catch(() => null);
      const said = (await res?.json().catch(() => null)) as { paid?: string; money?: unknown; error?: string } | null | undefined;
      if (!res || !said) throw new Error("The answer got lost. If it was paid, it is in your wallet. If not, it is still here.");
      if (!res.ok) throw new Error(said.error ?? "That didn't work. Try again.");
      qc.setQueryData<InviteTally>(tallyOf(mine?.code), (was) => was && { ...was, money: invite.InviteMoneySchema.parse(said.money) });
      return BigInt(said.paid ?? "0");
    },
    onSettled: () => ["invite", "wallet-balances", "wallet-activity"].forEach((key) => void qc.invalidateQueries({ queryKey: [key] })),
  });
}
