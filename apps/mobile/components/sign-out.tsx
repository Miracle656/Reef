import { useRef, useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useKeptLinks } from "@/lib/kept-links";
import { Main, Quiet, Sentence, Sheet, T } from "./kit";

/**
 * Closing the wallet on this phone. The passkey and the money stay, but a money
 * link made here can only be sent on again from here: when there are any that
 * nobody has opened, that is said first, with the way to them.
 */
export function SignOut({ address, open, onClose, signOut }: { address: string; open: boolean; onClose: () => void; signOut: () => Promise<void> }) {
  const router = useRouter();
  const links = useKeptLinks(address).filter((l) => l.url !== null).length;
  const [leaving, setLeaving] = useState(false);
  // What it says stays as it was while the wallet is being closed: that is what forgets the links.
  const said = useRef(links);
  if (!leaving) said.current = links;
  const waiting = said.current;
  const go = async () => {
    setLeaving(true);
    await signOut().catch(() => setLeaving(false));
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      held={leaving}
      tone={waiting ? "link" : "profile"}
      title="Sign out"
      top={
        <View style={{ paddingTop: 10 }}>
          <Sentence size={40}>{waiting === 0 ? "This phone forgets the wallet." : waiting === 1 ? "A link is still waiting to be opened." : `${waiting} links are still waiting to be opened.`}</Sentence>
          <T size={17} lh={1.35} style={{ marginTop: 14 }}>
            {waiting === 0
              ? "Your passkey and your money stay. “I already have a wallet” opens it again."
              : `Signing out makes this phone forget ${waiting === 1 ? "it, so you couldn't send it" : "them, so you couldn't send them"} on again. ${waiting === 1 ? "It still works" : "They still work"}, and you can take the money back when you have signed in again.`}
          </T>
        </View>
      }
      foot={
        waiting ? (
          <>
            <Main
              label={waiting === 1 ? "See your link" : "See your links"}
              disabled={leaving}
              onPress={() => {
                onClose();
                router.push("/link?yours=1" as never);
              }}
            />
            <Quiet label={leaving ? "Signing out…" : "Sign out anyway"} danger disabled={leaving} onPress={() => void go()} />
          </>
        ) : (
          <>
            <Main label="Sign out" busy={leaving} onPress={() => void go()} />
            <Quiet label="Stay signed in" disabled={leaving} onPress={onClose} />
          </>
        )
      }
    />
  );
}
