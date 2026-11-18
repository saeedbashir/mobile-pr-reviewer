import { Platform } from "react-native";

export function initSdks(userId: string | null): void {
  if (Platform.OS === "web") return;
  void userId;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
