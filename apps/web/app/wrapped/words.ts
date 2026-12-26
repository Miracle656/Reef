import { wrapped } from "@umbra/core";

/** How Wrapped writes a wallet, a number and a date, on the cards and on the picture people share. */
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const short = (a: string) => (a.startsWith("0x") && a.length > 20 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

export const num = (n: number) => n.toLocaleString("en-US");

/** SUI, to as many places as say something. */
export function sui(mist: number): string {
  const v = mist / 1e9;
  return v >= 100 ? num(Math.round(v)) : v >= 1 ? v.toFixed(2) : String(Number(v.toFixed(v >= 0.01 ? 3 : 4)));
}

/** "3 days", "1 day". */
export const many = (n: number, one: string) => `${num(n)} ${one}${n === 1 ? "" : "s"}`;

/** The app used most that has a name, unless several were used once each: then none was. */
export function favourite(s: wrapped.WrappedSummary): string | null {
  const [first, second] = s.apps.filter((a) => a.name);
  return first && !(first.count === 1 && second?.count === 1) ? first.name : null;
}

/** The year in at most six facts, for the last card and the picture. What a wallet has none of is left out or stands aside for something it has. */
export function facts(s: wrapped.WrappedSummary): [label: string, value: string][] {
  const app = favourite(s);
  const list: [string, string | undefined][] = [
    // Of a wallet with more than was read these are its latest, and its busiest month is anyone's guess.
    [s.capped ? "Last transactions" : "Transactions", num(s.total)],
    ["Active days", `${num(s.activeDays)}${s.capped ? "+" : ""}`],
    app ? ["Top app", app] : s.contracts ? ["Contracts", num(s.contracts)] : ["Days in a row", num(s.longestStreak)],
    ["High tide", s.busiestMonth === null || s.capped ? undefined : MONTHS[s.busiestMonth]],
    ["Top coin", s.coins[0]?.symbol],
    s.gas < 0 ? ["Gas refunds", `${sui(-s.gas)} SUI`] : ["Gas paid", `${sui(s.gas)} SUI`],
  ];
  return list.filter((f): f is [string, string] => Boolean(f[1]));
}

/** The words of the post beside the picture. `own`: it is the year of whoever is posting it. */
export function postWords(s: wrapped.WrappedSummary, who: string, creature: string, own: boolean): string {
  const year = wrapped.WRAPPED_YEAR;
  if (s.total === 0) return own ? `My ${year} on Sui was a quiet year under the surface. Get yours:` : `${short(who)} had a quiet ${year} on Sui. Get yours:`;
  const sent = s.capped ? `over ${num(s.total)} transactions` : many(s.total, "transaction");
  return own ? `My ${year} on Sui: ${sent}, and apparently I'm ${creature}. Get yours:` : `${short(who)}'s ${year} on Sui: ${sent}, and it's ${creature}. Get yours:`;
}
