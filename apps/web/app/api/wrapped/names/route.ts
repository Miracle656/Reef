/**
 * POST /api/wrapped/names { packages: ["0x…", …] }: what the Move Registry calls up to 50 packages
 * (e.g. "@deepbook/core"). Packages it doesn't know are left out. For Sui Wrapped's "top apps".
 */
import { isValidSuiAddress } from "@mysten/sui/utils";
import { wrapped } from "@umbra/core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 10;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { packages?: unknown } | null;
  const packages = Array.isArray(body?.packages) ? body.packages.filter((p): p is string => typeof p === "string" && isValidSuiAddress(p)).slice(0, 50) : [];
  const names = await wrapped.readPackageNames(packages, { signal: AbortSignal.timeout(6_000) });
  return Response.json({ names }, { headers: { "Cache-Control": "no-store" } });
}
