import { fetch as expoFetch } from "expo/fetch";
import * as SecureStore from "expo-secure-store";
import { createSuiClient, wallet } from "@umbra/core";
import { walletConfig } from "./config";

/**
 * The wallet's connection to the Sui network on a phone.
 *
 * It uses Expo's `fetch`, not React Native's. The network speaks gRPC-web: raw
 * bytes out, raw bytes back. React Native's own fetch gets that wrong (seen on
 * a real phone: looking up a .sui name failed while every plain HTTPS call
 * worked). Expo's follows the web standard, bytes and streams included.
 */
export const walletClient = walletConfig ? createSuiClient(walletConfig, { fetch: expoFetch as unknown as typeof globalThis.fetch }) : null;

// What is sent is written down on this phone first: an app closed before the answer came still knows to ask about it (`runSigned` in core).
const LOST_KEY = "reef.lost";
wallet.keepLostIn({ read: () => SecureStore.getItem(LOST_KEY), write: (text) => SecureStore.setItem(LOST_KEY, text) });
