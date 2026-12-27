/** The measurements of the big type are shared with the phone app: packages/ui/src/big-type.ts. */
export * from "@umbra/ui/big-type";

/**
 * The size at which `width` ems fill the nearest container (`@container`),
 * never more than `max` pixels, nor taller than leaves room for the rest on a phone.
 */
export const fill = (width: number, max: number) => `min(${max}px, ${Math.min(43, 98.5 / Math.max(width, 0.1)).toFixed(2)}cqw)`;
