/**
 * GET /.well-known/assetlinks.json: this web address vouching for the ReeF
 * Android app, so Android lets the app use the passkeys made here (one wallet,
 * in the browser and in the app).
 *
 * Android only believes it for an app signed with a certificate listed here:
 *   MOBILE_ANDROID_SHA256   the signing certificate's SHA-256 fingerprint(s),
 *                           comma-separated, as `eas credentials` prints them
 *                           (AA:BB:…). Not a secret: it is public in every APK.
 *   MOBILE_ANDROID_PACKAGE  the app's package name (default app.umbra.mobile)
 * With no fingerprint set the list is empty and Android refuses the app, which
 * is the safe answer.
 */
export const dynamic = "force-dynamic";

const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

export function GET() {
  const fingerprints = (process.env.MOBILE_ANDROID_SHA256 ?? "")
    .split(",")
    .map((f) => f.trim().toUpperCase())
    .filter((f) => FINGERPRINT.test(f));
  const body = fingerprints.length
    ? [
        {
          relation: ["delegate_permission/common.handle_all_urls", "delegate_permission/common.get_login_creds"],
          target: { namespace: "android_app", package_name: process.env.MOBILE_ANDROID_PACKAGE?.trim() || "app.umbra.mobile", sha256_cert_fingerprints: fingerprints },
        },
      ]
    : [];
  return Response.json(body, { headers: { "Cache-Control": "public, max-age=300" } });
}
