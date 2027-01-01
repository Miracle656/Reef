"use client";

import { useEffect, useState } from "react";
import { GoLink, JobPage, JobStuck } from "@/components/job";
import { isTrip, keepAnswer, RETURN_HOST } from "@/lib/google-trip";
import { activeOnrampOrder } from "@/lib/onramp";
import { passkeyWallet } from "@/lib/passkey-wallet";

/**
 * Where Google sends people back to.
 *
 * On the web that is somebody showing an email is theirs for Add money: their
 * answer is put with what they typed, and they are back where they were. At
 * ReeF's own address this page does nothing else.
 *
 * At its older address it is also the OAuth bounce page for the mobile app.
 *
 * Google OAuth Web clients only accept http(s) redirect URIs — they reject
 * custom schemes like `umbra://auth`. So zkLogin on mobile redirects here
 * (an HTTPS page), and we forward the id_token fragment straight into the app
 * via its deep link. Register THIS url as the authorized redirect URI in both
 * the Google Web OAuth client and the Enoki portal, and set it as
 * EXPO_PUBLIC_OAUTH_REDIRECT_URL in the mobile app.
 *
 * Chrome Custom Tabs (Expo Go's in-app browser) blocks *automatic* navigation
 * to custom/non-http schemes — so we auto-try once, then show a tappable button
 * (a user gesture is allowed through).
 */
const APP_SCHEME = "umbra://auth";

export default function NativeAuthRedirect() {
  const [target, setTarget] = useState<string | null>(null);
  const [stuck, setStuck] = useState(false);
  const [lost, setLost] = useState(false);

  useEffect(() => {
    // zkLogin returns the id_token in the URL fragment; fall back to the query.
    const frag = window.location.hash.slice(1) || window.location.search.slice(1);
    const said = new URLSearchParams(frag);
    // Never on into an app, whatever the link says: whoever wrote it chose where that goes, and would have the answer.
    const trip = isTrip(said);
    if (trip || window.location.hostname === RETURN_HOST) {
      // What they typed is waiting, or they went through with it before and have a transfer under way: Add money has either.
      const wallet = passkeyWallet.current();
      if ((trip && keepAnswer(said)) || (wallet && activeOnrampOrder.get(wallet.address))) return window.location.replace("/wallet/add");
      // and the answer doesn't stay in the address bar either (what Next keeps with it does, or Back does nothing here)
      window.history.replaceState(window.history.state, "", window.location.pathname);
      return setLost(true);
    }
    // The app passes its deep link in `state` (dynamic in Expo Go, e.g.
    // exp://10.0.0.5:8081/--/auth); fall back to the custom scheme for dev builds.
    const ret = said.get("state");
    // Only ever back into the app. The address is written by whoever made the link, and this page says "You're signed in".
    const base = ret && /^(umbra|exp|exps):\/\//.test(ret) ? ret : APP_SCHEME;
    // Forward as a query (?), not a fragment (#): query params survive the
    // native deep link into expo-router; fragments are often dropped.
    const t = frag ? `${base}?${frag}` : base;
    setTarget(t);
    // No auto-redirect: Custom Tabs blocks programmatic navigation to custom
    // schemes, and attempting it freezes this page. The user taps the button.
    const timer = setTimeout(() => setStuck(true), 800);
    return () => clearTimeout(timer);
  }, []);

  // Too long at Google, another browser than the one that asked, or a link somebody made up.
  if (lost) {
    return (
      <JobPage>
        <JobStuck tone="add" title="Add money" body="This page takes people from Google back to what they were doing, and nothing is waiting in this browser. If you were adding money, start again." action={<GoLink href="/wallet/add">Add money</GoLink>}>
          We lost your place
        </JobStuck>
      </JobPage>
    );
  }
  // Not "you're signed in" until it is known that this is about that.
  if (!target) {
    return (
      <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24, textAlign: "center" }}>
        <p style={{ fontSize: 20, fontWeight: 700 }}>One moment…</p>
      </main>
    );
  }
  return (
    <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24, textAlign: "center" }}>
      <div style={{ maxWidth: 360 }}>
        <p style={{ fontSize: 20, fontWeight: 700 }}>You’re signed in 🎉</p>
        <p style={{ marginTop: 8, opacity: 0.7 }}>Tap below to return to ReeF.</p>
        <a
          href={target}
          style={{
            display: "inline-block",
            marginTop: 20,
            padding: "14px 28px",
            borderRadius: 999,
            background: "#0A84FF",
            color: "#fff",
            fontWeight: 700,
            textDecoration: "none",
            fontSize: 16,
          }}
        >
          Open ReeF
        </a>
        {stuck ? (
          <p style={{ marginTop: 16, fontSize: 13, opacity: 0.5 }}>
            If the button does nothing, switch back to the ReeF app manually — your session is ready.
          </p>
        ) : null}
        <p style={{ marginTop: 20, fontSize: 11, opacity: 0.4, wordBreak: "break-all" }}>{target.split("?")[0]}</p>
      </div>
    </main>
  );
}
