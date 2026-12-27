import "@/lib/crypto-polyfill";
import { FONTS } from "@/lib/letters";
import "../global.css";
import { useState } from "react";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { Ionicons } from "@expo/vector-icons";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "@/lib/auth";
import { useWalletTheme } from "@/lib/wallet-theme";
import { MessagingProvider } from "@/lib/messaging/provider";
import { Splash } from "@/components/splash";
import { Toaster } from "@/components/toaster";

// The phone's launch picture stays until the opening stands behind it as the same picture (components/splash.tsx), and then goes at once: left to itself it goes too soon, onto an empty window, and fades over a mark that is already moving.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);
SplashScreen.setOptions({ duration: 0, fade: false });

const queryClient = new QueryClient();

/** The places in the nav bar: going between them is a change of place, not a step deeper, so they fade instead of sliding in. */
const PLACES = ["index", "feed", "activity", "apps", "profile"] as const;

function Screens() {
  const theme = useWalletTheme();
  return (
    <Stack screenOptions={{ headerShown: false, animation: "ios_from_right", contentStyle: { backgroundColor: theme.background } }}>
      {PLACES.map((name) => (
        <Stack.Screen key={name} name={name} options={{ animation: "fade" }} />
      ))}
    </Stack>
  );
}

export default function RootLayout() {
  const [loaded] = useFonts({
    ...FONTS,
    // Preload the icon font — lazy auto-load fails silently under our Metro
    // package-exports config, leaving blank glyphs.
    ...Ionicons.font,
  });
  const [splashGone, setSplashGone] = useState(false);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MessagingProvider>
            <StatusBar style="dark" />
            {loaded ? <Screens /> : null}
            <Toaster />
            {!splashGone ? <Splash ready={loaded} onDone={() => setSplashGone(true)} /> : null}
          </MessagingProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
