import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, BackHandler, Easing, Keyboard, Platform, RefreshControl, ScrollView, View, type KeyboardEvent, type NativeScrollEvent, type NativeSyntheticEvent, type StyleProp, type ViewStyle } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { stack } from "@umbra/ui/big-type";
import type { Tone } from "@umbra/ui/tones";
import { Bone as GreyBone } from "@/components/skeleton";
import type { WalletTheme } from "@/lib/wallet-theme";
import { OnPage, OnTone, paintOf, useGround } from "./ground";
import { Main, Quiet, Round } from "./parts";
import { Clock } from "./clock";
import { FAMILY, SIDE, T, WIDEST, useRoom } from "./type";

/**
 * A job: one thing to do, on its own colour (`TONE` in @umbra/ui). The coloured
 * top runs up behind the clock, says what this is, and carries the one thing
 * the screen is about as large as it goes. The rest sits under it on the page's
 * own ground, and what finishes the job is pinned to the foot of the screen,
 * under the thumb. The phone's version of the web's components/job.tsx.
 */

type AnyTone = Tone | (string & {});

/** Rounded squares inside one another, behind everything on a colour. */
export function Rings({ x = 84, y = 62 }: { x?: number; y?: number }) {
  const ring = (out: number, alpha: number) => ({ position: "absolute", left: -out, top: -out, width: 270 + out * 2, height: 270 + out * 2, borderRadius: 80 + out, backgroundColor: `rgba(255,255,255,${alpha})` }) as const;
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: `${x}%`, top: `${y}%`, width: 270, height: 270, transform: [{ translateX: -135 }, { translateY: -135 }] }}>
      <View style={ring(170, 0.07)} />
      <View style={ring(84, 0.1)} />
      <View style={ring(34, 0.13)} />
      <View style={ring(0, 0.16)} />
    </View>
  );
}

const EASE = Easing.bezier(0.22, 1, 0.36, 1);

/** What a new step brings comes in from a little below. The first thing on a screen is simply there: the screen itself came in. */
export function StepIn({ id, children, style, always = false }: { id: string; children: ReactNode; style?: StyleProp<ViewStyle>; always?: boolean }) {
  const at = useRef(new Animated.Value(always ? 0 : 1)).current;
  const was = useRef(always ? null : id);
  useLayoutEffect(() => {
    if (was.current === id) return;
    was.current = id;
    at.setValue(0);
    Animated.timing(at, { toValue: 1, duration: 450, easing: EASE, useNativeDriver: true }).start();
  }, [at, id]);
  return (
    <Animated.View key={id} style={[style, { opacity: at, transform: [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/**
 * How much of the screen's foot the phone's own keyboard takes, over what a
 * screen already keeps free there; 0 while it is away. (React Native's own
 * KeyboardAvoidingView leaves a gap behind on an edge-to-edge Android screen.)
 */
export function useKeyboardRoom(): number {
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const set = (read: (e: KeyboardEvent) => number) => (e: KeyboardEvent) => {
      if (ios) Keyboard.scheduleLayoutAnimation(e);
      setHeight(read(e));
    };
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", set((e) => e.endCoordinates.height));
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", set(() => 0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  // An iPhone counts the strip under its home bar as part of the keyboard; Android doesn't.
  return height ? Math.max(0, height - (Platform.OS === "ios" ? insets.bottom : 0)) : 0;
}

/** Whether the phone's own keyboard is up: the number pad makes way for it. */
export const useKeyboard = () => useKeyboardRoom() > 0;

/** The phone's own back button, while this screen is the one being looked at. */
export function useBack(back: (() => void) | undefined) {
  const latest = useRef(back);
  latest.current = back;
  const on = Boolean(back);
  useFocusEffect(
    useCallback(() => {
      if (!on) return;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        latest.current?.();
        return true;
      });
      return () => sub.remove();
    }, [on]),
  );
}

/** Out of this screen: to the one before, or home when it was opened from outside. */
export function useLeave(): () => void {
  const router = useRouter();
  return useCallback(() => (router.canGoBack() ? router.back() : router.replace("/" as never)), [router]);
}

/** All the way home, whatever was opened on the way here, so the phone's back button doesn't lead into it again. */
export function useHome(): () => void {
  const router = useRouter();
  return useCallback(() => {
    if (router.canDismiss()) router.dismissAll();
    router.replace("/" as never);
  }, [router]);
}

export function Job({
  tone,
  title,
  note,
  right,
  top,
  children,
  foot,
  onBack,
  held = false,
  step = "",
  quiet = false,
  refreshing = false,
  onRefresh,
  seam,
  nav,
}: {
  tone: AnyTone;
  title: string;
  /** a few words under the title */
  note?: string;
  /** at the far end of the title's line */
  right?: ReactNode;
  /** the coloured part: the one thing this is about */
  top: ReactNode;
  /** what goes with it, on the page's own ground; without it the colour fills the screen */
  children?: ReactNode;
  /** pinned to the foot of the screen: the number pad, and the button */
  foot?: ReactNode;
  /** back to the step before, instead of out */
  onBack?: () => void;
  /** something is on its way that can't be walked away from: no way back until it is done */
  held?: boolean;
  /** which step this is: a new one starts at its top, and comes in */
  step?: string;
  /** the title is only read out: what is below says it larger. There is no way back then either. */
  quiet?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** something on the line where the colour ends: what turns a swap round */
  seam?: ReactNode;
  /** the nav bar, on a screen that has one */
  nav?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const page = useGround();
  const leave = useLeave();
  const keyboard = useKeyboardRoom();
  const scroll = useRef<ScrollView>(null);
  const paint = paintOf(tone);
  const alone = children === undefined || children === null || children === false;
  useBack(held ? () => undefined : onBack);

  const was = useRef(step);
  useEffect(() => {
    if (was.current === step) return;
    was.current = step;
    scroll.current?.scrollTo({ y: 0, animated: false });
    AccessibilityInfo.announceForAccessibility(title);
  }, [step, title]);

  // Typing in the last field: an answer that comes up under it (who a name belongs to, what is wrong with it) is brought into view.
  const atEnd = useRef(false);
  const [moved, setMoved] = useState(false);
  const onScroll = ({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) => {
    atEnd.current = e.contentOffset.y + e.layoutMeasurement.height >= e.contentSize.height - 40;
    setMoved(e.contentOffset.y > 1);
  };

  const under = Math.max(insets.bottom, 10) + 8;
  const feet = foot ? <View style={{ paddingHorizontal: SIDE, paddingTop: 10, paddingBottom: under, gap: 10, width: "100%", maxWidth: WIDEST, alignSelf: "center" }}>{foot}</View> : null;

  return (
    <View style={{ flex: 1, backgroundColor: alone ? paint : page.paint }}>
      <Clock />
      {alone ? <Rings /> : null}
      <View style={{ flex: 1, paddingBottom: keyboard }}>
        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={48}
          onScroll={onScroll}
          onContentSizeChange={() => {
            if (keyboard > 0 && atEnd.current) scroll.current?.scrollToEnd({ animated: true });
          }}
          overScrollMode={onRefresh ? "auto" : "never"}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: foot ? 0 : under + (nav ? 84 : 0) }}
          refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={["#15151a"]} progressBackgroundColor={paint} tintColor="#15151a" progressViewOffset={insets.top} /> : undefined}
        >
          <OnTone tone={tone}>
            {/* pulled down past its top, it is still the colour */}
            {alone ? null : <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: -900, height: 940, backgroundColor: paint }} />}
            <View style={{ backgroundColor: alone ? undefined : paint, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, overflow: "hidden", flexGrow: alone ? 1 : 0, paddingTop: insets.top + 8, paddingBottom: alone ? 0 : 20 }}>
              {alone ? null : <Rings />}
              <View style={{ width: "100%", maxWidth: WIDEST, alignSelf: "center", paddingHorizontal: SIDE, flexGrow: alone ? 1 : 0 }}>
                {quiet ? null : (
                  <View style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 }}>
                    <Round icon="back" label="Back" disabled={held} onPress={onBack ?? leave} />
                    <View style={{ flex: 1 }}>
                      <T w="black" size={24} track={-0.035} numberOfLines={1} accessibilityRole="header">
                        {title}
                      </T>
                      {note ? (
                        <T w="bold" size={13.5} numberOfLines={1} lh={1.2}>
                          {note}
                        </T>
                      ) : null}
                    </View>
                    {right}
                  </View>
                )}
                <StepIn id={step} style={alone ? { flexGrow: 1, paddingTop: 20 } : { paddingTop: 18 }}>
                  {top}
                </StepIn>
              </View>
            </View>
            {alone && feet ? feet : null}
          </OnTone>
          {alone ? null : (
            <View style={{ width: "100%", maxWidth: WIDEST, alignSelf: "center", paddingHorizontal: SIDE, paddingTop: seam ? 34 : 22, paddingBottom: 18, flexGrow: 1 }}>
              {seam ? <View style={{ position: "absolute", top: -28, left: 0, right: 0, alignItems: "center", zIndex: 5 }}>{seam}</View> : null}
              <StepIn id={step}>{children}</StepIn>
            </View>
          )}
        </ScrollView>
        {alone ? null : feet}
      </View>
      {/* What scrolls never runs under the clock: that strip stays the colour. At rest there is nothing to hide, and the rings run on to the top. */}
      {alone || !moved ? null : <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: insets.top, backgroundColor: paint }} />}
      {nav}
    </View>
  );
}

/** A few words as large as they go over up to three lines, in their natural shape. `tall` is how much of the width they may stand high. */
export function Words({ children, tall = 78, room }: { children: string; tall?: number; room?: number }) {
  const g = useGround();
  const page = useRoom();
  const set = stack(children, tall);
  const size = Math.floor((set.size / 100) * (room ?? page));
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={children} style={{ paddingTop: set.over * size, paddingBottom: set.under * size }}>
      {set.lines.map((line, i) => (
        <T key={i} w="black" size={size} lh={set.height} track={-0.018} numberOfLines={1} ellipsizeMode="clip" allowFontScaling={false} style={{ fontFamily: FAMILY.black, color: g.ink, paddingRight: size * 0.05, marginRight: -size * 0.05 }}>
          {line}
        </T>
      ))}
    </View>
  );
}

/** A large sentence: what can't be done right now, or what this is about. */
export const Sentence = ({ children, size = 38, style }: { children: ReactNode; size?: number; style?: StyleProp<ViewStyle> }) => (
  <View style={style}>
    <T w="black" size={size} lh={1.02} track={-0.03} accessibilityRole="header">
      {children}
    </T>
  </View>
);

/** A grey shape where something will be, on whatever this stands on. */
export function Bone({ width, height = 14, radius = 7, style }: { width: number | `${number}%`; height?: number; radius?: number; style?: ViewStyle }) {
  const g = useGround();
  return <GreyBone t={{ dark: g.paint === "#000000" } as WalletTheme} width={width} height={height} radius={radius} style={style} />;
}

/** A job still loading: its colour and its name are there at once, and grey shapes hold the places. */
export function JobSkeleton({ tone, title, note, children }: { tone: AnyTone; title: string; note?: string; children?: ReactNode }) {
  return (
    <Job
      tone={tone}
      title={title}
      note={note}
      step="loading"
      top={
        <View accessibilityLabel="Loading">
          <Bone width="62%" height={112} radius={28} />
          <Bone width={160} height={16} radius={8} style={{ marginTop: 18 }} />
          <View style={{ flexDirection: "row", gap: 8, marginTop: 18 }}>
            {[0, 1, 2].map((i) => (
              <Bone key={i} width="31%" height={44} radius={22} />
            ))}
          </View>
        </View>
      }
    >
      {children ?? (
        <>
          <Bone width={64} height={18} radius={9} />
          <Bone width="100%" height={58} radius={20} style={{ marginTop: 12 }} />
          <Bone width="100%" height={66} radius={22} style={{ marginTop: 12 }} />
        </>
      )}
    </Job>
  );
}

/** A job that can't be done right now: why, in one large sentence, and what to do about it. */
export function JobStuck({ tone, title, note, children, body, onRetry, action }: { tone: AnyTone; title: string; note?: string; children: string; body?: ReactNode; onRetry?: () => void; action?: ReactNode }) {
  return (
    <Job
      tone={tone}
      title={title}
      note={note}
      step="stuck"
      top={
        <View style={{ flexGrow: 1, justifyContent: "flex-end", paddingBottom: 8 }}>
          <Sentence>{children}</Sentence>
          {typeof body === "string" ? (
            <T size={17} lh={1.35} style={{ marginTop: 14 }}>
              {body}
            </T>
          ) : (
            body
          )}
        </View>
      }
      foot={
        onRetry || action ? (
          <>
            {onRetry ? <Main label="Try again" onPress={onRetry} /> : null}
            {action}
          </>
        ) : undefined
      }
    />
  );
}

export { Main, OnPage, OnTone, Quiet };
