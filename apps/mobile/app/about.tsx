import type { ReactNode } from "react";
import { Linking, View } from "react-native";
import { WALLET_API_URL, walletConfig } from "@/lib/config";
import { installed, useAppRelease } from "@/lib/app-release";
import { Big, Bone, Fact, Glyph, Job, Main, Quiet, ReefMark, T, ToneLink, useGround } from "@/components/kit";
import { Panel } from "@/components/panel";

const day = (iso: string) => {
  const d = new Date(iso);
  return iso && !Number.isNaN(d.getTime()) ? d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
};

const Said = ({ children, small = false }: { children: string; small?: boolean }) => (
  <T size={small ? 14.5 : 16} lh={1.35} style={{ marginTop: small ? 14 : 8 }}>
    {children}
  </T>
);

/** What is new in it, one under the other. */
function Notes({ notes }: { notes: readonly string[] }) {
  const g = useGround();
  return (
    <View style={{ gap: 8, marginTop: 14 }}>
      {notes.map((note) => (
        <View key={note} style={{ flexDirection: "row", gap: 11 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: g.ink, marginTop: 7 }} />
          <T size={16} lh={1.35} style={{ flex: 1 }}>
            {note}
          </T>
        </View>
      ))}
    </View>
  );
}

/** Whether a newer one is out, on the colour of the answer. The button to install it is the screen's own. */
function Newer({ release }: { release: ReturnType<typeof useAppRelease> }) {
  const g = useGround();
  const { update, latest } = release;
  const again = <Quiet label={release.isFetching ? "Checking…" : "Check again"} disabled={release.isFetching} onPress={() => void release.refetch()} style={{ marginTop: 18 }} />;

  if (installed.preview) {
    return (
      <Panel title="Nothing to update here.">
        <Said>This is a preview inside Expo Go. The installed app checks for a newer version here.</Said>
      </Panel>
    );
  }
  if (release.isLoading) {
    return (
      <View accessible accessibilityLabel="Checking for an update" style={{ borderRadius: 28, padding: 18, backgroundColor: g.muted }}>
        <Bone width="80%" height={28} radius={12} />
        <Bone width="58%" height={14} style={{ marginTop: 14 }} />
        <Bone width="100%" height={56} radius={28} style={{ marginTop: 22 }} />
      </View>
    );
  }
  if (release.isError) {
    return (
      <Panel tone="plain" title="Couldn't check for an update.">
        <Said>Check your connection and try again. The app you have keeps working.</Said>
        {again}
      </Panel>
    );
  }
  if (update) {
    return (
      <Panel tone="shop" title={`Version ${update.version} is out.`}>
        {day(update.released) ? <Said>{`Released ${day(update.released)}`}</Said> : null}
        {update.notes.length ? <Notes notes={update.notes} /> : null}
        <Said small>
          “Install update” downloads the new app. Open the download when it finishes and tap Install; your phone may ask you to allow it first. Your wallet and money stay as they are: the wallet is its passkey, not this app.
        </Said>
      </Panel>
    );
  }
  const tick: ReactNode = (
    <View style={{ width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", backgroundColor: "#15151a" }}>
      <Glyph name="check" size={24} width={3.4} color="#a5e6b2" />
    </View>
  );
  return (
    <Panel tone="safe" title="You have the latest version." before={tick}>
      {latest && day(latest.released) ? <Said>{`Released ${day(latest.released)}`}</Said> : null}
      {again}
    </Panel>
  );
}

/**
 * "About": which ReeF this is, and whether a newer one is out. The app isn't in
 * a store yet, so an update is a new app file: "Install update" downloads it in
 * the browser, and opening the download installs it over this one. The wallet
 * is its passkey, so nothing is lost by updating.
 */
export default function About() {
  const release = useAppRelease();
  const { update } = release;
  return (
    <Job
      tone="home"
      title="About"
      foot={update ? <Main label="Install update" icon="down" onPress={() => void Linking.openURL(update.url)} /> : undefined}
      top={
        <>
          <View style={{ marginLeft: -2 }}>
            <ReefMark size={108} />
          </View>
          <Big text="ReeF" max={230} style={{ marginTop: 10 }} />
          <T w="bold" size={19} lh={1.22} track={-0.015} style={{ marginTop: 10 }}>
            Your dollars on Sui: get paid, send, swap, earn and cash out to your bank.
          </T>
        </>
      }
    >
      <Newer release={release} />
      <View style={{ marginTop: 12, paddingHorizontal: 4 }}>
        <Fact label="Version">{installed.version ? `${installed.version}${installed.build ? ` (${installed.build})` : ""}` : "Unknown"}</Fact>
        <Fact label="Network">{walletConfig?.network === "mainnet" ? "Sui" : "Sui testnet"}</Fact>
        <Fact label="Made by" last>
          Divinity Labs
        </Fact>
      </View>
      <View style={{ gap: 10, marginTop: 12 }}>
        <ToneLink tone="home" icon="about" out onPress={() => void Linking.openURL(`${WALLET_API_URL}/docs`)} line="What is live today, and what is coming">
          How ReeF works
        </ToneLink>
        <ToneLink tone="plain" icon="globe" out onPress={() => void Linking.openURL(WALLET_API_URL)} line="The same wallet, in a browser">
          {WALLET_API_URL.replace(/^https?:\/\//, "")}
        </ToneLink>
      </View>
    </Job>
  );
}
