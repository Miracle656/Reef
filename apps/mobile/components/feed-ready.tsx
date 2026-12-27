import type { TextStyle } from "react-native";
import { T } from "./kit";

/** Under the title of every page and pop-up of the feed, but for the feed itself and the pages for somebody signed out: those say it in a full sentence. */
export const PREVIEW = "Preview · Sui testnet";

/**
 * Said in full where the feed begins: it runs on Sui's test network, beside a
 * wallet that holds real money. People must be able to tell the two apart at a
 * glance, and know that what they post here may not last.
 */
export const FeedPreviewNote = ({ color = "ink", style }: { color?: "ink" | "soft"; style?: TextStyle }) => (
  <T size={15} color={color} lh={1.35} style={style}>
    <T w="black" size={15} color={color}>
      The feed is a preview.
    </T>
    {" It runs on Sui's test network, so posts and profiles here may be reset. It never touches your money: your wallet is separate."}
  </T>
);
