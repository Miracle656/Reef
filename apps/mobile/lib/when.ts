/** When something happened, in the words of a list that has a heading for each day. */

/** The day a payment belongs under: Today, Yesterday, or its date. */
export function dayOf(at: number | null): string {
  if (at === null) return "Earlier";
  const d = new Date(at);
  const now = new Date();
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "long", ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
}

/** The time of day, for the line under a payment (its day is the heading above it). */
export const timeOf = (at: number | null) => (at === null ? "" : new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }));

/** How long ago, while it is recent; then the date. */
export function when(at: number | null): string {
  if (at === null) return "";
  const mins = Math.floor((Date.now() - at) / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 24 * 60) return `${Math.floor(mins / 60)} hr ago`;
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** The same inside a sentence: "made just now". */
export const ago = (at: number): string => when(at).replace(/^J/, "j");

/** A moment on a chart: "at 14:30", "yesterday at 23:15", "on 3 December at 16:00". */
export function moment(at: number): string {
  const day = dayOf(at);
  if (day === "Today") return `at ${timeOf(at)}`;
  return `${day === "Yesterday" ? "yesterday" : `on ${day}`} at ${timeOf(at)}`;
}
