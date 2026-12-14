import { useEffect, useRef, useState } from "react";
import { Linking, Modal, Pressable, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { payRequest, wallet } from "@umbra/core";
import { walletConfig } from "@/lib/config";

/** A shop order's link (`…/wallet/pay?order=<id>`): the query to open the Pay screen with, or null. */
function orderFromScan(scanned: string): string | null {
  const v = scanned.trim();
  if (v.length > 600 || !/^https?:\/\//i.test(v)) return null;
  try {
    const url = new URL(v);
    const id = url.searchParams.get("order") ?? "";
    return url.pathname.replace(/\/+$/, "") === payRequest.PAY_PATH && /^[0-9a-f]{32}$/.test(id) ? `order=${id}` : null;
  } catch {
    return null;
  }
}

/**
 * The camera, looking for a wallet's QR code. It hands back an address or a
 * .sui name to put in "To" and nothing else: a code can't set an amount, and a
 * code for another network is refused here instead of ending up in the field.
 * The person still reviews the address before anything is signed.
 */
export function QrScanner({ open, onClose, onFound, onRequest }: { open: boolean; onClose: () => void; onFound: (recipient: string) => void; /** a payment request was scanned: the query to open the Pay screen with */ onRequest?: (query: string) => void }) {
  const insets = useSafeAreaInsets();
  const [permission, ask] = useCameraPermissions();
  const [refused, setRefused] = useState<string | null>(null);
  const done = useRef(false);

  useEffect(() => {
    if (!open) return;
    done.current = false;
    setRefused(null);
    // Opening the scanner is the tap that asks for the camera, the first time.
    if (permission && !permission.granted && permission.canAskAgain) void ask();
  }, [open, permission?.granted, permission?.canAskAgain]); // eslint-disable-line react-hooks/exhaustive-deps

  const scanned = (data: string) => {
    if (done.current) return;
    // A request for payment (a shop's code) opens the Pay screen, where it is read and checked again.
    const asked = onRequest && walletConfig ? payRequest.payRequestFromScan(data, walletConfig) ?? orderFromScan(data) : null;
    if (asked) {
      done.current = true;
      return onRequest!(asked);
    }
    const recipient = wallet.recipientFromScan(data);
    if (!recipient) {
      setRefused("That code isn't a Sui address or a .sui name.");
      return;
    }
    done.current = true;
    onFound(recipient);
  };

  const pill = { height: 50, paddingHorizontal: 24, borderRadius: 25, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" } as const;

  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        {open && permission?.granted ? (
          <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={({ data }) => scanned(data)} />
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32, gap: 16 }}>
            <Ionicons name="camera-outline" size={44} color="#fff" />
            <Text style={{ fontFamily: "Expose-Black", fontSize: 22, color: "#fff", textAlign: "center" }}>ReeF needs the camera to scan a code</Text>
            <Text style={{ fontSize: 14, lineHeight: 20, color: "rgba(255,255,255,.75)", textAlign: "center" }}>
              It is only used while this screen is open, to read a wallet&apos;s QR code. Nothing is recorded or kept.
            </Text>
            {permission && !permission.granted ? (
              <Pressable onPress={() => (permission.canAskAgain ? void ask() : void Linking.openSettings())} style={pill}>
                <Text style={{ fontFamily: "Expose-Black", fontSize: 15, color: "#0b0b0f" }}>{permission.canAskAgain ? "Allow the camera" : "Open settings"}</Text>
              </Pressable>
            ) : null}
          </View>
        )}

        {/* the frame to hold the code in, and what happened to the last one seen */}
        {permission?.granted ? (
          <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
            <View style={{ width: 248, height: 248, borderRadius: 30, borderWidth: 3, borderColor: "#fff" }} />
            <Text style={{ marginTop: 22, paddingHorizontal: 32, fontFamily: "Expose-Bold", fontSize: 15, color: "#fff", textAlign: "center", textShadowColor: "rgba(0,0,0,.7)", textShadowRadius: 6 }}>
              {refused ?? "Point the camera at a wallet's QR code"}
            </Text>
          </View>
        ) : null}

        <View style={{ position: "absolute", top: insets.top + 10, left: 16, right: 16, height: 44, alignItems: "center", justifyContent: "center" }}>
          <Pressable accessibilityLabel="Close" onPress={onClose} hitSlop={10} style={{ position: "absolute", left: 0, width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(0,0,0,.55)", alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="close" size={22} color="#fff" />
          </Pressable>
          <Text style={{ fontFamily: "Expose-Bold", fontSize: 17, color: "#fff", textShadowColor: "rgba(0,0,0,.7)", textShadowRadius: 6 }}>Scan a code</Text>
        </View>
      </View>
    </Modal>
  );
}
