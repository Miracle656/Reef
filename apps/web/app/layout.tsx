import type { Metadata } from "next";
import localFont from "next/font/local";
import { Space_Mono } from "next/font/google";
import { Toaster } from "@/components/toaster";
import { NETWORK } from "@/lib/mode";
import { Providers } from "./providers";
import "./globals.css";

// Brand typeface — Expose (Fontshare). Static weights for reliable rendering;
// used across the whole app (theme.css maps --font-sans/--font-mono to it,
// globals.css pins it on html/body).
const expose = localFont({
  src: [
    { path: "./fonts/Expose-Regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/Expose-Medium.woff2", weight: "500", style: "normal" },
    { path: "./fonts/Expose-Bold.woff2", weight: "700", style: "normal" },
    { path: "./fonts/Expose-Black.woff2", weight: "900", style: "normal" },
  ],
  variable: "--font-expose",
  display: "swap",
});

// Mono accent typeface — Space Mono. Used for labels, handles, timestamps,
// tickers and eyebrows (theme.css maps --font-mono to it).
const spaceMono = Space_Mono({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-space-mono",
  display: "swap",
});

const SHARE_TITLE = "ReeF: dollars you can send, cash out, gift and lend";
const SHARE_TEXT = "A dollar wallet on Sui that opens with your fingerprint or face. No network fee to send dollars, and naira goes to your own bank account.";

export const metadata: Metadata = {
  // Absolute base for the link-preview image URLs (og/twitter file convention): the address people really use.
  metadataBase: new URL(NETWORK === "mainnet" ? "https://intodreef.xyz" : "https://reef-web-one.vercel.app"),
  title: "ReeF",
  description: SHARE_TEXT,
  openGraph: {
    title: SHARE_TITLE,
    description: SHARE_TEXT,
    siteName: "ReeF",
    type: "website",
    // Each page's own.
    url: "./",
  },
  twitter: {
    card: "summary_large_image",
    title: SHARE_TITLE,
    description: SHARE_TEXT,
  },
};

// Dark mode exists for the wallet. Its class goes on <html> before anything paints, so a dark
// wallet never flashes cream: the remembered choice, or else the device's own setting.
const THEME_SCRIPT = `try{var t=localStorage.getItem("reef:theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${expose.variable} ${spaceMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-background text-ink antialiased">
        <Providers>
          {children}
          <Toaster />
        </Providers>
      </body>
    </html>
  );
}
