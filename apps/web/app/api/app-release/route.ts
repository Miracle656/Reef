import { NextResponse } from "next/server";
import { appRelease } from "@/lib/app-release";

/**
 * The newest ReeF app to install. Public and the same for everyone; the phone
 * app compares it with the build it is running (see lib/app-release.ts).
 */
export function GET() {
  return NextResponse.json(appRelease, { headers: { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=600" } });
}
