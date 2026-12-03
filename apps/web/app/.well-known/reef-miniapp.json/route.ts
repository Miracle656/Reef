/**
 * GET /.well-known/reef-miniapp.json: the manifest of the sample mini app this
 * site serves ("Hello ReeF", public/miniapp/hello.html). Every mini app has one
 * of these at its own web address; see docs/miniapps.md.
 *
 * ReeF refuses to run a mini app from its own web address (the page would share
 * the wallet's browser storage), so the sample is opened from this site's other
 * address, reef-web-one.vercel.app.
 */
export const dynamic = "force-static";

export function GET() {
  return Response.json(
    {
      version: "1",
      name: "Hello ReeF",
      description: "The smallest mini app: connect, sign a message, send a transaction. One HTML file to copy from.",
      homeUrl: "/miniapp/hello.html",
      iconUrl: "/icon.svg",
      category: "developer",
      networks: ["mainnet", "testnet"],
      developer: { name: "ReeF" },
    },
    { headers: { "access-control-allow-origin": "*", "cache-control": "public, max-age=300" } },
  );
}
