import { Platform } from "react-native";

/**
 * Sets the Maps key at start-up. The key comes from the build configuration, for example:
 *   initMaps("YOUR_API_KEY")
 */
export function initMaps(apiKey: string): void {
  globalThis.__mapsKey = apiKey;
}

export function mapsProvider(): "google" | "apple" {
  return Platform.OS === "ios" ? "apple" : "google";
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
