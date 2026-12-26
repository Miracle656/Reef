/**
 * The moving parts of a receipt that web and phone share: an amount that counts
 * up to what it is. Only what is on screen moves; a shared file is always the
 * finished figure.
 */

/** Fast off the mark, gentle at the end. */
export const easeOut = (progress: number) => 1 - (1 - Math.min(1, Math.max(0, progress))) ** 3;

/** `"₦22,312"` part of the way there: the same sign and grouping around a smaller number. */
export function countUp(whole: string, progress: number): string {
  if (progress >= 1) return whole;
  const sign = whole.replace(/[\d,].*$/, "");
  const full = Number(whole.slice(sign.length).replace(/,/g, ""));
  return sign + String(Math.round(full * Math.max(0, progress))).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
