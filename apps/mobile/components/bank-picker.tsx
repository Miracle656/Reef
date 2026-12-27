import { useState } from "react";
import { View } from "react-native";
import { cashout } from "@umbra/core";
import { BankBadge } from "./bank-badge";
import { Field, Glyph, Round, T, Tap, useGround, useRoom } from "./kit";

/** The banks most people here are paid into come first: one tap, no searching. */
const POPULAR = ["100004", "100033", "090405", "090267", "058", "044"];
const ORDER = [...POPULAR.map((code) => cashout.BANKS.find((b) => b.code === code)).filter((b): b is cashout.Bank => Boolean(b)), ...cashout.BANKS.filter((b) => !POPULAR.includes(b.code))];

const GAP = 8;

/** "Which bank": every bank by its own sign, three in a row. What is typed leaves the ones it names. */
export function BankPicker({ onPick }: { onPick: (bank: cashout.Bank) => void }) {
  const g = useGround();
  const each = Math.floor((useRoom() - GAP * 2) / 3);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const banks = q ? ORDER.filter((b) => b.name.toLowerCase().includes(q)) : ORDER;
  return (
    <>
      <Field
        value={query}
        onChangeText={setQuery}
        placeholder="Search banks"
        accessibilityLabel="Search banks"
        autoCorrect={false}
        autoComplete="off"
        returnKeyType="search"
        onSubmitEditing={() => (banks.length === 1 ? onPick(banks[0]!) : undefined)}
        right={
          query ? (
            <Round icon="close" label="Clear" onPress={() => setQuery("")} />
          ) : (
            <View pointerEvents="none" style={{ width: 44, alignItems: "center" }}>
              <Glyph name="search" size={22} color={g.faint} />
            </View>
          )
        }
      />
      {banks.length === 0 ? (
        <T size={16} color="soft" style={{ marginTop: 14 }}>
          No bank by that name here yet.
        </T>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP, marginTop: 10 }}>
          {banks.map((bank) => (
            <Tap key={bank.code} feel="choose" scale={0.94} accessibilityLabel={bank.name} onPress={() => onPick(bank)} style={{ width: each, borderRadius: 24, paddingTop: 15, paddingBottom: 13, paddingHorizontal: 6, alignItems: "center", backgroundColor: g.field }}>
              <BankBadge bank={bank} size={54} />
              <T w="bold" size={15} numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ marginTop: 9 }}>
                {bank.name}
              </T>
            </Tap>
          ))}
        </View>
      )}
    </>
  );
}
