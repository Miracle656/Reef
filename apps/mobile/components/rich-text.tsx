import { Linking, Text } from "react-native";
import { useRouter } from "expo-router";
import { pieces } from "@umbra/ui/post-text";
import { lively } from "@/lib/emoji";
import { touch } from "@/lib/touch";
import { FAMILY } from "./kit";
import { toast } from "./toaster";

const LINE = { textDecorationLine: "underline" } as const;
/** Among lines of reading somebody's name is a little heavier, so it can be seen that it leads somewhere. Large words are as heavy as they come. */
const PERSON = { fontFamily: FAMILY.bold } as const;
/** From this size on, emoji move. */
const LARGE = 22;
/** Writing that runs the other way. A link among it is kept in its own direction, or it could be made to read as another. */
const TURNED = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

/**
 * Somebody's words, with what is in them made real: links open in the phone's
 * browser, @people lead to their page, and large emoji move. It goes inside a
 * `T`, and everything takes that one's colour and type, so it reads the same on
 * any of ReeF's colours. `size` is that of the words around it. `still` is for
 * words inside something that is itself pressed.
 */
export function RichText({ text, still = false, size = 17 }: { text: string; still?: boolean; size?: number }) {
  const router = useRouter();
  const turned = TURNED.test(text);
  return pieces(text).map((p, i) => {
    if (p.kind === "words") return <Text key={i}>{size >= LARGE && !still ? lively(p.text, size) : p.text}</Text>;
    const says = p.kind === "link" && turned ? `\u2068${p.text}\u2069` : p.text;
    const style = p.kind === "link" ? LINE : size < LARGE ? PERSON : undefined;
    if (still)
      return (
        <Text key={i} style={style}>
          {says}
        </Text>
      );
    const go = () => {
      touch.press();
      if (p.kind === "person") router.push(`/u/${p.handle}` as never);
      else void Linking.openURL(p.href).catch(() => toast("This phone can't open that link."));
    };
    return (
      <Text key={i} style={style} suppressHighlighting accessibilityRole="link" onPress={go}>
        {says}
      </Text>
    );
  });
}
