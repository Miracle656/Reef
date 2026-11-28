import { useColorScheme } from "react-native";

/** The wallet's colours on a phone, in light and in dark. The same two palettes as the web wallet. */
export interface WalletTheme {
  dark: boolean;
  background: string;
  card: string;
  cardBorder: string;
  ink: string;
  soft: string;
  faint: string;
  muted: string;
  accent: string;
  /** the balance card: sea blue in light, near-black lit with blue in dark */
  hero: readonly [string, string, string];
  /** the three layers of water on the balance card, far to near */
  waves: readonly [string, string, string];
  danger: string;
}

const light: WalletTheme = {
  dark: false,
  background: "#e7e4dc",
  card: "#f6f5f1",
  cardBorder: "rgba(21,21,26,0.10)",
  ink: "#15151a",
  soft: "#3a3a42",
  faint: "#9a9aa6",
  muted: "#e0dbd0",
  accent: "#0a84ff",
  hero: ["#0a84ff", "#0a63e6", "#0a3fae"],
  waves: ["rgba(124,252,216,0.22)", "rgba(24,194,194,0.32)", "rgba(255,255,255,0.16)"],
  danger: "#e2554a",
};

const dark: WalletTheme = {
  dark: true,
  background: "#000000",
  card: "#121214",
  cardBorder: "rgba(255,255,255,0.08)",
  ink: "#f3f3f5",
  soft: "#a7a7b2",
  faint: "#6a6a76",
  muted: "#1c1c20",
  accent: "#4da2ff",
  hero: ["#123a6b", "#0c1626", "#0b0c10"],
  waves: ["rgba(77,162,255,0.24)", "rgba(24,194,194,0.22)", "rgba(124,252,216,0.14)"],
  danger: "#ef6a60",
};

/** Follows the phone's own light or dark setting. */
export function useWalletTheme(): WalletTheme {
  return useColorScheme() === "dark" ? dark : light;
}

/** A card in the wallet's style for this theme. */
export const cardStyle = (t: WalletTheme) =>
  ({
    backgroundColor: t.card,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: t.cardBorder,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: t.dark ? 0.5 : 0.08,
    shadowRadius: 20,
    elevation: t.dark ? 0 : 3,
  }) as const;
