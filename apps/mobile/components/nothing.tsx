import type { ReactNode } from "react";
import { View } from "react-native";
import { Bone, T, useGround } from "./kit";

/** A list with nothing in it: what it is waiting for, large, and the button that starts it. */
export function Nothing({ title, children, action }: { title: string; children?: string; action?: ReactNode }) {
  const g = useGround();
  return (
    <View style={{ borderRadius: 28, paddingHorizontal: 20, paddingTop: 26, paddingBottom: action ? 20 : 26, backgroundColor: g.field }}>
      <T w="black" size={30} lh={1.05} track={-0.03} accessibilityRole="header">
        {title}
      </T>
      {children ? (
        <T size={17} color="soft" lh={1.35} style={{ marginTop: 10 }}>
          {children}
        </T>
      ) : null}
      {action ? <View style={{ marginTop: 20 }}>{action}</View> : null}
    </View>
  );
}

/** Posts on their way: who wrote them, a few large words, and what can be done with them. */
export function PostsComing({ rows = 2 }: { rows?: number }) {
  const g = useGround();
  return (
    <View accessibilityLabel="Loading" style={{ gap: 12 }}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={{ borderRadius: 28, padding: 16, backgroundColor: g.field }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Bone width={44} height={44} radius={22} />
            <View style={{ gap: 8 }}>
              <Bone width={112} height={15} radius={8} />
              <Bone width={78} height={12} radius={6} />
            </View>
          </View>
          <Bone width="88%" height={36} radius={18} style={{ marginTop: 20 }} />
          <Bone width="56%" height={36} radius={18} style={{ marginTop: 10 }} />
          <View style={{ flexDirection: "row", gap: 6, marginTop: 24 }}>
            {[0, 1, 2].map((n) => (
              <Bone key={n} width={56} height={44} radius={22} />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}
