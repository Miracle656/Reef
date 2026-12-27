import type { ReactNode } from "react";
import { View } from "react-native";
import type { Tone } from "@umbra/ui/tones";
import { Glyph, OnTone, T, Tap, paintOf, useGround } from "./kit";

/** One thing to know, or to do: large words on a colour of its own, or on the page's own quiet one. */
export function Panel({ tone, title, before, children }: { tone?: Tone; title: string; /** a tick or a number, at the head of its line */ before?: ReactNode; children?: ReactNode }) {
  const g = useGround();
  const inside = (
    <View style={{ borderRadius: 28, padding: 18, backgroundColor: tone ? paintOf(tone) : g.muted }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        {before}
        <T w="black" size={25} track={-0.035} lh={1.06} accessibilityRole="header" style={{ flex: 1 }}>
          {title}
        </T>
      </View>
      {children}
    </View>
  );
  return tone ? <OnTone tone={tone}>{inside}</OnTone> : inside;
}

/** The same, folded away until it is asked for. */
export function Fold({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  const g = useGround();
  return (
    <View style={{ borderRadius: 28, backgroundColor: g.muted }}>
      <Tap feel="choose" scale={0.985} onPress={onToggle} accessibilityLabel={title} accessibilityState={{ expanded: open }} style={{ minHeight: 66, paddingHorizontal: 18, paddingVertical: 14, flexDirection: "row", alignItems: "center", gap: 14 }}>
        <T w="black" size={20} track={-0.03} lh={1.12} style={{ flex: 1 }}>
          {title}
        </T>
        <View style={open ? { transform: [{ rotate: "180deg" }] } : undefined}>
          <Glyph name="unfold" size={24} width={2.8} />
        </View>
      </Tap>
      {open ? <View style={{ paddingHorizontal: 18, paddingBottom: 18 }}>{children}</View> : null}
    </View>
  );
}
