import { useState } from "react";
import { View } from "react-native";
import { Image } from "expo-image";
import { walrus } from "@umbra/core";
import { umbraConfig } from "@/lib/config";
import { WalletMark } from "./wallet-mark";

/** Somebody's picture; without one, or when it can't be fetched any more, the mark their address draws. */
export function Face({ address, blob, uri, size = 44 }: { address: string; blob?: string | null; /** a picture that isn't stored yet */ uri?: string | null; size?: number }) {
  const from = uri ?? (blob ? walrus.urlFor(umbraConfig, blob) : null);
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: "hidden", backgroundColor: "#15151a" }}>
      {from && from !== broken ? <Image source={{ uri: from }} onError={() => setBroken(from)} contentFit="cover" transition={120} style={{ width: size, height: size }} /> : <WalletMark address={address} size={size} />}
    </View>
  );
}
