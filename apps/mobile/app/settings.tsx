import { View } from "react-native";
import { below, ems, sizeIn } from "@umbra/ui/big-type";
import { toggleHidden, useHidden } from "@/lib/hidden";
import { toggleWalletTheme, useWalletTheme } from "@/lib/wallet-theme";
import { Big, Choice, Job, OnTone, T, paintOf, useRoom } from "@/components/kit";

const LOOKS = [
  { value: "light", show: "Light" },
  { value: "dark", show: "Dark" },
] as const;
const AMOUNTS = [
  { value: "shown", show: "Shown" },
  { value: "hidden", show: "Hidden" },
] as const;

/** One thing that can be switched: which way it is now, very large, and both ways to have it. */
function Way<V extends string>({ name, options, value, onChange, room, children }: { name: string; options: readonly { value: V; show: string }[]; value: V; onChange: (value: V) => void; room: number; children: string }) {
  // Both words at one size and in one height, so that the buttons stay where the thumb is.
  const size = Math.min(...options.map((o) => sizeIn(ems(o.show), room, 150)));
  const height = Math.ceil(size * (1 + Math.max(...options.map((o) => below(o.show, 1)))));
  return (
    <>
      <T w="black" size={21} track={-0.03}>
        {name}
      </T>
      <View style={{ minHeight: height, marginTop: 2 }}>
        <Big text={options.find((o) => o.value === value)!.show} room={room} max={size} />
      </View>
      <Choice even label={name} options={options} value={value} onChange={(to) => (to === value ? undefined : onChange(to))} style={{ marginTop: 14 }} />
      <T size={15.5} lh={1.35} style={{ marginTop: 14 }}>
        {children}
      </T>
    </>
  );
}

/** "Settings": what can be switched on this phone. Everything else about the wallet is in its passkey. */
export default function Settings() {
  const room = useRoom();
  const { dark } = useWalletTheme();
  const hidden = useHidden();
  return (
    <Job
      tone="plain"
      title="Settings"
      top={
        <Way name="How ReeF looks" options={LOOKS} value={dark ? "dark" : "light"} onChange={() => toggleWalletTheme(dark)} room={room}>
          On this phone. The colours of what you do stay the same; the page under them changes.
        </Way>
      }
    >
      <OnTone tone="home">
        <View style={{ borderRadius: 28, padding: 18, backgroundColor: paintOf("home") }}>
          <Way name="Your amounts" options={AMOUNTS} value={hidden ? "hidden" : "shown"} onChange={toggleHidden} room={room - 36}>
            Hidden, what you have is covered with dots on this phone. The eye at the top of your wallet does the same.
          </Way>
        </View>
      </OnTone>
    </Job>
  );
}
