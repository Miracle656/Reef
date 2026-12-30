import type { Metadata } from "next";
import { BUILD_ID } from "./build";
import { TONE, type Tone } from "./tones";

/**
 * What each of ReeF's own pages is about: its name in the browser's tab, the
 * title and the sentence a chat app shows for a link to it, and its promise in
 * a few large words. The promise is on the picture beside that title
 * (lib/server/page-picture.tsx). The wallet's own jobs (`Door` in
 * components/signed-out.tsx) say it on the page too, to somebody with no wallet
 * open here; the other pages greet them in words of their own.
 *
 * Everything here is also said on the page or in the docs. Keep them in step.
 */
interface About {
  tone: Tone;
  name: string;
  title: string;
  text: string;
  /** a line each */
  says: readonly string[];
}

export const CARDS = {
  wallet: {
    tone: "home",
    name: "Wallet",
    title: "A dollar wallet your fingerprint opens",
    text: "No seed phrase and no password: a passkey on your own device. Send dollars for $0, cash out to naira, and open a shop.",
    says: ["Only you", "can move", "your money."],
  },
  shop: {
    tone: "shop",
    name: "Shop",
    title: "Open a shop on ReeF",
    text: "Put your prices on a page and share one link. Customers pay from their ReeF wallet, and the dollars land straight in yours.",
    says: ["Your shop", "takes", "dollars."],
  },
  link: {
    tone: "link",
    name: "Money link",
    title: "Send money in a link",
    text: "Pick a card, put dollars or SUI in it, and send it in any chat. Whoever opens it first gets the money, even with no wallet yet.",
    says: ["Put money", "in a link."],
  },
  invite: {
    tone: "invite",
    name: "Invite people",
    title: "Invite people to ReeF",
    text: "Your wallet has its own short link. Send it to anyone, and see how many people made a wallet through it.",
    says: ["Bring your", "people."],
  },
  invited: {
    tone: "invite",
    name: "You’re invited",
    title: "You’re invited to ReeF",
    text: "A wallet for dollars, opened by a passkey: your fingerprint, face or screen lock. Send dollars for $0, get paid, or cash out to naira.",
    says: ["You’re", "invited."],
  },
  cashout: {
    tone: "cashout",
    name: "Cash out",
    title: "Cash out to naira with ReeF",
    text: "Dollars in your wallet become naira in a Nigerian bank account. You see the rate and what arrives before you say yes. $1 to $500 at a time.",
    says: ["Naira, in", "your own", "bank."],
  },
  add: {
    tone: "add",
    name: "Add money",
    title: "Add money to ReeF by bank transfer",
    text: "Pay naira from your bank, get USDC. The first time, you give your name and NIN. $1 to $500 at a time.",
    says: ["Pay naira,", "get dollars."],
  },
  send: {
    tone: "send",
    name: "Send",
    title: "Send dollars with no network fee",
    text: "USDC or USDSUI, to a .sui name, an address or a QR code. You see who gets it before you sign, and you need no SUI to send it.",
    says: ["Send", "dollars", "for $0."],
  },
  receive: {
    tone: "receive",
    name: "Receive",
    title: "Get paid on ReeF",
    text: "Show your QR code or share your address. Ask for an exact amount, and your screen says Paid once the money is in your wallet.",
    says: ["Get paid", "with one", "code."],
  },
  swap: {
    tone: "swap",
    name: "Swap",
    title: "Swap on ReeF",
    text: "SUI into USDC and back on DeepBook, Sui's public order book. ReeF's fee is 0.5%, and the least you can get is written into what you sign.",
    says: ["SUI to", "dollars", "and back."],
  },
  earn: {
    tone: "earn",
    name: "Earn",
    title: "Earn on your dollars",
    text: "Lend them on NAVI, a lending protocol on Sui, for a rate that moves. ReeF adds no fee. It isn't a bank, and nothing is insured.",
    says: ["Let your", "dollars earn."],
  },
  pay: {
    tone: "send",
    name: "Pay",
    title: "Pay with ReeF",
    text: "Somebody asks you for money. Check the amount and who it goes to, then pay with your fingerprint or face.",
    says: ["Check it,", "then pay."],
  },
  apps: {
    tone: "home",
    name: "Apps",
    title: "Sui's apps, found from one place",
    text: "What each one is for, and reviews signed by the wallets that wrote them. Mini apps open inside ReeF, with your wallet already in them.",
    says: ["Sui’s apps,", "one place."],
  },
  feed: {
    tone: "feed",
    name: "The feed",
    title: "The ReeF feed",
    text: "Pick a name and post with the passkey that opens your wallet. A preview on Sui's test network: posts may be reset, and it never touches your money.",
    says: ["Your posts", "are yours."],
  },
  name: {
    tone: "profile",
    name: "Pick a name",
    title: "Pick a name on ReeF",
    text: "Your wallet is your account on the feed too: a name, a picture, and you are in. A preview on Sui's test network: profiles may be reset.",
    says: ["Pick", "a name."],
  },
  search: {
    tone: "home",
    name: "Search",
    title: "Find people on ReeF",
    text: "Look for somebody on the feed by their handle or their name. A preview on Sui's test network.",
    says: ["Find", "people."],
  },
  notifications: {
    tone: "activity",
    name: "Notifications",
    title: "What's new for you on ReeF",
    text: "Who followed you, liked your posts and answered them. A preview on Sui's test network: it never touches your money.",
    says: ["What’s", "new."],
  },
  profile: {
    tone: "profile",
    name: "Profile",
    title: "Your profile on ReeF",
    text: "Your wallet's address and its code, the passkey that opens it, and how ReeF looks to you.",
    says: ["Your", "profile."],
  },
  docs: {
    tone: "home",
    name: "Docs",
    title: "ReeF docs",
    text: "How to use ReeF, how to build a mini app that opens inside it, and what runs on Sui.",
    says: ["ReeF,", "explained."],
  },
  pitch: {
    tone: "home",
    name: "The pitch",
    title: "ReeF: the pitch",
    text: "The Sui super app: a dollar wallet you open with your fingerprint, a feed where your posts are yours, and a way into Sui's apps.",
    says: ["Your money.", "Your posts.", "One passkey."],
  },
  quantum: {
    tone: "quantum",
    name: "Quantum-safe",
    title: "Quantum-safe signing on ReeF",
    text: "Give your wallet a second key, made by your passkey, that signs together with it. A preview: you don't need it to use the wallet.",
    says: ["Quantum-", "safe."],
  },
  about: {
    tone: "receive",
    name: "About",
    title: "ReeF for Android",
    text: "The same wallet as an app, opened by the same passkey. It isn't in the Play Store yet: this page has the download.",
    says: ["ReeF, on", "your phone."],
  },
} as const satisfies Record<string, About>;

export type Card = keyof typeof CARDS;

/** The size every chat app asks for. */
export const CARD_PICTURE = { width: 1200, height: 630 };

/**
 * A page's title, and what a link to it shows. The card also gives the page's
 * own address, which some apps open instead of the link. Where the page is
 * nothing without the rest of its address (`?id=…`), `partly` leaves that out.
 */
export function about(card: Card, { partly = false } = {}): Metadata {
  const { name, title, text, says } = CARDS[card];
  // Apps keep a picture by its address, so each version of the site has its own.
  const picture = { ...CARD_PICTURE, url: `/card/${card}.jpg?${BUILD_ID.slice(0, 8)}`, alt: says.join(" "), type: "image/jpeg" };
  return {
    title: `${name} · ReeF`,
    description: text,
    openGraph: { title, description: text, siteName: "ReeF", type: "website", images: [picture], ...(partly ? {} : { url: "./" }) },
    twitter: { card: "summary_large_image", title, description: text, images: [picture] },
  };
}

/** The colour a page's card is on. */
export const cardTone = (card: Card): string => TONE[CARDS[card].tone];
