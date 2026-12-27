/**
 * Which build of the web app this is. Both values are fixed when the app is
 * built (next.config.ts), so a page left open keeps the build it was loaded
 * with while the server answers `/api/version` with the newest one. When the
 * two differ, there is an update to load.
 */
export const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";
export const BUILD_TIME = process.env.NEXT_PUBLIC_BUILD_TIME ?? "";

/** The newest build the server has. */
export async function newestBuild(): Promise<{ build?: string; builtAt?: string }> {
  const res = await fetch("/api/version", { cache: "no-store" });
  if (!res.ok) throw new Error(`version ${res.status}`);
  return res.json();
}

/** Whether that is another one than this page was loaded from. "dev" is a local run: there is nothing to compare. */
export const isAnother = (build: string | undefined) => Boolean(build && build !== "dev" && BUILD_ID !== "dev" && build !== BUILD_ID);
