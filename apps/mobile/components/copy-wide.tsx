import { useEffect, useState } from "react";
import { type StyleProp, type ViewStyle } from "react-native";
import * as Clipboard from "expo-clipboard";
import { touch } from "@/lib/touch";
import { Main, Quiet, Round } from "./kit";

/** Copies a text, and says so for a moment. */
function useCopy(value: string) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = () =>
    void Clipboard.setStringAsync(value).then(() => {
      touch.done();
      setCopied(true);
    });
  return { icon: copied ? "check" : "copy", copied, copy } as const;
}

/** A large button that copies. */
export function CopyWide({ value, label, quiet = false, style }: { value: string; label: string; quiet?: boolean; style?: StyleProp<ViewStyle> }) {
  const { icon, copied, copy } = useCopy(value);
  const Button = quiet ? Quiet : Main;
  return <Button icon={icon} label={copied ? "Copied" : label} style={style} onPress={copy} />;
}

/** The same without its words, where there is no room for them. */
export function CopyRound({ value, label, size }: { value: string; label: string; size?: number }) {
  const { icon, copied, copy } = useCopy(value);
  return <Round icon={icon} label={copied ? "Copied" : label} size={size} onPress={copy} />;
}
