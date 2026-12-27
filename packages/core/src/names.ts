/**
 * Names that people and shops give themselves, read the way somebody would at
 * a glance. They are shown on ReeF's own address, so one that passes for ReeF
 * itself is worth a lot to a scammer.
 */

/** Letters of other alphabets, small capitals and digits that pass for a Latin letter. */
const LOOKALIKES: Record<string, string> = Object.fromEntries(
  ["aаα@4ᴀ", "bвβ8ʙ", "cсϲᴄ", "dԁᴅ", "eеεє3ᴇɇɛǝəәꭼꓰᗴ℮€£ξσς", "fғƒϝꜰꞙꟻꓝᖴ₣ẝẜ", "gԍ9ɢ", "hнһʜ", "iіιї1!|ɪ", "jᴊ", "kкκᴋ", "lӏʟ", "mмμᴍ", "nпηոɴ", "oоοօ0ᴏ", "pрρᴘ", "rгяʀɍɽꞧꭱꮢꓣᖇ℞", "sѕ5$ꜱ", "tтτ7ᴛ", "uυսцᴜ", "vνѵᴠ", "wԝшᴡ", "xхχ", "yуүγʏ", "zз2ᴢ"].flatMap((g) => [...g].slice(1).map((c) => [c, g[0]!])),
);
/** Where A to Z stand white on a dark circle, white on a dark square, and as the halves of flags. */
const SIGNS = [0x1f150, 0x1f170, 0x1f1e6];
const asLatin = (c: string): string => {
  const at = c.codePointAt(0)!;
  const a = SIGNS.find((from) => at >= from && at < from + 26);
  return a === undefined ? (LOOKALIKES[c] ?? c) : String.fromCharCode(97 + at - a);
};

/** What a name reads as at a glance: plain small letters, without marks or invisible signs. */
export const atAGlance = (text: string): string => [...text.normalize("NFKD").replace(/[\p{M}\p{Cf}]/gu, "").toLowerCase()].map(asLatin).join("");

/** The same with nothing between the letters: "R e e F" and "reef-support" read as one word. */
const closed = (text: string): string => atAGlance(text).replace(/[^a-z0-9]/g, "");
/** "BlueReef" as the two words somebody reads in it. */
const opened = (text: string): string => text.normalize("NFKC").replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2");

/** What a company puts beside its name: what its desks are called, and what its messages are about. */
const DESK = "(?:the|my|your|our|new|get|join|update|official|verified|team|wallet|app|pay|payments?|www|xyz|sui|ng|nigeria|support|help|desk|line|care|customers?|service|security|admin|refunds?|release|fees?|verify|verification|bonus|rewards?|promo|giveaway|bank|cash|money|shop|store|from|by|tm|hq|ltd|limited|inc)";
const POSES = new RegExp(`^${DESK}*re{2,}fs?${DESK}*$|intodre{2,}f`);
/** Its word on its own, after one of those, or spelled out. "Reefer" and "Reefa" are other words. */
const READS = new RegExp(`(?:^|[^a-z])(?:${DESK}*re{2,}f(?!(?:ers?|a[ht]?)(?![a-z]))|r[^a-z]*e[^a-z]*e+[^a-z]*f(?![a-z]))`);

/** Whether a name is ReeF's and nobody else's: its web address, or its name with nothing beside it but a number and what a company puts there. */
export const posesAsReef = (name: string): boolean => [name, name.replace(/\d+/g, "")].some((n) => POSES.test(closed(n)));

/**
 * Whether a name could be taken for ReeF's own. It catches some that only come
 * near it ("Coral Reef Cafe"), so it is for places where that costs no more
 * than a plainer look: the card a chat app shows for a link that asks for money.
 */
export const nearReef = (name: string): boolean => posesAsReef(name) || /ReeF/.test(name) || [name, opened(name)].some((n) => READS.test(atAGlance(n)));
