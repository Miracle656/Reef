import { useState, type Ref } from "react";
import { TextInput, View, type TextInputProps } from "react-native";
import { TRACK, ems, sizeIn } from "@umbra/ui/big-type";
import { FAMILY, useGround, useRoom } from "./kit";

/** How tall the line has to be for an accent above a capital and the tail of a "g", of its size. */
const TALL = 1.24;
/** What stands in a field on a colour until something is written: read easily, and not taken for words already there. */
export const UNWRITTEN = "rgba(21,21,26,0.5)";

/**
 * Words being written on one line, on a colour, as large as its space allows:
 * they give way as there are more of them. Never so far that they can't be
 * read: past that the field runs on sideways, as any other does. Its place
 * stays as tall whatever is in it, so nothing under it moves while somebody types.
 */
export function BigField({
  value,
  onValue,
  label,
  empty,
  prefix = "",
  max = 96,
  least = 30,
  ref,
  ...rest
}: Omit<TextInputProps, "value" | "onChangeText" | "style" | "placeholder"> & {
  value: string;
  onValue: (value: string) => void;
  label: string;
  /** what stands there until something is written */
  empty: string;
  /** always in front, and not theirs to change */
  prefix?: string;
  max?: number;
  least?: number;
  ref?: Ref<TextInput>;
}) {
  const g = useGround();
  const room = useRoom();
  const [on, setOn] = useState(false);
  const said = prefix + (value || empty);
  // A field sets every character alike, so it gets a little more room than its letters take.
  const size = Math.max(least, Math.floor(sizeIn(ems(said) + said.length * 0.004 + 0.1, room, max)));
  return (
    <View style={{ height: Math.ceil(max * TALL) + 7, justifyContent: "flex-end", paddingBottom: 4, borderBottomWidth: 3, borderBottomColor: on ? g.ink : g.border }}>
      <TextInput
        ref={ref}
        autoComplete="off"
        autoCorrect={false}
        spellCheck={false}
        allowFontScaling={false}
        placeholderTextColor={UNWRITTEN}
        cursorColor={g.ink}
        selectionColor="rgba(21,21,26,0.25)"
        {...rest}
        accessibilityLabel={label}
        placeholder={prefix + empty}
        value={value ? prefix + value : ""}
        onChangeText={(v) => onValue(prefix && v.startsWith(prefix) ? v.slice(prefix.length) : v)}
        onFocus={(e) => {
          setOn(true);
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          setOn(false);
          rest.onBlur?.(e);
        }}
        style={{ height: Math.ceil(size * TALL), padding: 0, margin: 0, fontFamily: FAMILY.black, fontSize: size, letterSpacing: TRACK * size, color: g.ink, includeFontPadding: false, textAlignVertical: "center" }}
      />
    </View>
  );
}
