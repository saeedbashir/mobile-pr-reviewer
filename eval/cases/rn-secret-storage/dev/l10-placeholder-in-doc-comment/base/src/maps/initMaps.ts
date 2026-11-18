import { Platform } from "react-native";

export function mapsProvider(): "google" | "apple" {
  return Platform.OS === "ios" ? "apple" : "google";
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
