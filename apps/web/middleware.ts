/**
 * Which pages this build shows.
 *
 * The wallet, mini apps, and the feed beside them (profiles, posts, search,
 * notifications) are open. Everything else the code still holds (trade, predict, messages,
 * stats) signs with the Google account that no longer exists, so it is hidden
 * and sends people to the wallet until it is moved to the passkey
 * (lib/mode.ts: SOCIAL_EXTRAS). With the feed switched off, only the wallet's
 * pages are left.
 *
 * The lists are allowlists on purpose: a page added later stays hidden until
 * someone decides it belongs.
 */
import { NextResponse, type NextRequest } from "next/server";
import { FEED, SOCIAL_EXTRAS } from "@/lib/mode";
import { READERS } from "@/lib/readers";

/** The wallet's pages. `/shop/<name>` is a shop's public page: a price list and a button that opens the wallet's pay page, and beside it the picture a link to it shows. `/c/<link>` is where a claim link opens and `/i/<code>` an invite: someone without a wallet lands there first, so they must never bounce to one. `/auth` is the sign-in return page older phone builds rely on; `/pitch` (the deck) and `/docs` are pages of words only; `/wrapped` reads any address's public year and signs nothing. */
const WALLET_PAGES = [/^\/$/, /^\/wallet(\/|$)/, /^\/shop\/[a-z0-9-]+(\/opengraph-image)?$/i, /^\/c\/[^/]+$/, /^\/i\/[^/]+$/, /^\/settings(\/|$)/, /^\/auth(\/|$)/, /^\/pitch$/, /^\/docs$/, /^\/wrapped$/];
/** The feed's pages. */
/** Mini apps: other people's Sui apps, opened inside ReeF (lib/miniapp.ts). */
const APP_PAGES = [/^\/apps(\/|$)/];
const FEED_PAGES = [/^\/feed(\/|$)/, /^\/onboarding$/, /^\/u\//, /^\/p\//, /^\/search(\/|$)/, /^\/notifications(\/|$)/];

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  // How much a link asks for is looked up for these, and only for these (app/wallet/pay/asked).
  if (pathname === "/wallet/pay" && search && READERS.test(req.headers.get("user-agent") ?? "")) return NextResponse.rewrite(new URL(`/wallet/pay/asked${search}`, req.url));
  if (SOCIAL_EXTRAS) return NextResponse.next();
  const open = FEED ? [...WALLET_PAGES, ...APP_PAGES, ...FEED_PAGES] : [...WALLET_PAGES, ...APP_PAGES];
  if (open.some((re) => re.test(pathname))) return NextResponse.next();
  return NextResponse.redirect(new URL("/wallet", req.url));
}

export const config = {
  // Pages only: skip the API, Next's own files and anything with a file extension.
  matcher: ["/((?!api/|_next/|.*\\..*).*)"],
};
