import { fetch as expoFetch } from "expo/fetch";
import { createSuiClient } from "@umbra/core";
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
