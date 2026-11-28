/**
 * GET /.well-known/apple-app-site-association: this web address vouching for
 * the ReeF iOS app, so iOS lets the app use the passkeys made here.
 *
 *   MOBILE_IOS_APP_ID   "<Apple Team ID>.<bundle id>", e.g. ABCDE12345.app.umbra.mobile
 *                       (several, comma-separated). Not a secret.
 * With none set the list is empty and iOS refuses the app.
 */
export const dynamic = "force-dynamic";

const APP_ID = /^[A-Z0-9]{10}\.[A-Za-z0-9.-]+$/;

export function GET() {
  const apps = (process.env.MOBILE_IOS_APP_ID ?? "")
    .split(",")
    .map((a) => a.trim())
    .filter((a) => APP_ID.test(a));
  // Apple wants JSON served as JSON, from this exact path with no extension.
  return Response.json({ webcredentials: { apps } }, { headers: { "Cache-Control": "public, max-age=300" } });
}
