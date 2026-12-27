import { View } from "react-native";
import { Fingerprint } from "./fingerprint";
import { Main, Notice, Numbered, Sentence, Sheet, T, useRoom } from "./kit";

const BACKUP = ["Leave its backup on", "Your password manager's sync or backup brings the passkey to your next phone."] as const;

/** Before there is a wallet: what a passkey is. After: where it is, and how to keep it. */
const ABOUT = {
  new: {
    title: "What is a passkey?",
    say: "Your fingerprint, face or screen lock opens your wallet.",
    items: [
      ["There is no password", "Your phone makes a key for your wallet, and uses it when you say yes. Nothing to remember, and nothing to write down."],
      ["ReeF has no copy", "The key is kept by the password manager on your phone. We can't open your wallet, or move your money."],
      BACKUP,
    ],
    warning: "There is no way back yet. If the passkey is deleted, nobody can open the wallet again, not even ReeF.",
  },
  made: {
    title: "Your passkey",
    say: "Keep it, and only you can open this wallet.",
    items: [
      ["Where it is", "In the password manager on your phone or computer: Google Password Manager, iCloud Keychain and the like."],
      ["ReeF has no copy", "We can't open your wallet, and we can't reset the passkey."],
      BACKUP,
    ],
    warning: "If the passkey is deleted, nobody can reach the money in this wallet.",
  },
} as const;

export function PasskeySheet({ open, onClose, made = false }: { open: boolean; onClose: () => void; /** it is about the passkey of the wallet that is open */ made?: boolean }) {
  const room = useRoom();
  const { title, say, items, warning } = ABOUT[made ? "made" : "new"];
  return (
    <Sheet
      open={open}
      onClose={onClose}
      tone="safe"
      title={title}
      top={
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 12, paddingTop: 8 }}>
          <View style={{ flex: 1 }}>
            <Sentence size={Math.min(34, room * 0.09)}>{say}</Sentence>
          </View>
          <Fingerprint width={Math.min(150, room * 0.38)} draws />
        </View>
      }
      foot={<Main label="Got it" onPress={onClose} />}
    >
      <Numbered tone="safe" items={items} />
      <View style={{ marginTop: 20 }}>
        <Notice tone="cashout">{warning}</Notice>
      </View>
      {made ? null : (
        <>
          <T w="black" size={18} track={-0.02} lh={1.2} style={{ marginTop: 22 }}>
            You have a wallet on another device?
          </T>
          <T size={16} color="soft" style={{ marginTop: 2 }}>
            Choose “I already have a wallet” and use its passkey. Creating one here makes a second, empty wallet.
          </T>
        </>
      )}
    </Sheet>
  );
}
