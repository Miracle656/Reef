import { NextResponse } from "next/server";
import { BUILD_ID, BUILD_TIME } from "@/lib/build";

// Always answered by the newest deployment and never from a cache: this is how an open page learns it is old.
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ build: BUILD_ID, builtAt: BUILD_TIME }, { headers: { "Cache-Control": "no-store" } });
}
