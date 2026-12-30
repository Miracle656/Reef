import { useState, type ReactNode } from "react";
import { Linking, View } from "react-native";
import { FEED, WALLET_API_URL } from "@/lib/config";
import { Sheet, T, ToneLink, Words } from "./kit";
import { Fold } from "./panel";

/** The people who use ReeF and the people who make it (the same link as at the foot of the website). */
const TELEGRAM = "https://t.me/+hAmVJ0G74TA1MWVk";

/** What people ask, answered as on the website's own page about ReeF (/docs). */
const ASKED: readonly (readonly [question: string, answer: string])[] = [
  ["Does ReeF hold my money?", "No. The key is a passkey on your phone, and every transfer is signed there. We have no way to move or freeze it."],
  ["What does it cost?", "A swap has a 0.5% fee for ReeF, shown before you confirm. ReeF adds no fee to anything else. Sending USDC and USDSUI costs no network fee at all. A swap also pays DeepBook's pool fee and a small network fee in SUI. For naira, the rate and what arrives are shown before you say yes."],
  ["What if I lose my phone?", "Your wallet is its passkey, not the phone. If your password manager keeps a backup of it, sign in to that on the next phone and choose “I already have a wallet”. If the passkey itself is deleted, there is no way back yet."],
  ["Somebody asks for my seed phrase", "Your wallet has none. Whoever asks for one, or for a code from your phone, isn't from ReeF."],
  ["Where is my payment?", "Activity shows everything that came in and went out. The same payments are on Sui's public explorer: tap On Sui in your profile."],
  ...(FEED ? ([["Why is the feed on a test network?", "So it can be changed and reset while it is a preview, without anyone's money depending on it. Nothing on the feed moves a coin."]] as const) : []),
];

export function HelpSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [asked, setAsked] = useState<string | null>(null);
  const answer = (text: string): ReactNode => (
    <T size={16} color="soft" lh={1.4}>
      {text}
    </T>
  );
  return (
    <Sheet
      open={open}
      onClose={onClose}
      tone="profile"
      title="Help"
      top={
        <View style={{ paddingTop: 6 }}>
          <Words tall={44}>What people ask</Words>
        </View>
      }
    >
      <View style={{ gap: 10 }}>
        {ASKED.map(([question, text]) => (
          <Fold key={question} title={question} open={asked === question} onToggle={() => setAsked(asked === question ? null : question)}>
            {answer(text)}
          </Fold>
        ))}
        <ToneLink tone="home" icon="about" out onPress={() => void Linking.openURL(`${WALLET_API_URL}/docs`)} line="What is live today, and what is coming">
          How ReeF works
        </ToneLink>
        <ToneLink tone="swap" icon="reply" out onPress={() => void Linking.openURL(TELEGRAM)} line="Ask the people who use it and make it">
          ReeF on Telegram
        </ToneLink>
      </View>
    </Sheet>
  );
}
