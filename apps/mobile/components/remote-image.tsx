import { useEffect, useState, type ReactNode } from "react";
import { Image, Text, View, type ImageStyle, type StyleProp } from "react-native";

/**
 * Remote image with a graceful placeholder on failure. The `uri` should point
 * at the indexer image proxy (lib/config `imgUrl`), which serves Walrus blobs
 * with a proper image Content-Type and is always reachable from the device.
 *
 * Old Walrus blobs expire (the proxy answers 410), so a failed post image
 * shows a "Media expired" placeholder instead of a blank/broken tile.
 * Avatars pass `fallback` (initials) instead of the label.
 */
export function RemoteImage({
  uri,
  style,
  fallback,
  expiredLabel = false,
  onError,
}: {
  uri?: string | null;
  style?: StyleProp<ImageStyle>;
  fallback?: ReactNode;
  expiredLabel?: boolean;
  onError?: () => void;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  if (!uri || failed) {
    if (fallback !== undefined) return <>{fallback}</>;
    return (
      <View style={[style, { alignItems: "center", justifyContent: "center" }]}>
        {expiredLabel && uri ? (
          <Text className="px-2 text-center text-xs font-semibold text-ink-faint">Media expired</Text>
        ) : null}
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={style}
      resizeMode="cover"
      onError={() => {
        setFailed(true);
        onError?.();
      }}
    />
  );
}
