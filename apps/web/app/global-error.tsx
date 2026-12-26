"use client";

import PageError from "./error";
import "./globals.css";

/** The same words for when even the frame around the pages stops. It brings its own <html>, without ReeF's typeface. */
export default function GlobalError({ error }: { error: Error }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif" }}>
        <PageError error={error} />
      </body>
    </html>
  );
}
