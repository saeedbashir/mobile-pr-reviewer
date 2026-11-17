import { useEffect } from "react";
import { View } from "react-native";
import { api } from "../api";

export function HomeScreen() {
  useEffect(() => {
    // Fire-and-forget on purpose: a failed refresh keeps the previous token, and
    // rejections reach the global handler installed in src/errorReporting.ts.
    void api.refreshPushToken();
  }, []);

  return <View />;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
