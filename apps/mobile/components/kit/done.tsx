import { useEffect, type ReactNode } from "react";
import { Linking, View } from "react-native";
import { useRouter } from "expo-router";
import type { Tone } from "@umbra/ui/tones";
import { noteJustNow } from "@/lib/just-now";
import { touch } from "@/lib/touch";
import { Job } from "./job";
import { BigTick, Main, Quiet } from "./parts";
import { Big, T } from "./type";

/**
 * The end of a money action: the job's colour fills the screen, a tick draws
 * itself, and the amount is as large as it goes. "Done" goes home, where the
 * balance is seen moving to its new value with `justNow` beside it.
 */
export function Finished({ tone, word, amount, title, detail, justNow, receiptUrl, again, onAgain, extra }: {
  tone: Tone;
  /** what happened, in a word: "Sent" */
  word: string;
  /** the amount it happened to, for `Big` */
  amount: { text: string; small?: string };
  /** both in one line, read out: "Sent 20 USDC" */
  title: string;
  detail?: ReactNode;
  /** the line the home shows under the balance */
  justNow: string;
  receiptUrl?: string;
  /** starting the same thing over, e.g. "Send again"; left out where doing it twice would be a mistake */
  again?: string;
  onAgain?: () => void;
  /** something of this job's own, over the buttons */
  extra?: ReactNode;
}) {
  const router = useRouter();
  useEffect(() => touch.done(), []);
  const done = () => {
    noteJustNow(justNow);
    router.dismissAll();
    router.replace("/" as never);
  };
  return (
    <Job
      tone={tone}
      title={title}
      quiet
      step="done"
      // The phone's own back button does what Done does: the form behind this has been used.
      onBack={done}
      top={
        <View style={{ flexGrow: 1, justifyContent: "center", paddingVertical: 20 }}>
          <BigTick />
          <T w="black" size={34} track={-0.04} style={{ marginTop: 24 }} accessible={false}>
            {word}
          </T>
          <Big text={amount.text} small={amount.small} max={200} style={{ marginTop: 2 }} />
          {typeof detail === "string" ? (
            <T size={17} style={{ marginTop: 14 }}>
              {detail}
            </T>
          ) : detail ? (
            <View style={{ marginTop: 14 }}>{detail}</View>
          ) : null}
        </View>
      }
      foot={
        <>
          {extra}
          <Main label="Done" onPress={done} />
          {again || receiptUrl ? (
            <View style={{ flexDirection: "row", gap: 10 }}>
              {again && onAgain ? <Quiet label={again} onPress={onAgain} style={{ flex: 1 }} /> : null}
              {receiptUrl ? <Quiet label="View receipt" onPress={() => void Linking.openURL(receiptUrl)} style={{ flex: 1 }} /> : null}
            </View>
          ) : null}
        </>
      }
    />
  );
}
