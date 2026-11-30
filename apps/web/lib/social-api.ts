/**
 * The feed's API, for code that runs on the server (page metadata, share
 * images). A browser can call `/api/social` as it is; a server needs the whole
 * address.
 */
export function socialApiUrl(): string {
  const set = process.env.NEXT_PUBLIC_SOCIAL_API_URL;
  if (set && /^https?:/.test(set)) return set.replace(/\/+$/, "");
  // On Vercel: this deployment's own address. Locally: the dev server.
  const host = process.env.VERCEL_ENV === "production" ? process.env.VERCEL_PROJECT_PRODUCTION_URL : process.env.VERCEL_URL;
  return host ? `https://${host}/api/social` : `http://localhost:${process.env.PORT ?? 3000}/api/social`;
}
