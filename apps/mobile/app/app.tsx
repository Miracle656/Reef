import { Linking, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { apps } from "@umbra/core";
import { FEATURED, KIND, lineOf, pageTint } from "@umbra/ui/app-looks";
import { TONE } from "@umbra/ui/tones";
import { OUR_SITE, noteVisit, useAppRatings, useDirectory, useMiniApp } from "@/lib/apps";
import { AppIcon, EVENLY, RatingChip } from "@/components/app-icon";
import { AppReviews } from "@/components/app-reviews";
import { Big, Bone, Fact, Job, JobSkeleton, JobStuck, Main, Notice, Quiet, T, ToneLink, Words, useShort } from "@/components/kit";

/**
 * One app's page (repo CLAUDE.md D-20): what it is, a button that opens it in
 * ReeF's browser, and its reviews. A listed app (`llama:<slug>`) is what
 * DefiLlama says it is; any other site (`web:<host>`) is what the small file
 * on its own address says, when it has one, or just that address.
 */
export default function AppPage() {
  const params = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const short = useShort();
  const id = apps.AppIdSchema.safeParse(params.id).success ? String(params.id) : null;
  const origin = id ? apps.originForAppId(id) : null;
  const directory = useDirectory();
  const rating = useAppRatings().get(id ?? "");
  const mini = useMiniApp(id);

  const everything = () => router.push("/apps" as never);
  if (!id) {
    return (
      <JobStuck tone="plain" title="App" action={<Main label="See all apps" onPress={everything} />}>
        That isn&apos;t an app ReeF knows.
      </JobStuck>
    );
  }
  const listed = directory.data?.find((a) => a.id === id);
  if (!listed && (origin ? mini.isLoading : directory.isPending)) {
    const tint = FEATURED.find((f) => f.id === id)?.tint ?? "plain";
    return (
      <JobSkeleton tone={tint} title="App">
        <Bone width={96} height={16} />
        <Bone width="58%" height={84} radius={24} style={{ marginTop: 10 }} />
        {[0, 1, 2].map((i) => (
          <Bone key={i} width="100%" height={20} style={{ marginTop: 26 }} />
        ))}
      </JobSkeleton>
    );
  }
  if (!listed && !origin) {
    return (
      <JobStuck tone="plain" title="App" onRetry={directory.isError ? () => void directory.refetch() : undefined} action={directory.isError ? <Quiet label="See all apps" onPress={everything} /> : <Main label="See all apps" onPress={everything} />}>
        {directory.isError ? "This app can't be found right now." : "That isn't an app ReeF knows."}
      </JobStuck>
    );
  }

  const site = mini.data;
  const url = listed?.url ?? site?.homeUrl ?? origin!;
  const host = new URL(url).host;
  const name = listed?.name ?? site?.name ?? host;
  const tint = listed ? pageTint(listed) : TONE.home;
  const held = listed ? apps.formatTvl(listed.tvlUsd) : "";
  const about = listed?.description.trim() ?? "";
  const alike = listed ? directory.data!.filter((a) => a.category === listed.category).length : 0;
  const icon = short ? 108 : 152;

  return (
    <Job
      tone={tint}
      title={listed ? KIND[listed.category].name : site ? "Mini app" : "Site"}
      // It chose its own name: its address stands over it.
      note={listed ? undefined : host}
      right={<RatingChip rating={rating} />}
      step={id}
      top={
        <>
          <AppIcon app={{ name, iconUrl: listed?.iconUrl ?? site?.iconUrl ?? null }} size={icon} lifted />
          <View style={{ marginTop: short ? 16 : 22 }}>
            <Words tall={short ? 46 : 58}>{name}</Words>
          </View>
          <T {...EVENLY} w="bold" size={19} lh={1.2} track={-0.015} style={{ marginTop: 12 }}>
            {listed ? lineOf(listed) : site?.description.trim() || "It opens inside ReeF, with your wallet ready to connect."}
          </T>
        </>
      }
      foot={
        <Main
          label="Open"
          onPress={() => {
            noteVisit(id);
            router.push({ pathname: "/browser", params: { url, app: id } } as never);
          }}
        />
      }
    >
      {held ? (
        <View style={{ marginBottom: 8 }}>
          <T w="bold" size={16.5}>
            Held on Sui
          </T>
          <Big text={held} max={132} />
        </View>
      ) : null}
      <Fact label="Web address">{host}</Fact>
      {site?.developer ? (
        <Fact label="Made by" note="In the site's own words">
          {site.developer}
        </Fact>
      ) : null}
      {site ? <Fact label="Network">{site.networks.includes("mainnet") ? "Sui" : "Sui testnet, test money"}</Fact> : null}
      <Fact label="Opens" last>
        Inside ReeF, with your wallet ready to connect
      </Fact>
      <Quiet icon="out" label="Open in my browser instead" onPress={() => void Linking.openURL(url).catch(() => undefined)} style={{ marginTop: 6 }} />

      {about ? (
        <View style={{ marginTop: 28 }}>
          <T w="black" size={18} track={-0.02} accessibilityRole="header">
            What it is
          </T>
          <T size={17} lh={1.35} color="soft" style={{ marginTop: 6 }}>
            {about}
          </T>
          <T size={14.5} color="soft" style={{ marginTop: 8 }}>
            {held ? "These words and the dollar figure come from DefiLlama." : "These words come from DefiLlama."}
          </T>
        </View>
      ) : null}
      <View style={{ marginTop: 22 }}>
        <Notice>
          <T size={15} lh={1.35}>
            <T w="black" size={15} lh={1.35}>
              {listed ? "ReeF lists this app but didn't make it and hasn't checked it." : host === OUR_SITE ? "This is ReeF's own site." : "ReeF didn't make this site and hasn't checked it."}
            </T>
            {listed ? " Nothing is signed until you approve it." : " It can't move anything: every transaction needs your approval."}
          </T>
        </Notice>
      </View>

      <T w="black" size={30} track={-0.03} accessibilityRole="header" style={{ marginTop: 38, marginBottom: 14 }}>
        Reviews
      </T>
      <AppReviews app={id} name={name} tone={tint} />

      {listed && alike > 1 ? (
        <View style={{ marginTop: 34 }}>
          <ToneLink tone={KIND[listed.category].tint} icon="search" line={KIND[listed.category].line} onPress={() => router.push({ pathname: "/apps", params: { see: listed.category } } as never)}>
            {`${alike} apps like this`}
          </ToneLink>
        </View>
      ) : null}
    </Job>
  );
}
