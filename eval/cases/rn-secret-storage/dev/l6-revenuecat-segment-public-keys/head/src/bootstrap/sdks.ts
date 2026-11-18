import { createClient } from "@segment/analytics-react-native";
import Purchases from "react-native-purchases";
import { Platform } from "react-native";

// RevenueCat public SDK keys and the Segment write key are public by design.
const REVENUECAT_KEY = Platform.OS === "ios" ? "appl_EXAMPLEONLYpublicSdkKey" : "goog_EXAMPLEONLYpublicSdkKey";

export const segment = createClient({ writeKey: process.env.EXPO_PUBLIC_SEGMENT_WRITE_KEY ?? "" });

export function initSdks(userId: string | null): void {
  if (Platform.OS === "web") return;
  Purchases.configure({ apiKey: REVENUECAT_KEY, appUserID: userId });
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
