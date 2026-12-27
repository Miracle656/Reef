export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/** 0x1234…abcd */
export function shortAddr(addr: string, lead = 6, tail = 4): string {
  return addr.length > lead + tail ? `${addr.slice(0, lead)}…${addr.slice(-tail)}` : addr;
}

/** How long ago, as short as it goes: "now", "5m", "3h", "6d", then the date. A clock a little ahead of this one still says "now". */
export function timeAgo(ms: number): string {
  const s = Math.floor((Date.now() - ms) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  const d = new Date(ms);
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
}

/** What scrolls around something: on ReeF's pages that is the frame, not the window (components/app-shell.tsx). */
export function scrollerOf(el: Element | null): HTMLElement | null {
  let place = el?.parentElement ?? null;
  while (place && !/auto|scroll/.test(getComputedStyle(place).overflowY)) place = place.parentElement;
  return place;
}
