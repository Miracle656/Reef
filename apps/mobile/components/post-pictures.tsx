import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Modal, PanResponder, View, useWindowDimensions, type GestureResponderEvent } from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { walrus } from "@umbra/core";
import { umbraConfig } from "@/lib/config";
import { touch } from "@/lib/touch";
import { Bone, Clock, Glyph, OnPaint, Round, T, Tap, useGround } from "./kit";

/** The shape of each picture seen so far: its width over its height. Its post's own page then has the right place for it from the start. */
const shapes = new Map<string, number>();
/** When a picture last couldn't be fetched. It isn't asked for anew each time its post is scrolled past. */
const lost = new Map<string, number>();
const LOST_MS = 60_000;

const GAP = 4;

/**
 * A stored picture, in a place kept for it from the start, so nothing moves
 * when it comes. One that can't be fetched says so instead of leaving a hole,
 * and can be asked for again: the connection may have gone for a moment, or the
 * practice network, which keeps pictures for a while only, has let go of it.
 * Without `onOpen` it is inside something that is itself pressed.
 */
export function Picture({ blob, alt, width, height, onOpen, onShape }: { blob: string; alt: string; width: number | "100%"; height: number; onOpen?: () => void; onShape?: (shape: number) => void }) {
  const g = useGround();
  const [failed, setFailed] = useState(() => Date.now() - (lost.get(blob) ?? 0) < LOST_MS);
  if (failed)
    return (
      <View style={{ width, minHeight: 168, padding: 16, gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: `${g.ink}1a` }}>
        <Glyph name="picture" size={28} width={2} />
        <T w="bold" size={15} center>
          This picture can&apos;t be shown right now.
        </T>
        {onOpen ? (
          <Tap
            scale={0.95}
            onPress={() => {
              lost.delete(blob);
              setFailed(false);
            }}
            style={{ height: 44, borderRadius: 22, paddingHorizontal: 18, marginTop: 4, justifyContent: "center", backgroundColor: g.ink }}
          >
            <T w="bold" size={15} color="onInk" maxFontSizeMultiplier={1.1}>
              Try again
            </T>
          </Tap>
        ) : null}
      </View>
    );
  const image = (
    <Image
      source={{ uri: walrus.urlFor(umbraConfig, blob) }}
      accessibilityLabel={onOpen ? undefined : alt}
      contentFit="cover"
      transition={160}
      onLoad={({ source: { width: w, height: h } }) => {
        if (!w || !h) return;
        shapes.set(blob, w / h);
        onShape?.(w / h);
      }}
      onError={() => {
        lost.set(blob, Date.now());
        setFailed(true);
      }}
      style={{ width, height, backgroundColor: `${g.ink}1a` }}
    />
  );
  return onOpen ? (
    <Tap accessibilityRole="imagebutton" accessibilityLabel={alt} scale={0.985} onPress={onOpen}>
      {image}
    </Tap>
  ) : (
    image
  );
}

/** One as it is. Only the longest are cut, or one would be all there is on several screens. */
function Whole({ blob, room, ...rest }: { blob: string; alt: string; room: number; onOpen: () => void }) {
  const [shape, setShape] = useState(() => shapes.get(blob) ?? 1);
  return <Picture blob={blob} width={room} height={Math.min(room / shape, room * 2.2)} onShape={setShape} {...rest} />;
}

/**
 * A post's pictures. In a list one is a square as wide as the post, and two
 * stand side by side. `whole`: they are shown as they are, one under another.
 * Tapped, a picture opens as large as the screen.
 */
export function Pictures({ blobs, by, room, whole = false }: { blobs: readonly string[]; by: string; /** how wide their place is */ room: number; whole?: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  const many = blobs.length > 1;
  const side = many ? (room - GAP) / 2 : room;
  return (
    <>
      <View style={{ flexDirection: whole ? "column" : "row", flexWrap: whole ? "nowrap" : "wrap", gap: GAP }}>
        {blobs.map((blob, i) => {
          const each = { blob, alt: many ? `Picture ${i + 1} of ${blobs.length}, posted by ${by}` : `Picture posted by ${by}`, onOpen: () => setOpen(i) };
          return whole ? <Whole key={blob + i} room={room} {...each} /> : <Picture key={blob + i} width={side} height={side} {...each} />;
        })}
      </View>
      {open === null ? null : <Large blobs={blobs} first={open} onClose={() => setOpen(null)} />}
    </>
  );
}

// ---- as large as the screen --------------------------------------------------------

/** How close two fingers can bring a picture, and a double tap. */
const CLOSEST = 5;
const CLOSER = 2.5;
const TWICE_MS = 320;
const BLACK = "#000000";
const LIGHT = "#f3f3f5";

const between = (n: number, most: number) => Math.max(-most, Math.min(most, n));

/** Pictures on black, whole: two fingers or a double tap look closer, a pull up or down puts them away, and a swipe goes to the next. */
function Large({ blobs, first, onClose }: { blobs: readonly string[]; first: number; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { width: w, height: h } = useWindowDimensions();
  const [page, setPage] = useState(first);
  // Where everything is, as the fingers move it: the picture that is looked at, the row of them, and how far it is pulled away.
  const at = useRef({ page: first, scale: 1, x: 0, y: 0 }).current;
  const [seen, row, pull, scale, x, y] = useRef([new Animated.Value(0), new Animated.Value(-first * w), new Animated.Value(0), new Animated.Value(1), new Animated.Value(0), new Animated.Value(0)]).current as [Animated.Value, Animated.Value, Animated.Value, Animated.Value, Animated.Value, Animated.Value];

  // On Android a pop-up takes over the colour of the phone's clock as it opens, so the clock is made light first.
  const [lit, setLit] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setLit(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    if (lit) Animated.timing(seen, { toValue: 1, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [lit, seen]);
  const leave = useRef(onClose);
  leave.current = onClose;

  const { close, hands } = useMemo(() => {
    const spring = (value: Animated.Value, toValue: number) => Animated.spring(value, { toValue, speed: 18, bounciness: 3, useNativeDriver: true });
    const close = (to = 0) => Animated.parallel([Animated.timing(seen, { toValue: 0, duration: 180, useNativeDriver: true }), Animated.timing(pull, { toValue: to, duration: 180, useNativeDriver: true })]).start(() => leave.current());
    /** How far a picture this much larger can be moved before its edge comes away from the screen's. */
    const most = (s: number) => {
      const shape = shapes.get(blobs[at.page]!) ?? w / h;
      return { x: Math.max(0, (Math.min(w, h * shape) * s - w) / 2), y: Math.max(0, (Math.min(h, w / shape) * s - h) / 2) };
    };
    const put = () => {
      scale.setValue(at.scale);
      x.setValue(at.x);
      y.setValue(at.y);
    };
    const settle = (s: number) => {
      const edge = most(s);
      Object.assign(at, { scale: s, x: s === 1 ? 0 : between(at.x, edge.x), y: s === 1 ? 0 : between(at.y, edge.y) });
      Animated.parallel([spring(scale, at.scale), spring(x, at.x), spring(y, at.y)]).start();
    };
    let how: "wait" | "pinch" | "move" | "turn" | "pull" = "wait";
    let tapped = 0;
    /** where things were when this way of moving began */
    let from = { apart: 1, scale: 1, x: 0, y: 0, dx: 0, dy: 0 };
    const twice = ({ nativeEvent: e }: GestureResponderEvent) => {
      const now = Date.now();
      const again = now - tapped < TWICE_MS;
      tapped = again ? 0 : now;
      if (!again) return;
      touch.choose();
      if (at.scale > 1) return settle(1);
      // What is under the finger stays under it.
      Object.assign(at, { x: (w / 2 - e.pageX) * (CLOSER - 1), y: (h / 2 - e.pageY) * (CLOSER - 1) });
      settle(CLOSER);
    };
    const hands = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        how = "wait";
        from = { ...from, x: at.x, y: at.y, dx: 0, dy: 0 };
      },
      onPanResponderMove: ({ nativeEvent: { touches } }, g) => {
        const [a, b] = touches;
        if (a && b) {
          const apart = Math.max(1, Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY));
          const mid = { x: (a.pageX + b.pageX) / 2 - w / 2, y: (a.pageY + b.pageY) / 2 - h / 2 };
          if (how !== "pinch") {
            how = "pinch";
            pull.setValue(0);
            row.setValue(-at.page * w);
            // The point of the picture that is between the fingers stays there.
            from = { ...from, apart, scale: at.scale, x: (mid.x - at.x) / at.scale, y: (mid.y - at.y) / at.scale };
          }
          at.scale = Math.max(0.8, Math.min(CLOSEST, (from.scale * apart) / from.apart));
          at.x = mid.x - from.x * at.scale;
          at.y = mid.y - from.y * at.scale;
          return put();
        }
        // One of the two was lifted: the other goes on from here.
        if (how === "pinch") {
          how = "move";
          from = { ...from, x: at.x, y: at.y, dx: g.dx, dy: g.dy };
        }
        if (how === "wait") {
          if (Math.hypot(g.dx, g.dy) < 6) return;
          how = at.scale > 1 ? "move" : blobs.length > 1 && Math.abs(g.dx) > Math.abs(g.dy) ? "turn" : "pull";
        }
        if (how === "move") {
          const edge = most(at.scale);
          at.x = between(from.x + g.dx - from.dx, edge.x);
          at.y = between(from.y + g.dy - from.dy, edge.y);
          return put();
        }
        const last = at.page + (g.dx < 0 ? 1 : -1);
        if (how === "turn") row.setValue(-at.page * w + g.dx * (blobs[last] ? 1 : 0.25));
        else pull.setValue(g.dy);
      },
      onPanResponderRelease: (e, g) => {
        if (how === "wait") return twice(e);
        if (how === "pinch" || how === "move") return settle(at.scale < 1.08 ? 1 : at.scale);
        if (how === "pull") return Math.abs(g.dy) > 110 || Math.abs(g.vy) > 0.9 ? close(Math.sign(g.dy) * h) : spring(pull, 0).start();
        const next = at.page + (g.dx < -w / 4 || g.vx < -0.4 ? 1 : g.dx > w / 4 || g.vx > 0.4 ? -1 : 0);
        if (blobs[next]) at.page = next;
        setPage(at.page);
        spring(row, -at.page * w).start();
      },
      onPanResponderTerminate: () => {
        spring(pull, 0).start();
        spring(row, -at.page * w).start();
      },
    });
    return { close, hands };
  }, [at, blobs, h, pull, row, scale, seen, w, x, y]);

  return (
    <>
      <Clock style="light" />
      {lit ? (
        <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={() => close()}>
          <OnPaint paint={BLACK} ink={LIGHT}>
            <Animated.View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: BLACK, opacity: Animated.multiply(seen, pull.interpolate({ inputRange: [-h, 0, h], outputRange: [0, 1, 0], extrapolate: "clamp" })) }} />
            <Animated.View {...hands.panHandlers} accessibilityViewIsModal style={{ flex: 1, overflow: "hidden", opacity: seen, transform: [{ translateY: pull }, { scale: seen.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] }}>
              <Animated.View style={{ flexDirection: "row", width: w * blobs.length, height: h, transform: [{ translateX: row }] }}>
                {blobs.map((blob, i) => (
                  <Animated.View key={blob + i} style={{ width: w, height: h, transform: i === page ? [{ translateX: x }, { translateY: y }, { scale }] : [] }}>
                    <Sharp blob={blob} w={w} h={h} label={blobs.length > 1 ? `Picture ${i + 1} of ${blobs.length}` : "Picture"} />
                  </Animated.View>
                ))}
              </Animated.View>
            </Animated.View>
            <Animated.View pointerEvents="box-none" style={{ position: "absolute", top: insets.top + 8, left: 16, right: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", opacity: seen }}>
              {blobs.length > 1 ? (
                <View style={{ height: 44, borderRadius: 22, paddingHorizontal: 18, justifyContent: "center", backgroundColor: LIGHT }}>
                  <T w="bold" size={16} track={0.01} color="onInk" accessibilityLiveRegion="polite">
                    {page + 1} of {blobs.length}
                  </T>
                </View>
              ) : (
                <View />
              )}
              <Round icon="close" label="Close" solid onPress={() => close()} />
            </Animated.View>
          </OnPaint>
        </Modal>
      ) : null}
    </>
  );
}

/** A picture whole, drawn at twice its size on the screen, so that it is still sharp close up. Never at its own full size: what somebody stored can be larger than a phone has memory for. */
function Sharp({ blob, w, h, label }: { blob: string; w: number; h: number; label: string }) {
  const [state, setState] = useState<"coming" | "here" | "failed">("coming");
  const shape = shapes.get(blob) ?? 1;
  const wide = Math.min(w, h * shape);
  return (
    <View style={{ width: w, height: h, alignItems: "center", justifyContent: "center" }}>
      {state === "coming" ? <Bone width={wide} height={wide / shape} radius={0} /> : state === "failed" ? <T w="bold">This picture can&apos;t be shown right now.</T> : null}
      <Image source={{ uri: walrus.urlFor(umbraConfig, blob) }} accessible accessibilityLabel={label} contentFit="contain" onLoad={() => setState("here")} onError={() => setState("failed")} style={{ position: "absolute", left: -w / 2, top: -h / 2, width: w * 2, height: h * 2, transform: [{ scale: 0.5 }] }} />
    </View>
  );
}
