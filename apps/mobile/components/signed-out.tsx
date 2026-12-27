import { View } from "react-native";
import type { Tone } from "@umbra/ui/tones";
import { Job, Main, T, Words, useHome } from "./kit";

/** A page of the feed that is about your own account, for somebody with no wallet open on this phone: what it is, very large, and the way in. */
export function SignedOut({ tone, title, words, children, note }: { tone: Tone; title: string; /** what it is */ words: string; children: string; note: string }) {
  const home = useHome();
  return (
    <Job
      tone={tone}
      title={title}
      top={
        <View style={{ flexGrow: 1, justifyContent: "flex-end", paddingBottom: 12 }}>
          <Words>{words}</Words>
          <T w="bold" size={19} lh={1.3} style={{ marginTop: 18 }}>
            {children}
          </T>
          <T size={15} lh={1.35} style={{ marginTop: 6 }}>
            {note}
          </T>
        </View>
      }
      foot={<Main label="Open your wallet" onPress={home} />}
    />
  );
}
