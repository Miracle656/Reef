/**
 * GET /.well-known/apple-app-site-association: this web address vouching for
 * the ReeF iOS app, so iOS lets the app use the passkeys made here, and opens
 * money links and payment requests in it (as Android does by assetlinks.json
 * and the app's own intent filters: keep the two lists of pages the same).
 *
 *   MOBILE_IOS_APP_ID   "<Apple Team ID>.<bundle id>", e.g. ABCDE12345.app.umbra.mobile
 *                       (several, comma-separated). Not a secret.
 * With none set the list is empty and iOS refuses the app.
 */
export const dynamic = "force-dynamic";

const APP_ID = /^[A-Z0-9]{10}\.[A-Za-z0-9.-]+$/;
/** What the app can show itself (apps/mobile/app/+native-intent.tsx). Everything else stays in the browser. */
const OPENS_IN_THE_APP = ["/c/*", "/wallet/pay"];

export function GET() {
  const apps = (process.env.MOBILE_IOS_APP_ID ?? "")
    .split(",")
    .map((a) => a.trim())
    .filter((a) => APP_ID.test(a));
  // Apple wants JSON served as JSON, from this exact path with no extension.
  const applinks = { details: apps.length ? [{ appIDs: apps, components: OPENS_IN_THE_APP.map((page) => ({ "/": page })) }] : [] };
  return Response.json({ applinks, webcredentials: { apps } }, { headers: { "Cache-Control": "public, max-age=300" } });
}
