import { useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { choosePictures, readyPicture, type Picture } from "@/lib/picture";
import { Face } from "./face";
import { Glyph, Tap, useGround } from "./kit";

/** Your picture, large, and the way to choose another: all of it is the button. */
export function PickFace({
  address,
  blob,
  picture,
  onPicture,
  onOpening,
  onError,
  disabled = false,
  size = 128,
}: {
  address: string;
  /** the one there is now */
  blob?: string | null;
  /** the one just chosen, not stored yet */
  picture: Picture | null;
  onPicture: (picture: Picture) => void;
  /** one is being opened, and isn't with the rest yet */
  onOpening: (opening: boolean) => void;
  onError: (why: string | null) => void;
  disabled?: boolean;
  size?: number;
}) {
  const g = useGround();
  const [opening, setOpening] = useState(false);
  const last = useRef(0);
  const choose = async () => {
    const [chosen] = await choosePictures(1).catch(() => []);
    if (!chosen) return;
    const turn = ++last.current;
    const say = (is: boolean) => {
      setOpening(is);
      onOpening(is);
    };
    onError(null);
    say(true);
    try {
      const ready = await readyPicture(chosen, 640);
      // The last one chosen counts, whichever opens first.
      if (turn === last.current) onPicture(ready);
    } catch (e) {
      if (turn === last.current) onError((e as Error).message);
    }
    if (turn === last.current) say(false);
  };
  return (
    <Tap scale={0.95} disabled={disabled} accessibilityLabel={blob || picture ? "Change your picture" : "Add your picture"} onPress={() => void choose()} style={{ width: size, height: size, opacity: disabled ? 0.6 : 1 }}>
      <Face address={address} blob={blob} uri={picture?.uri} size={size} />
      <View style={{ position: "absolute", right: -4, bottom: -4, width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: g.field }}>
        {opening ? <ActivityIndicator color={g.ink} /> : <Glyph name="picture" size={24} width={2.2} />}
      </View>
    </Tap>
  );
}
