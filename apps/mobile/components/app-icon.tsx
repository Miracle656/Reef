import { memo, useState } from "react";
import { View } from "react-native";
import { Image } from "expo-image";
import Svg, { Path } from "react-native-svg";
import type { apps } from "@umbra/core";
import { KIND } from "@umbra/ui/app-looks";
import { heldBy, type App } from "@/lib/apps";
import { T, Tap, useGround } from "./kit";

/** What a picture of an app needs to know. The name and the picture are the listing's, never the app's own page's. */
export type Pictured = { name: string; iconUrl: string | null };

/** For a short line that may wrap: into two of a length, not with one word left over. */
export const EVENLY = { textBreakStrategy: "balanced", lineBreakStrategyIOS: "push-out" } as const;

/** The soft shadow a large icon stands on. */
const ICON_SHADOW = "0 18px 30px rgba(0,0,0,0.22)";

/** An app's icon; its first letter when it has none, or when it can't be fetched. */
export function AppIcon({ app, size, lifted = false }: { app: Pictured; size: number; /** large, and standing off the colour behind it */ lifted?: boolean }) {
  const g = useGround();
  const [broken, setBroken] = useState<string | null>(null);
  const from = app.iconUrl !== broken ? app.iconUrl : null;
  const round = Math.round(size * 0.28);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, borderRadius: round, backgroundColor: g.field, boxShadow: lifted ? ICON_SHADOW : undefined }}>
      {from ? (
        <Image source={{ uri: from }} onError={() => setBroken(from)} contentFit="cover" transition={160} style={{ width: size, height: size, borderRadius: round }} />
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <T w="black" size={Math.round(size * 0.46)} lh={1} allowFontScaling={false}>
            {app.name.slice(0, 1).toUpperCase()}
          </T>
        </View>
      )}
    </View>
  );
}

const STAR = "M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z";

export function Star({ on, size = 18 }: { on: boolean; size?: number }) {
  const { ink } = useGround();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={STAR} fill={on ? ink : "none"} stroke={ink} strokeWidth={1.8} strokeLinejoin="round" />
    </Svg>
  );
}

/** Five stars, filled to the nearest whole one. */
export const Stars = ({ value, size = 18 }: { value: number; size?: number }) => (
  <View accessible accessibilityLabel={`${value} out of 5`} style={{ flexDirection: "row", gap: 2 }}>
    {[1, 2, 3, 4, 5].map((n) => (
      <Star key={n} on={value >= n - 0.5} size={size} />
    ))}
  </View>
);

/** One star, with "4.5 (12)" beside it. Nothing when the app has no reviews. */
export function RatingChip({ rating }: { rating?: apps.AppRating }) {
  if (!rating?.count) return null;
  return (
    <View accessible accessibilityLabel={`${rating.average} out of 5, ${rating.count} ${rating.count === 1 ? "review" : "reviews"}`} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Star on size={16} />
      <T w="bold" size={15}>
        {rating.average.toFixed(1)}
        <T size={15} color="soft">
          {` (${rating.count})`}
        </T>
      </T>
    </View>
  );
}

/** One app in a list: its icon, what it says it is, and what it holds. */
export const AppRow = memo(function AppRow({ app, rating, kind = true, onOpen }: { app: App; rating?: apps.AppRating; /** say what kind of app it is: not in a list that is all one kind */ kind?: boolean; onOpen: (app: App) => void }) {
  const facts = [kind ? KIND[app.category].name : "", heldBy(app)].filter(Boolean).join(" · ");
  return (
    <Tap scale={0.98} accessibilityLabel={[app.name, app.description, facts].filter(Boolean).join(". ")} onPress={() => onOpen(app)} style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10 }}>
      <AppIcon app={app} size={62} />
      <View style={{ flex: 1 }}>
        <T w="black" size={18.5} lh={1.2} track={-0.02} numberOfLines={1}>
          {app.name}
        </T>
        {app.description ? (
          <T size={14.5} lh={1.28} color="soft" numberOfLines={2} style={{ marginTop: 1 }}>
            {app.description}
          </T>
        ) : null}
        {facts ? (
          <T w="bold" size={14.5} style={{ marginTop: 2 }}>
            {facts}
          </T>
        ) : null}
      </View>
      <RatingChip rating={rating} />
    </Tap>
  );
});
