import { useRef, useState } from "react";
import { Linking, View } from "react-native";
import { useRouter } from "expo-router";
import { wallet } from "@umbra/core";
import { useAuth } from "@/lib/auth";
import { installed, useAppRelease } from "@/lib/app-release";
import { FEED, walletConfig } from "@/lib/config";
import { useProfile } from "@/lib/people";
import { CopyWide } from "@/components/copy-wide";
import { Face } from "@/components/face";
import { Fingerprint } from "@/components/fingerprint";
import { HelpSheet } from "@/components/help-sheet";
import { Big, Job, Name, Quiet, ReefMark, T, Tile, ToneChip, Words, useGround, useHome, useRoom } from "@/components/kit";
import { PasskeySheet } from "@/components/passkey-sheet";
import { SignOut } from "@/components/sign-out";
import { SignedOut } from "@/components/signed-out";
import { WalletMark } from "@/components/wallet-mark";
import { WalletNav } from "@/components/wallet-nav";

const GAP = 10;

/** A word on the job's colour that says what kind of money this is. */
function TestMoney() {
  const g = useGround();
  return (
    <View style={{ height: 32, borderRadius: 16, paddingHorizontal: 12, justifyContent: "center", backgroundColor: g.muted }}>
      <T w="bold" size={13.5} maxFontSizeMultiplier={1.1}>
        Test money
      </T>
    </View>
  );
}

/** A sign as large as its tile allows, standing a little above its foot. */
function Huge({ children, size, right, bottom }: { children: string; size: number; right: number; bottom: number }) {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: "absolute", right, bottom }}>
      <T w="black" size={size} lh={1.3} allowFontScaling={false}>
        {children}
      </T>
    </View>
  );
}

/** A switch, as large as its tile. */
function BigSwitch() {
  const g = useGround();
  return (
    <View style={{ marginTop: "auto", paddingTop: 20 }}>
      <View style={{ width: 118, height: 66, borderRadius: 33, padding: 8, alignItems: "flex-end", backgroundColor: g.ink }}>
        <View style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: g.onInk }} />
      </View>
    </View>
  );
}

/**
 * The place behind the last button of the nav bar: whose wallet this is and how
 * it opens, and the way to everything that isn't a payment. The account is a
 * passkey, so there is no name, email or password to manage here.
 */
export default function Profile() {
  const router = useRouter();
  const home = useHome();
  const room = useRoom();
  const { address: open, signOut, passkeyWallet } = useAuth();
  // The wallet is closed a moment before the first screen is there. Until then this one still shows whose it was.
  const last = useRef(open);
  if (open) last.current = open;
  const [closing, setClosing] = useState(false);
  const address = open ?? (closing ? last.current : null);

  const [sheet, setSheet] = useState<"passkey" | "help" | "out" | null>(null);
  const close = () => setSheet(null);
  const social = useProfile(FEED ? address : undefined);
  const { update } = useAppRelease();

  if (!address || !walletConfig) {
    return (
      <SignedOut tone="profile" title="Profile" words="Your profile" note="It opens with your passkey. There is no password to remember.">
        Open your wallet to see its profile.
      </SignedOut>
    );
  }

  const go = (to: string) => () => router.push(to as never);
  const half = (room - GAP) / 2;
  const me = social.data;
  const leave = async () => {
    setClosing(true);
    await signOut();
    home();
  };

  return (
    <>
      <Job
        tone="profile"
        title="Profile"
        nav={<WalletNav />}
        right={
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            {walletConfig.network === "testnet" ? <TestMoney /> : null}
            <WalletMark address={address} />
          </View>
        }
        top={
          <>
            <View accessible accessibilityLabel={`Your wallet, ${address.slice(0, 6)} to ${address.slice(-4)}`}>
              <Words tall={62}>{`${address.slice(0, 6)} …${address.slice(-4)}`}</Words>
            </View>
            <T w="bold" size={17} lh={1.3} style={{ marginTop: 10 }}>
              {passkeyWallet ? "Opens with your passkey.\nNo password, no seed phrase." : "Preview: not signed in on this phone."}
            </T>
            <View style={{ flexDirection: "row", gap: GAP, marginTop: 18 }}>
              <CopyWide value={address} label="Copy address" style={{ flex: 1, paddingHorizontal: 12 }} />
              <Quiet label="Show my code" onPress={go("/receive")} style={{ flex: 1, minHeight: 58, borderRadius: 29, paddingHorizontal: 12 }} />
            </View>
          </>
        }
      >
        <View style={{ gap: GAP }}>
          <Tile tone="safe" name="Your passkey" onPress={() => setSheet("passkey")} style={{ minHeight: 168 }}>
            <T size={15} lh={1.3} style={{ marginTop: 8, maxWidth: "50%" }}>
              How this wallet opens, and how to keep it.
            </T>
            <Fingerprint width={138} style={{ position: "absolute", right: 52, bottom: -50 }} />
          </Tile>

          <View style={{ flexDirection: "row", gap: GAP }}>
            <Tile tone="plain" name="Settings" line="Light or dark, and hidden amounts." onPress={go("/settings")} style={{ flex: 1, minHeight: 204 }}>
              <BigSwitch />
            </Tile>
            {passkeyWallet ? (
              // A phone breaks this word anywhere but after its hyphen.
              <Tile tone="quantum" name={half < 172 ? "Quantum-\nsafe signing" : "Quantum-safe signing"} aside={null} line="A second key, made by your passkey. A preview." onPress={go("/quantum")} style={{ flex: 1, minHeight: 204 }}>
                <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ marginTop: "auto", paddingTop: 16 }}>
                  <Big text="2 keys" room={half - 32} max={96} />
                </View>
              </Tile>
            ) : null}
          </View>

          {FEED ? (
            <Tile tone="feed" name={me ? `@${me.handle}` : social.data === null ? "Join the feed" : "The feed"} onPress={go(me ? `/u/${me.handle}` : social.data === null ? "/onboarding" : "/feed")} style={{ minHeight: 138 }}>
              <T size={15} lh={1.3} style={{ marginTop: 8, maxWidth: "54%" }}>
                {me ? "Your profile on the feed. A preview, on Sui testnet." : social.data === null ? "Pick a name to post and follow. A preview, on Sui testnet." : "A preview, on Sui testnet."}
              </T>
              {me ? (
                <View style={{ position: "absolute", right: 52, bottom: -30 }}>
                  <Face address={address} blob={me.avatarBlobId} size={Math.min(116, room * 0.3)} />
                </View>
              ) : (
                <Huge size={112} right={52} bottom={2}>
                  @
                </Huge>
              )}
            </Tile>
          ) : null}

          <View style={{ flexDirection: "row", gap: GAP }}>
            <Tile tone="add" name="Help" line="What people ask." onPress={() => setSheet("help")} style={{ flex: 1, minHeight: 190 }}>
              <Huge size={128} right={16} bottom={-23}>
                ?
              </Huge>
            </Tile>
            <Tile tone="home" name="About ReeF" line={update ? `Version ${update.version} is out.` : installed.version ? `Version ${installed.version}, and updates.` : "This app, and updates."} onPress={go("/about")} style={{ flex: 1, minHeight: 190 }}>
              <View style={{ position: "absolute", right: 14, bottom: 14 }}>
                <ReefMark size={Math.min(92, half * 0.46)} />
              </View>
              {/* Something new is there. */}
              {update ? <View style={{ position: "absolute", left: 16, bottom: 16, width: 16, height: 16, borderRadius: 8, backgroundColor: "#15151a" }} /> : null}
            </Tile>
          </View>

          <View style={{ marginTop: 14 }}>
            <Name>More of your wallet</Name>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP }}>
              <ToneChip tone="activity" icon="receipt" label="Activity" onPress={() => router.replace("/activity" as never)} />
              <ToneChip tone="shop" icon="shop" label="Shop" onPress={go("/shop")} />
              <ToneChip tone="earn" icon="up" label="Earn" onPress={go("/earn")} />
              <ToneChip tone="cashout" icon="bank" label="Cash out" onPress={go("/cashout")} />
              <ToneChip tone="home" icon="out" label="On Sui" onPress={() => void Linking.openURL(wallet.explorerAddressUrl(walletConfig!.network, address))} />
            </View>
          </View>

          <Quiet label="Sign out" danger onPress={() => setSheet("out")} style={{ marginTop: 18 }} />
          <T size={14.5} color="soft" lh={1.35}>
            This phone forgets the wallet. Your passkey and money stay, and “I already have a wallet” opens it again.
          </T>
        </View>
      </Job>
      <PasskeySheet made open={sheet === "passkey"} onClose={close} />
      <HelpSheet open={sheet === "help"} onClose={close} />
      <SignOut address={address} open={sheet === "out"} onClose={close} signOut={leave} />
    </>
  );
}
