/** Emoji + attached modifiers (skin tone, ZWJ sequences, variation selector). */
export const EMOJI_RE =
  /\p{Extended_Pictographic}(?:‍\p{Extended_Pictographic}|[️\u{1F3FB}-\u{1F3FF}])*/gu;

/** One emoji as people count them, a country's flag and a number in a key included: they are several characters, and no animation is drawn for them. */
export const ONE_EMOJI = new RegExp(`[\\u{1F1E6}-\\u{1F1FF}]{2}|[#*\\d]\\uFE0F?\\u20E3|${EMOJI_RE.source}`, "gu");
