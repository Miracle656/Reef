import { createContext, createElement, useContext, type ComponentType, type ReactNode, type Ref } from "react";
import { StyleSheet, type TextInputProps, type TextProps } from "react-native";

/**
 * The app's type, everywhere. Two things React Native doesn't do by itself:
 *
 * 1. Any text that names no font is set in Expose. `Text` and `TextInput` are
 *    swapped for ones that do that, for the whole app, once. (They used to have
 *    a `render` to wrap; since React Native 0.80 they are plain functions, and
 *    unnamed text quietly fell back to the phone's own font.)
 * 2. Letters Expose has no drawing of (₦, the dots under Yoruba and Igbo
 *    letters, Hausa hooks) come from Fira Sans in the same weight, as on the
 *    web (`@font-face … unicode-range` in apps/web/app/globals.css). A phone
 *    has no such rule, so those letters are set as text of their own.
 *
 * Imported first in app/_layout.tsx.
 */

/** The letters that are lent: the same ranges as on the web. */
const LENT =
  "\u014a\u014b\u0181\u0186\u018a\u018f\u0190\u0198\u0199\u01b3\u01b4\u01e0\u01e1\u01f8\u01f9\u0226\u0227\u022c-\u0231\u0253\u0254\u0257\u0259\u025b\u1e0a-\u1e0d\u1e24\u1e25\u1e44-\u1e47\u1e4c\u1e4d\u1e50-\u1e53\u1e5a\u1e5b\u1e60-\u1e63\u1e6a-\u1e6d\u1e78\u1e79\u1e92\u1e93\u1ea0\u1ea1\u1ea4-\u1ea7\u1eaa-\u1ead\u1eb8\u1eb9\u1ebc-\u1ec1\u1ec4-\u1ec7\u1eca-\u1ecd\u1ed0-\u1ed3\u1ed6-\u1ed9\u1ee4\u1ee5\u20a6";
/** Accents that follow their letter, which then come with it. */
const MARKS = "\u0300-\u0304\u0307\u0323";
const RUN = new RegExp(`((?:(?:[${LENT}]|[A-Za-z](?=[${MARKS}]))[${MARKS}]*)+)`);
const ANY = new RegExp(`[${LENT}${MARKS}]`);

/** Fira Sans is drawn a little larger than Expose. */
const LENT_SIZE = 0.97;
const LENDER: Record<string, string> = { "Expose-Black": "FiraSans-Rest-900", "Expose-Bold": "FiraSans-Rest-700" };
const OURS = /^Expose/;

const RN = require("react-native") as {
  Text: ComponentType<TextProps & { ref?: Ref<unknown> }>;
  TextInput: ComponentType<TextInputProps & { ref?: Ref<unknown> }> & { State?: unknown };
  unstable_TextAncestorContext: React.Context<boolean>;
};
const PlainText = RN.Text;
const PlainInput = RN.TextInput;

/** The font and size of the text around, for the words inside it that say nothing of their own. */
const Around = createContext<{ family: string; size?: number }>({ family: "Expose" });

/** One string, with its lent letters set in the font that has them. */
function withLent(text: string, family: string, size: number | undefined): ReactNode[] {
  return text.split(RUN).map((part, i) =>
    i % 2 ? (
      <PlainText key={i} style={{ fontFamily: LENDER[family] ?? "FiraSans-Rest-500", ...(size ? { fontSize: size * LENT_SIZE } : {}) }}>
        {part}
      </PlainText>
    ) : (
      part
    ),
  );
}

function ReefText({ style, children, ...rest }: TextProps & { ref?: Ref<unknown> }) {
  const inside = useContext(RN.unstable_TextAncestorContext);
  const around = useContext(Around);
  const own = StyleSheet.flatten(style);
  const family = own?.fontFamily ?? (inside ? around.family : "Expose");
  const size = own?.fontSize ?? (inside ? around.size : undefined);
  const set = own?.fontFamily || inside ? style : [{ fontFamily: "Expose" }, style];
  const parts = Array.isArray(children) ? (children as ReactNode[]) : [children];
  if (!OURS.test(family)) return <PlainText {...rest} style={set}>{children}</PlainText>;
  const lends = parts.some((c) => typeof c === "string" && ANY.test(c));
  const plain = parts.every((c) => c === null || typeof c !== "object");
  // Spread, so React sees the same fixed children it was given and asks for no keys.
  const shown = lends ? createElement(PlainText, { ...rest, style: set }, ...parts.map((c, i) => (typeof c === "string" && ANY.test(c) ? <PlainText key={i}>{withLent(c, family, size)}</PlainText> : c))) : <PlainText {...rest} style={set}>{children}</PlainText>;
  return plain ? shown : <Around.Provider value={{ family, size }}>{shown}</Around.Provider>;
}

function ReefInput({ style, ...rest }: TextInputProps & { ref?: Ref<unknown> }) {
  return <PlainInput {...rest} style={[{ fontFamily: "Expose" }, style]} />;
}
ReefInput.State = PlainInput.State;

// What a file gets when it asks React Native for `Text`, from here on. Everything asks at the moment it draws, so one place is enough.
Object.defineProperty(RN, "Text", { configurable: true, enumerable: true, get: () => ReefText });
Object.defineProperty(RN, "TextInput", { configurable: true, enumerable: true, get: () => ReefInput });

/** What to load before anything is drawn. */
export const FONTS = {
  Expose: require("../assets/fonts/Expose-Regular.otf"),
  "Expose-Medium": require("../assets/fonts/Expose-Medium.otf"),
  "Expose-Bold": require("../assets/fonts/Expose-Bold.otf"),
  "Expose-Black": require("../assets/fonts/Expose-Black.otf"),
  "FiraSans-Rest-500": require("../assets/fonts/FiraSans-Rest-500.ttf"),
  "FiraSans-Rest-700": require("../assets/fonts/FiraSans-Rest-700.ttf"),
  "FiraSans-Rest-900": require("../assets/fonts/FiraSans-Rest-900.ttf"),
  "Space-Mono": require("../assets/fonts/SpaceMono-Regular.ttf"),
  "Space-Mono-Bold": require("../assets/fonts/SpaceMono-Bold.ttf"),
};
