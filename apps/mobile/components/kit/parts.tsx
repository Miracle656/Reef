import { useEffect, useRef, useState, type ReactNode, type Ref, type RefObject } from "react";
import { ActivityIndicator, Animated, Easing, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from "react-native";
import * as Clipboard from "expo-clipboard";
import Svg, { Path } from "react-native-svg";
import { GLYPH } from "@umbra/ui/glyphs";
import type { Tone } from "@umbra/ui/tones";
import { Glyph, type GlyphName } from "./glyph";
import { OnTone, paintOf, useGround } from "./ground";
import { Tap } from "./tap";
import { FAMILY, T } from "./type";

/** The parts a screen is made of. The same set, and the same measures, as the web's (apps/web/components/job.tsx). */

type AnyTone = Tone | (string & {});

// ---- buttons ----------------------------------------------------------------------

/** The one button a step is about. */
export function Main({ label, onPress, busy = false, disabled = false, icon, style }: { label: string; onPress: () => void; busy?: boolean; disabled?: boolean; icon?: GlyphName; style?: StyleProp<ViewStyle> }) {
  const g = useGround();
  // Not to be pressed yet: a quiet shape with words that can still be read, rather than ink gone pale.
  const waits = disabled && !busy;
  const ink = waits ? g.faint : g.onInk;
  return (
    <Tap accessibilityLabel={label} accessibilityState={{ busy }} disabled={disabled || busy} onPress={onPress} style={[{ minHeight: 58, borderRadius: 29, paddingHorizontal: 22, paddingVertical: 8, backgroundColor: waits ? g.muted : g.ink, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 }, style]}>
      {busy ? <ActivityIndicator color={g.onInk} /> : icon ? <Glyph name={icon} color={ink} /> : null}
      <T w="black" size={18} color={ink} track={-0.02} center style={{ flexShrink: 1 }}>
        {label}
      </T>
    </Tap>
  );
}

/** The other thing somebody could do here. */
export function Quiet({ label, onPress, disabled = false, icon, danger = false, style }: { label: string; onPress: () => void; disabled?: boolean; icon?: GlyphName; danger?: boolean; style?: StyleProp<ViewStyle> }) {
  const g = useGround();
  const ink = danger ? g.danger : g.ink;
  return (
    <Tap disabled={disabled} onPress={onPress} style={[{ minHeight: 56, borderRadius: 28, paddingHorizontal: 18, paddingVertical: 8, backgroundColor: g.muted, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, opacity: disabled ? 0.42 : 1 }, style]}>
      {icon ? <Glyph name={icon} color={ink} size={19} /> : null}
      <T w="bold" size={16.5} color={ink} center style={{ flexShrink: 1 }}>
        {label}
      </T>
    </Tap>
  );
}

/** A round button with a sign in it. */
export function Round({ icon, label, onPress, size = 44, solid = false, children, disabled }: { icon?: GlyphName; label: string; onPress: () => void; size?: number; solid?: boolean; children?: ReactNode; disabled?: boolean }) {
  const g = useGround();
  return (
    <Tap accessibilityLabel={label} hitSlop={6} scale={0.88} disabled={disabled} onPress={onPress} style={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: solid ? g.ink : g.muted }}>
      {children ?? <Glyph name={icon!} size={size * 0.46} width={2.6} color={solid ? g.onInk : g.ink} />}
    </Tap>
  );
}

/** A choice to tap, on a colour or on the page: ink once it is chosen. */
export function Pill({ on = false, label, icon, onPress, disabled, style, children }: { on?: boolean; label: string; /** drawn before the words */ icon?: ReactNode; onPress: () => void; disabled?: boolean; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const g = useGround();
  return (
    <Tap feel="choose" scale={0.94} accessibilityLabel={label} accessibilityState={{ selected: on }} disabled={disabled} onPress={onPress} style={[{ height: 44, borderRadius: 22, paddingLeft: icon ? 9 : 16, paddingRight: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: on ? g.ink : g.muted, opacity: disabled ? 0.4 : 1 }, style]}>
      {icon}
      {children ?? (
        <T w="bold" size={15} color={on ? g.onInk : g.ink} numberOfLines={1} maxFontSizeMultiplier={1.1}>
          {label}
        </T>
      )}
    </Tap>
  );
}

/** Pills on one line, each as wide as the next. */
export const EVEN: ViewStyle = { flex: 1, paddingLeft: 4, paddingRight: 4 };

/** One of a few, as pills. */
export function Choice<V extends string>({ label, options, value, onChange, even = false, style }: { label: string; options: readonly { value: V; show: string; icon?: ReactNode; disabled?: boolean }[]; value: V; onChange: (value: V) => void; /** on one line, each as wide as the next */ even?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[{ flexDirection: "row", flexWrap: even ? "nowrap" : "wrap", gap: 8 }, style]}>
      {options.map((o) => (
        <Pill key={o.value} on={o.value === value} label={o.show} icon={o.icon} disabled={o.disabled} onPress={() => onChange(o.value)} style={even ? EVEN : undefined} />
      ))}
    </View>
  );
}

/** The two or three sides of one job, side by side on its colour: what is chosen slides under them. */
export function Tabs<V extends string>({ label, options, value, onChange }: { label: string; options: readonly { value: V; show: string }[]; value: V; onChange: (value: V) => void }) {
  const g = useGround();
  const at = options.findIndex((o) => o.value === value);
  const [width, setWidth] = useState(0);
  const slide = useRef(new Animated.Value(at)).current;
  useEffect(() => {
    Animated.spring(slide, { toValue: at, speed: 18, bounciness: 4, useNativeDriver: true }).start();
  }, [at, slide]);
  const each = width / options.length;
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={{ borderRadius: 26, backgroundColor: g.muted, padding: 4 }}>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ flexDirection: "row" }}>
        {width > 0 ? <Animated.View style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: each, borderRadius: 22, backgroundColor: g.ink, transform: [{ translateX: Animated.multiply(slide, each) }] }} /> : null}
        {options.map((o) => (
          <Tap key={o.value} feel="choose" accessibilityRole="tab" accessibilityState={{ selected: o.value === value }} onPress={() => (o.value === value ? undefined : onChange(o.value))} style={{ flex: 1, height: 44, alignItems: "center", justifyContent: "center" }}>
            <T w="bold" size={15.5} color={o.value === value ? g.onInk : g.ink} numberOfLines={1} maxFontSizeMultiplier={1.1}>
              {o.show}
            </T>
          </Tap>
        ))}
      </View>
    </View>
  );
}

/** On or off, with what it does beside it. */
export function Switch({ on, onChange, title, children, disabled }: { on: boolean; onChange: (on: boolean) => void; title: string; children?: ReactNode; disabled?: boolean }) {
  const g = useGround();
  const at = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(at, { toValue: on ? 1 : 0, speed: 20, bounciness: 6, useNativeDriver: true }).start();
  }, [at, on]);
  return (
    <Tap feel="choose" scale={0.985} disabled={disabled} accessibilityRole="switch" accessibilityState={{ checked: on, disabled: Boolean(disabled) }} accessibilityLabel={title} onPress={() => onChange(!on)} style={{ minHeight: 70, borderRadius: 22, backgroundColor: g.field, paddingHorizontal: 16, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 14, opacity: disabled ? 0.5 : 1 }}>
      <View style={{ flex: 1 }}>
        <T w="black" size={17} track={-0.02} lh={1.2}>
          {title}
        </T>
        {typeof children === "string" ? (
          <T size={14.5} color="soft" style={{ marginTop: 2 }}>
            {children}
          </T>
        ) : (
          children
        )}
      </View>
      <View style={{ width: 60, height: 36, borderRadius: 18, justifyContent: "center", paddingHorizontal: 4, backgroundColor: on ? g.ink : g.border }}>
        <Animated.View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: on ? g.onInk : "#f6f5f1", transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [0, 24] }) }] }} />
      </View>
    </Tap>
  );
}

// ---- words and facts ----------------------------------------------------------------

/** What a field is for. */
export const Name = ({ children, aside, style }: { children: string; aside?: ReactNode; style?: StyleProp<ViewStyle> }) => (
  <View style={[{ flexDirection: "row", alignItems: typeof aside === "string" ? "baseline" : "center", justifyContent: "space-between", gap: 12, marginBottom: 8 }, style]}>
    <T w="black" size={18} track={-0.02} accessibilityRole="header">
      {children}
    </T>
    {typeof aside === "string" ? (
      <T size={14} color="soft">
        {aside}
      </T>
    ) : (
      aside
    )}
  </View>
);

const CLEAR = 14;

/** A place to type words: an address, a name, a note. Amounts are typed on the pad instead. */
export function Field({ style, right, mono = false, ref, next, ...rest }: TextInputProps & { ref?: Ref<TextInput>; /** what stands at its end */ right?: ReactNode; mono?: boolean; /** the field the keyboard's own key goes on to */ next?: RefObject<TextInput | null> }) {
  const g = useGround();
  const [on, setOn] = useState(false);
  return (
    <View style={{ minHeight: 58, borderRadius: 20, backgroundColor: g.field, borderWidth: 2, borderColor: on ? g.ink : "transparent", flexDirection: "row", alignItems: rest.multiline ? "flex-end" : "center", paddingLeft: 16, paddingRight: right ? 6 : 16 }}>
      <TextInput
        ref={ref}
        {...(next ? { returnKeyType: "next" as const, submitBehavior: "submit" as const, onSubmitEditing: () => next.current?.focus() } : {})}
        placeholderTextColor={g.faint}
        cursorColor={g.ink}
        selectionColor={g.tint ? "rgba(21,21,26,0.25)" : "rgba(10,132,255,0.35)"}
        maxFontSizeMultiplier={1.2}
        {...rest}
        onFocus={(e) => {
          setOn(true);
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          setOn(false);
          rest.onBlur?.(e);
        }}
        // The keyboard scrolls the field into sight by this edge: a little room under it keeps its outline clear of the button below.
        style={[{ flex: 1, minHeight: 54 + CLEAR, paddingTop: 12, paddingBottom: 12 + CLEAR, marginBottom: -CLEAR, paddingHorizontal: 0, marginRight: right ? 8 : 0, fontFamily: mono ? FAMILY.mono : FAMILY.medium, fontSize: mono ? 15 : 17, color: g.ink, textAlignVertical: rest.multiline ? "top" : "center" }, style]}
      />
      {right}
    </View>
  );
}

/** One line of a list of facts. */
export function Fact({ label, children, note, last = false }: { label: string; children: ReactNode; note?: ReactNode; last?: boolean }) {
  const g = useGround();
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 20, paddingVertical: 13, borderBottomWidth: last ? 0 : 1, borderBottomColor: g.border }}>
      <T size={16} color="soft">
        {label}
      </T>
      <View style={{ flex: 1, alignItems: "flex-end" }}>
        {typeof children === "string" || typeof children === "number" ? (
          <T w="bold" size={16} style={{ textAlign: "right" }}>
            {children}
          </T>
        ) : (
          children
        )}
        {typeof note === "string" ? (
          <T size={13.5} color="soft" style={{ textAlign: "right", marginTop: 2 }}>
            {note}
          </T>
        ) : (
          note
        )}
      </View>
    </View>
  );
}

/** Two or three short facts side by side, where a list of them would push the button off the screen. */
export const Facts = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[{ flexDirection: "row", flexWrap: "wrap", columnGap: 26, rowGap: 10 }, style]}>{children}</View>;
export const Small = ({ label, children, note }: { label: string; children: string; note?: string }) => (
  <View>
    <T size={14} color="soft" lh={1.25}>
      {label}
    </T>
    <T w="bold" size={16.5} lh={1.25}>
      {children}
    </T>
    {note ? (
      <T size={14} color="soft">
        {note}
      </T>
    ) : null}
  </View>
);

/** What happens, in order. */
export const Numbered = ({ tone, items }: { tone: Tone; items: readonly (readonly [title: string, body: string])[] }) => (
  <View style={{ gap: 16 }}>
    {items.map(([title, body], n) => (
      <View key={title} style={{ flexDirection: "row", gap: 14 }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: paintOf(tone), alignItems: "center", justifyContent: "center" }}>
          <T w="black" size={20} color="#15151a">
            {n + 1}
          </T>
        </View>
        <View style={{ flex: 1 }}>
          <T w="black" size={18} track={-0.02} lh={1.2}>
            {title}
          </T>
          <T size={16} color="soft" style={{ marginTop: 2 }}>
            {body}
          </T>
        </View>
      </View>
    ))}
  </View>
);

/** Copying something, with a word that says it was. */
export function CopyPill({ value, label, show = "Copy" }: { value: string; /** what it copies, for a screen reader */ label: string; show?: string }) {
  const g = useGround();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <Tap scale={0.93} hitSlop={4} accessibilityLabel={copied ? "Copied" : label} onPress={() => void Clipboard.setStringAsync(value).then(() => setCopied(true))} style={{ height: 44, borderRadius: 22, paddingLeft: 13, paddingRight: 16, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: g.ink }}>
      <Glyph name={copied ? "check" : "copy"} size={18} width={copied ? 3 : 2.2} color={g.onInk} />
      <T w="bold" size={15} color="onInk" maxFontSizeMultiplier={1.1}>
        {copied ? "Copied" : show}
      </T>
    </Tap>
  );
}

/** Dots going from one thing to the next: something is on its way. */
export function Way({ fast = false }: { fast?: boolean }) {
  const g = useGround();
  const at = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const run = Animated.loop(Animated.timing(at, { toValue: 1, duration: fast ? 500 : 1100, easing: Easing.linear, useNativeDriver: true }));
    run.start();
    return () => run.stop();
  }, [at, fast]);
  return (
    <View accessibilityElementsHidden style={{ flex: 1, height: 10, overflow: "hidden" }}>
      <Animated.View style={{ flexDirection: "row", position: "absolute", left: -20, transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [0, 20] }) }] }}>
        {Array.from({ length: 24 }, (_, i) => (
          <View key={i} style={{ width: 8, height: 8, borderRadius: 4, marginLeft: 6, marginRight: 6, marginTop: 1, backgroundColor: g.ink }} />
        ))}
      </Animated.View>
    </View>
  );
}

/** Something the person has to know before going on: said where it can't be missed. */
export function Notice({ children, tone = "plain" }: { children: ReactNode; tone?: AnyTone }) {
  return (
    <OnTone tone={tone}>
      <View accessibilityRole="alert" style={{ flexDirection: "row", gap: 11, borderRadius: 22, padding: 16, backgroundColor: paintOf(tone) }}>
        <View style={{ marginTop: 1 }}>
          <Glyph name="note" size={20} />
        </View>
        <View style={{ flex: 1 }}>
          {typeof children === "string" ? (
            <T w="bold" size={15} lh={1.35}>
              {children}
            </T>
          ) : (
            children
          )}
        </View>
      </View>
    </OnTone>
  );
}

/** It didn't work, and why. */
export const Wrong = ({ children }: { children: string }) => (
  <T accessibilityRole="alert" accessibilityLiveRegion="assertive" w="bold" size={15} color="danger" lh={1.35}>
    {children}
  </T>
);

/** What reading a field found, under it. */
export function Found({ good = false, bad = false, children }: { good?: boolean; bad?: boolean; children: ReactNode }) {
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", gap: 8, marginTop: 9 }}>
      {good ? (
        <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: "#16c784", alignItems: "center", justifyContent: "center", marginTop: 1 }}>
          <Glyph name="check" size={12} width={4} color="#04240f" />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        {typeof children === "string" ? (
          <T w={bad ? "bold" : "medium"} size={15} color={bad ? "danger" : good ? "ink" : "soft"}>
            {children}
          </T>
        ) : (
          children
        )}
      </View>
    </View>
  );
}

/** The way to another job, in that job's colour. */
export function ToneLink({ tone, icon, onPress, children, line, out = false, news = false }: { tone: AnyTone; icon: GlyphName; onPress: () => void; children: string; line?: string; /** leaves the app */ out?: boolean; /** something there is new */ news?: boolean }) {
  return (
    <OnTone tone={tone}>
      <Tap scale={0.98} onPress={onPress} style={{ minHeight: 66, borderRadius: 22, paddingVertical: 12, paddingLeft: 16, paddingRight: 14, flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: paintOf(tone) }}>
        <View>
          <Glyph name={icon} size={24} width={2.2} />
          {news ? <View style={{ position: "absolute", right: -5, top: -5, width: 14, height: 14, borderRadius: 7, backgroundColor: "#15151a", borderWidth: 2, borderColor: paintOf(tone) }} /> : null}
        </View>
        <View style={{ flex: 1 }}>
          <T w="black" size={16.5} lh={1.2}>
            {children}
          </T>
          {line ? (
            <T size={14} lh={1.3} style={{ marginTop: 2 }}>
              {line}
            </T>
          ) : null}
        </View>
        <Glyph name={out ? "out" : "go"} size={20} />
      </Tap>
    </OnTone>
  );
}

/** The same, small enough to stand beside a field's name. */
export function ToneChip({ tone, icon, label, onPress }: { tone: AnyTone; icon: GlyphName; label: string; onPress: () => void }) {
  return (
    <OnTone tone={tone}>
      <Tap scale={0.94} hitSlop={6} onPress={onPress} style={{ height: 36, borderRadius: 18, paddingLeft: 11, paddingRight: 14, flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: paintOf(tone) }}>
        <Glyph name={icon} size={17} width={2.4} />
        <T w="bold" size={14.5} maxFontSizeMultiplier={1.1}>
          {label}
        </T>
      </Tap>
    </OnTone>
  );
}

// ---- it worked -----------------------------------------------------------------------

const Drawn = Animated.createAnimatedComponent(Path);
/** The length of the tick's line, on its square. */
const TICK = 24;

/** A tick that draws itself, with rings going out from it. */
export function BigTick({ size = 132 }: { size?: number }) {
  const g = useGround();
  const grow = useRef(new Animated.Value(0.6)).current;
  const draw = useRef(new Animated.Value(0)).current;
  const rings = useRef([new Animated.Value(0), new Animated.Value(0)]).current;
  useEffect(() => {
    const all = Animated.parallel([
      Animated.spring(grow, { toValue: 1, speed: 12, bounciness: 12, useNativeDriver: true }),
      Animated.timing(draw, { toValue: 1, duration: 460, delay: 170, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: false }),
      ...rings.map((r, i) => Animated.timing(r, { toValue: 1, duration: 1100, delay: 120 + i * 160, easing: Easing.out(Easing.cubic), useNativeDriver: true })),
    ]);
    all.start();
    return () => all.stop();
  }, [draw, grow, rings]);
  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {rings.map((r, i) => (
        <Animated.View key={i} style={{ position: "absolute", width: size, height: size, borderRadius: size / 2, backgroundColor: "#fff", opacity: r.interpolate({ inputRange: [0, 1], outputRange: [0.36, 0] }), transform: [{ scale: r.interpolate({ inputRange: [0, 1], outputRange: [0.9, 2.1] }) }] }} />
      ))}
      <Animated.View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: g.ink, alignItems: "center", justifyContent: "center", transform: [{ scale: grow }] }}>
        <Svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="none">
          <Drawn d={GLYPH.check} stroke={g.onInk} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${TICK} ${TICK}`} strokeDashoffset={draw.interpolate({ inputRange: [0, 1], outputRange: [TICK, 0] })} />
        </Svg>
      </Animated.View>
    </View>
  );
}

/** A coloured tile: a large name, a line about it, and room for a picture of the real thing. */
export function Tile({ tone, name, aside, line, onPress, style, children, out = false }: { tone: AnyTone; name: string; aside?: ReactNode; line?: string; onPress: () => void; style?: StyleProp<ViewStyle>; children?: ReactNode; out?: boolean }) {
  return (
    <OnTone tone={tone}>
      <Tap scale={0.975} accessibilityLabel={line ? `${name}. ${line}` : name} onPress={onPress} style={[{ borderRadius: 28, padding: 16, overflow: "hidden", backgroundColor: paintOf(tone) }, style]}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
          <T w="black" size={24} track={-0.04} style={{ flexShrink: 1 }}>
            {name}
          </T>
          {aside === undefined ? <Glyph name={out ? "out" : "go"} size={24} width={2.6} /> : aside}
        </View>
        {line ? (
          <T size={14.5} lh={1.25} style={{ marginTop: 7 }}>
            {line}
          </T>
        ) : null}
        {children}
      </Tap>
    </OnTone>
  );
}
