import { useEffect, useRef, useState } from "react";
import { Animated, AppState, Linking, Modal, StyleSheet, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { wallet } from "@umbra/core";
import { TONE } from "@umbra/ui/tones";
import { Main, OnTone, Rings, Round, SIDE, Sentence, T } from "@/components/kit";
import { screenFor } from "@/lib/scanned";
import { touch } from "@/lib/touch";

/** how round the foot of a screen's coloured top is */
const ROUND = 34;

interface Found {
  onClose: () => void;
  /** an address or a .sui name, to put in "To" */
  onFound: (recipient: string) => void;
  /** the code was one of ReeF's own links: the screen it opens */
  onOpen: (screen: string) => void;
}

/**
 * The camera, looking for a wallet's QR code. It hands back an address or a
 * .sui name to put in "To", or the screen that a request to be paid or a money
 * link opens, where it is read and checked. A code for another network is
 * refused here instead of ending up in the field, and none can fill in how much
 * to send. The address is still shown for review before anything is signed.
 */
export function QrScanner({ open, ...found }: { open: boolean } & Found) {
  return (
    <Modal visible={open} animationType="slide" onRequestClose={found.onClose} statusBarTranslucent navigationBarTranslucent>
      <OnTone tone="send">
        <Looking {...found} />
      </OnTone>
    </Modal>
  );
}

function Looking({ onClose, onFound, onOpen }: Found) {
  const [permission, ask, look] = useCameraPermissions();
  const [state, setState] = useState<"starting" | "scanning" | "none">("starting");
  const [refused, setRefused] = useState(false);
  const asked = useRef(false);
  const done = useRef(false);
  const last = useRef("");
  const away = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Opening the scanner is the tap that asks for the camera, the first time.
  useEffect(() => {
    if (!permission || permission.granted || !permission.canAskAgain || asked.current) return;
    asked.current = true;
    void ask();
  }, [permission, ask]);

  // Back from the phone's settings, where it may have been allowed.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (now) => {
      if (now === "active") void look();
    });
    return () => sub.remove();
  }, [look]);

  useEffect(() => () => clearTimeout(away.current), []);

  const read = (code: string) => {
    if (done.current) return;
    const screen = screenFor(code);
    const recipient = screen ? null : wallet.recipientFromScan(code);
    if (screen || recipient) {
      done.current = true;
      touch.done();
      return screen ? onOpen(screen) : onFound(recipient!);
    }
    // The same code is read again and again while the camera sees it: it is refused once, and that is taken back a moment after it is gone.
    if (last.current !== code) touch.wrong();
    last.current = code;
    setRefused(true);
    clearTimeout(away.current);
    away.current = setTimeout(() => {
      last.current = "";
      setRefused(false);
    }, 2_500);
  };

  if (permission && !permission.granted) {
    return (
      <Blocked onClose={onClose} title="ReeF needs the camera to scan a code" button={permission.canAskAgain ? "Allow the camera" : "Open settings"} onPress={() => void (permission.canAskAgain ? ask() : Linking.openSettings())}>
        It is only used while this screen is open, to read a wallet&apos;s QR code. Nothing is recorded or kept. You can also paste or type the address.
      </Blocked>
    );
  }
  if (state === "none") {
    return (
      <Blocked onClose={onClose} title="The camera didn't start" button="Go back" onPress={onClose}>
        Another app may be using it, or this phone has none. Paste or type the address instead.
      </Blocked>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: "#15151a" }}>
      {permission ? <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onCameraReady={() => setState("scanning")} onMountError={() => setState("none")} onBarcodeScanned={({ data }) => read(data)} /> : null}
      <View style={{ zIndex: 1, overflow: "hidden", paddingBottom: 20, borderBottomLeftRadius: ROUND, borderBottomRightRadius: ROUND, backgroundColor: TONE.send }}>
        <Rings />
        <Head onClose={onClose} />
        <View accessibilityLiveRegion="polite" style={{ minHeight: 64, marginTop: 14, paddingHorizontal: SIDE }}>
          <T w="black" size={30} lh={1.05} track={-0.03} color={refused ? "danger" : "ink"}>
            {state === "starting" ? "Starting the camera…" : refused ? "That code isn't a Sui address or a .sui name." : "Point the camera at a wallet's QR code"}
          </T>
        </View>
      </View>
      <Frame on={state === "scanning"} />
    </View>
  );
}

function Head({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ marginTop: insets.top + 8, minHeight: 44, paddingHorizontal: SIDE, flexDirection: "row", alignItems: "center", gap: 12 }}>
      <T w="black" size={24} track={-0.035} accessibilityRole="header" style={{ flex: 1 }}>
        Scan a code
      </T>
      <Round icon="close" label="Close" onPress={onClose} />
    </View>
  );
}

/** Where to hold the code: the picture is dimmed around a window with four corners in the colour of sending, which close in on it once the camera sees. */
function Frame({ on }: { on: boolean }) {
  const insets = useSafeAreaInsets();
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const near = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (on) Animated.spring(near, { toValue: 1, speed: 9, bounciness: 7, useNativeDriver: true }).start();
  }, [near, on]);
  // A whole pixel over the edge: a width that isn't one is rounded down, and the picture would show past it.
  const width = Math.ceil(room.width) + 1;
  const height = Math.ceil(room.height) + 1;
  const side = Math.min(320, room.width - 56);
  const left = (room.width - side) / 2;
  // In the middle of what is seen of the picture: it starts under the coloured top, and ends over the phone's own bar.
  const top = ROUND + (room.height - ROUND - insets.bottom - side) / 2;
  const r = side * 0.14;
  const flat = side - r * 2;
  return (
    <View pointerEvents="none" style={{ flex: 1, marginTop: -ROUND }} onLayout={(e) => setRoom(e.nativeEvent.layout)}>
      {room.width ? (
        <>
          <Svg width={width} height={height} style={{ position: "absolute" }}>
            <Path fill="rgba(21,21,26,0.62)" fillRule="evenodd" d={`M0 0H${width}V${height}H0ZM${left + r} ${top}h${flat}a${r} ${r} 0 0 1 ${r} ${r}v${flat}a${r} ${r} 0 0 1 ${-r} ${r}h${-flat}a${r} ${r} 0 0 1 ${-r} ${-r}v${-flat}a${r} ${r} 0 0 1 ${r} ${-r}Z`} />
          </Svg>
          <Animated.View style={{ position: "absolute", left, top, width: side, height: side, opacity: near.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }), transform: [{ scale: near.interpolate({ inputRange: [0, 1], outputRange: [1.14, 1] }) }] }}>
            <Svg width={side} height={side} viewBox="0 0 100 100" fill="none">
              <Path stroke={TONE.send} strokeWidth={3.4} strokeLinecap="round" d="M2 26V16A14 14 0 0 1 16 2h10M74 2h10a14 14 0 0 1 14 14v10M98 74v10a14 14 0 0 1-14 14H74M26 98H16A14 14 0 0 1 2 84V74" />
            </Svg>
          </Animated.View>
        </>
      ) : null}
    </View>
  );
}

/** Nothing to look through: why, and what to do about it. */
function Blocked({ onClose, title, children, button, onPress }: { onClose: () => void; title: string; children: string; button: string; onPress: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: TONE.send }}>
      <Rings />
      <Head onClose={onClose} />
      <View style={{ flex: 1, justifyContent: "flex-end", paddingHorizontal: SIDE, paddingBottom: Math.max(insets.bottom, 10) + 8 }}>
        <Sentence>{title}</Sentence>
        <T size={17} lh={1.35} style={{ marginTop: 14, marginBottom: 26 }}>
          {children}
        </T>
        <Main label={button} onPress={onPress} />
      </View>
    </View>
  );
}
