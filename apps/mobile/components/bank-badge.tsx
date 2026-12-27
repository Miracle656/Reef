import { useState } from "react";
import { Image, View } from "react-native";
import { cashout } from "@umbra/core";
import { WALLET_API_URL } from "@/lib/config";
import { Glyph, T } from "./kit";

/** A bank by its own sign: from this phone for the ones on the home, from the web wallet for the rest, or its letters. */
const HERE: Record<string, number> = {
  "058": require("../assets/banks/058.png"),
  "100004": require("../assets/banks/100004.png"),
  "090405": require("../assets/banks/090405.png"),
  "090267": require("../assets/banks/090267.png"),
  "044": require("../assets/banks/044.png"),
};

export function BankBadge({ bank, size = 36 }: { bank: cashout.Bank; size?: number }) {
  const [missing, setMissing] = useState(false);
  const round = { width: size, height: size, borderRadius: size / 2 };
  if (missing) {
    const letters = bank.name.replace(/[^A-Za-z ]/g, "").split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
    return (
      <View style={{ ...round, backgroundColor: "#15151a", alignItems: "center", justifyContent: "center" }}>
        <T w="black" size={size * 0.36} color="#f6f5f1">
          {letters}
        </T>
      </View>
    );
  }
  return <Image source={HERE[bank.code] ?? { uri: `${WALLET_API_URL}/banks/${bank.code}.png` }} onError={() => setMissing(true)} style={{ ...round, backgroundColor: "#fff" }} />;
}

/** A bank known by its name only: its sign when it is one ReeF has, or a plain one. */
export function BankByName({ name, size }: { name: string; size: number }) {
  const is = name.toLowerCase();
  const bank = cashout.BANKS.find((b) => is.includes(b.name.toLowerCase()));
  if (bank) return <BankBadge bank={bank} size={size} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: "#15151a", alignItems: "center", justifyContent: "center" }}>
      <Glyph name="bank" size={size * 0.5} width={2} color="#f6f5f1" />
    </View>
  );
}
