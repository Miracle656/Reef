import { useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { MONO, Spinner } from "./ui";

/**
 * Signed-out welcome — "the beach party is on". Aqua→deep-blue gradient,
 * the walrus mascot, and a single white Continue-with-Google button
 * (zkLogin via Enoki; Apple is a teaser for later).
 */
export function Welcome({
  onGoogle,
  loading,
  configured,
  passkey,
}: {
  onGoogle: () => void;
  loading: boolean;
  configured: boolean;
  /** the wallet build: sign in with a passkey instead of Google */
  passkey?: { create: () => Promise<void>; open: () => Promise<void> };
}) {
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<void>) => () => {
    setError(null);
    action().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  };
  return (
    <LinearGradient
      colors={["#7CFCD8", "#18C2C2", "#0A84FF", "#073A7D"]}
      locations={[0, 0.3, 0.66, 1]}
      start={{ x: 0.4, y: 0 }}
      end={{ x: 0.6, y: 1 }}
      style={{ flex: 1, alignItems: "center", justifyContent: "space-between", paddingTop: 96, paddingBottom: 46, paddingHorizontal: 28, overflow: "hidden" }}
    >
      <StatusBar style="light" />
      {/* soft bubbles */}
      <View style={{ position: "absolute", top: 120, left: -60, width: 240, height: 240, borderRadius: 120, backgroundColor: "rgba(255,255,255,.14)" }} />
      <View style={{ position: "absolute", bottom: 180, right: -50, width: 180, height: 180, borderRadius: 90, backgroundColor: "rgba(255,255,255,.10)" }} />

      <Text style={{ fontFamily: MONO, fontSize: 11, letterSpacing: 2.4, textTransform: "uppercase", color: "rgba(255,255,255,.85)" }}>
        {passkey ? "Your dollars · on Sui" : "Sui-native · walletless"}
      </Text>

      <View style={{ alignItems: "center", gap: 18 }}>
        {/* the walrus mascot + the web wordmark, tinted white for the gradient */}
        <Image
          source={require("../assets/reef-logo.png")}
          style={{
            width: 170,
            height: 198,
            resizeMode: "contain",
            shadowColor: "#000",
            shadowOffset: { width: 0, height: 18 },
            shadowOpacity: 0.28,
            shadowRadius: 30,
          }}
        />
        <Image
          source={require("../assets/reef-wordmark.png")}
          style={{ width: 176, height: 50, resizeMode: "contain", tintColor: "#ffffff" }}
        />
        <Text style={{ fontFamily: MONO, fontSize: 12, letterSpacing: 1.9, textTransform: "uppercase", color: "rgba(255,255,255,.9)" }}>
          The beach party is on
        </Text>
      </View>

      {passkey ? (
        <View style={{ width: "100%", alignItems: "center", gap: 14 }}>
          <Pressable
            onPress={run(passkey.create)}
            disabled={loading}
            style={{
              width: "100%",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 11,
              backgroundColor: "#ffffff",
              paddingVertical: 17,
              borderRadius: 18,
              opacity: loading ? 0.7 : 1,
              shadowColor: "#000",
              shadowOffset: { width: 0, height: 14 },
              shadowOpacity: 0.18,
              shadowRadius: 30,
              elevation: 8,
            }}
          >
            {loading ? <Spinner /> : <Ionicons name="finger-print" size={22} color="#15151A" />}
            <Text style={{ fontFamily: "Expose-Bold", fontSize: 17, color: "#15151A" }}>Create my wallet</Text>
          </Pressable>

          <Pressable
            onPress={run(passkey.open)}
            disabled={loading}
            style={{
              width: "100%",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              backgroundColor: "rgba(255,255,255,.16)",
              borderWidth: 1,
              borderColor: "rgba(255,255,255,.3)",
              paddingVertical: 15,
              borderRadius: 18,
              opacity: loading ? 0.7 : 1,
            }}
          >
            <Ionicons name="key-outline" size={18} color="#fff" />
            <Text style={{ fontFamily: "Expose-Bold", fontSize: 16, color: "#fff" }}>I already have a wallet</Text>
          </Pressable>

          {error ? (
            <Text style={{ fontSize: 13.5, lineHeight: 19, color: "#fff", textAlign: "center", backgroundColor: "rgba(0,0,0,.28)", padding: 12, borderRadius: 14, overflow: "hidden" }}>{error}</Text>
          ) : null}

          <Text style={{ fontFamily: MONO, fontSize: 10, letterSpacing: 0.8, color: "rgba(255,255,255,.78)", textAlign: "center", lineHeight: 17, marginTop: 2 }}>
            No password · no seed phrase · self-custodial{"\n"}opens with your fingerprint, face or screen lock
          </Text>
          <Text style={{ fontFamily: "Expose", fontSize: 12, color: "rgba(255,255,255,.75)", marginTop: 6 }}>
            from <Text style={{ fontFamily: "Expose-Black", color: "#fff" }}>Divinity Labs</Text>
          </Text>
        </View>
      ) : (
        <View style={{ width: "100%", alignItems: "center", gap: 16 }}>
          <Pressable
            onPress={onGoogle}
            disabled={!configured || loading}
            // static style object — style-as-function gets dropped under our
            // NativeWind setup (same reason ui.tsx Button keeps visuals static)
            style={{
              width: "100%",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 11,
              backgroundColor: "#ffffff",
              paddingVertical: 17,
              borderRadius: 18,
              opacity: !configured || loading ? 0.7 : 1,
              shadowColor: "#000",
              shadowOffset: { width: 0, height: 14 },
              shadowOpacity: 0.18,
              shadowRadius: 30,
              elevation: 8,
            }}
          >
            {loading ? (
              <Spinner />
            ) : (
              <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: "#15151A", alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: "Expose-Black", fontSize: 14, color: "#fff" }}>G</Text>
              </View>
            )}
            <Text style={{ fontFamily: "Expose-Bold", fontSize: 17, color: "#15151A" }}>
              {configured ? "Continue with Google" : "Sign-in not configured"}
            </Text>
          </Pressable>

          <View
            style={{
              width: "100%",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              backgroundColor: "rgba(255,255,255,.16)",
              borderWidth: 1,
              borderColor: "rgba(255,255,255,.3)",
              paddingVertical: 14,
              borderRadius: 18,
              opacity: 0.9,
            }}
          >
            <Ionicons name="logo-apple" size={18} color="#fff" />
            <Text style={{ fontFamily: "Expose-Medium", fontSize: 15, color: "#fff" }}>Continue with Apple</Text>
            <Text style={{ fontFamily: MONO, fontSize: 9, color: "rgba(255,255,255,.7)", letterSpacing: 1 }}>SOON</Text>
          </View>

          <Text style={{ fontFamily: MONO, fontSize: 10, letterSpacing: 0.8, color: "rgba(255,255,255,.78)", textAlign: "center", lineHeight: 17, marginTop: 4 }}>
            No seed phrase · no gas · self-custodial{"\n"}secured by zkLogin · Enoki
          </Text>
        </View>
      )}
    </LinearGradient>
  );
}
