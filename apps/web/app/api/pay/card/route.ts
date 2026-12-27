import { askPicture } from "@/lib/server/shop-picture";

/** The picture of a link that asks for money: GET /api/pay/card?<the same query as /wallet/pay>. */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export const GET = (request: Request) => askPicture(new URL(request.url).searchParams);
