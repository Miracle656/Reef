/**
 * Which build of the web app this is. Both values are fixed when the app is
 * built (next.config.ts), so a page left open keeps the build it was loaded
 * with while the server answers `/api/version` with the newest one. When the
 * two differ, there is an update to load.
 */
export const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";
export const BUILD_TIME = process.env.NEXT_PUBLIC_BUILD_TIME ?? "";
