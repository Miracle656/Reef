import { Fragment, type ReactNode } from "react";
import { View } from "react-native";
import { T } from "@/components/kit";
import { dayOf, timeOf, when } from "@/lib/when";

/** A long list under the days it happened on, newest first, with how many there are on each. Activity and a shop's sales are both this. */
export function Days<I>({ items, at, id, many, children }: { items: readonly I[]; at: (item: I) => number | null; id: (item: I) => string; /** "sale", "sales" */ many: readonly [one: string, more: string]; /** a line of it, and when it was, in the words of its day */ children: (item: I, time: string) => ReactNode }) {
  const days: { day: string; items: I[] }[] = [];
  for (const item of items) {
    const day = dayOf(at(item));
    const last = days[days.length - 1];
    if (last?.day === day) last.items.push(item);
    else days.push({ day, items: [item] });
  }
  return (
    <View style={{ gap: 26 }}>
      {days.map((group, i) => (
        <View key={`${group.day} ${i}`}>
          <View accessible accessibilityRole="header" style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12, paddingHorizontal: 4, paddingBottom: 4 }}>
            <T w="black" size={26} track={-0.04}>
              {group.day}
            </T>
            <T size={14} color="soft">
              {`${group.items.length} ${group.items.length === 1 ? many[0] : many[1]}`}
            </T>
          </View>
          {group.items.map((item) => (
            <Fragment key={id(item)}>{children(item, group.day === "Today" ? when(at(item)) : timeOf(at(item)))}</Fragment>
          ))}
        </View>
      ))}
    </View>
  );
}
