import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, Modal, PanResponder, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Tone } from "@umbra/ui/tones";
import { Rings, useKeyboardRoom } from "./job";
import { OnPage, OnTone, paintOf, useGround } from "./ground";
import { Round } from "./parts";
import { SIDE, T, WIDEST } from "./type";

/**
 * A pop-up: it rises from the foot of the screen, and is pulled down, tapped
 * beside or left with the phone's back button to close it. Its top is on a
 * colour, like the screens; what goes with it is on the page's own ground.
 * With no `children` the colour fills it.
 */
export function Sheet({ open, onClose, tone, title, top, children, foot, held = false }: { open: boolean; onClose: () => void; tone: Tone | (string & {}); title: string; top?: ReactNode; children?: ReactNode; foot?: ReactNode; /** something is on its way: it can't be closed until that is done */ held?: boolean }) {
  const { height } = useWindowDimensions();
  const keyboard = useKeyboardRoom();
  const y = useRef(new Animated.Value(height)).current;
  const [shown, setShown] = useState(open);
  const close = useRef(onClose);
  close.current = held ? () => undefined : onClose;

  useEffect(() => {
    if (open) {
      setShown(true);
      Animated.spring(y, { toValue: 0, speed: 14, bounciness: 3, useNativeDriver: true }).start();
    } else {
      Animated.timing(y, { toValue: height, duration: 230, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(({ finished }) => finished && setShown(false));
    }
  }, [height, open, y]);

  const pull = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 5 && g.dy > Math.abs(g.dx),
        onPanResponderMove: (_, g) => y.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_, g) => {
          if (g.dy > 120 || g.vy > 0.9) close.current();
          Animated.spring(y, { toValue: 0, speed: 16, bounciness: 4, useNativeDriver: true }).start();
        },
        onPanResponderTerminate: () => Animated.spring(y, { toValue: 0, useNativeDriver: true }).start(),
      }),
    [y],
  );

  return (
    <Modal visible={shown} transparent statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={() => close.current()}>
      <OnPage>
        <Animated.View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "#000", opacity: y.interpolate({ inputRange: [0, height], outputRange: [0.62, 0], extrapolate: "clamp" }) }}>
          <Pressable accessibilityLabel="Close" style={{ flex: 1 }} onPress={() => close.current()} />
        </Animated.View>
        <View pointerEvents="box-none" style={{ flex: 1, justifyContent: "flex-end", alignItems: "center", paddingBottom: keyboard }}>
          <Animated.View style={{ width: "100%", maxWidth: WIDEST, maxHeight: (height - keyboard) * 0.92, transform: [{ translateY: y }] }}>
            <Body tone={tone} title={title} top={top} foot={foot} onClose={() => close.current()} pull={pull.panHandlers} held={held}>
              {children}
            </Body>
          </Animated.View>
        </View>
      </OnPage>
    </Modal>
  );
}

function Body({ tone, title, top, children, foot, onClose, pull, held }: { tone: string; title: string; top?: ReactNode; children?: ReactNode; foot?: ReactNode; onClose: () => void; pull: object; held: boolean }) {
  const page = useGround();
  const insets = useSafeAreaInsets();
  const paint = paintOf(tone);
  const alone = children === undefined || children === null || children === false;
  const under = Math.max(insets.bottom, 12) + 8;
  const feet = foot ? <View style={{ paddingHorizontal: SIDE, paddingTop: 10, paddingBottom: under, gap: 10 }}>{foot}</View> : null;
  return (
    <View style={{ flexShrink: 1, overflow: "hidden", borderTopLeftRadius: 34, borderTopRightRadius: 34, backgroundColor: alone ? paint : page.paint }}>
      <ScrollView bounces={false} overScrollMode="never" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={{ flexGrow: 0 }}>
        <OnTone tone={tone}>
          <View style={{ backgroundColor: paint, overflow: "hidden", paddingHorizontal: SIDE, paddingBottom: alone && !foot ? under : 20, borderBottomLeftRadius: alone ? 0 : 34, borderBottomRightRadius: alone ? 0 : 34 }}>
            <Rings />
            <View {...pull} style={{ paddingTop: 10, paddingBottom: 4 }}>
              <View style={{ alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: "rgba(21,21,26,0.2)" }} />
              <View style={{ minHeight: 48, marginTop: 6, flexDirection: "row", alignItems: "center", gap: 12 }}>
                <T w="black" size={24} track={-0.035} style={{ flex: 1 }} accessibilityRole="header">
                  {title}
                </T>
                <Round icon="close" label="Close" onPress={onClose} disabled={held} />
              </View>
            </View>
            {top}
          </View>
        </OnTone>
        {alone ? null : <View style={{ paddingHorizontal: SIDE, paddingTop: 20, paddingBottom: foot ? 14 : under }}>{children}</View>}
      </ScrollView>
      {alone && feet ? <OnTone tone={tone}>{feet}</OnTone> : feet}
    </View>
  );
}
