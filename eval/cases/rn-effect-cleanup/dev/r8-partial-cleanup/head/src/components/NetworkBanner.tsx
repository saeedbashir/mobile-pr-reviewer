import { useEffect, useState } from "react";
import NetInfo from "@react-native-community/netinfo";
import { AppState } from "react-native";

export function NetworkBanner() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((s) => setOnline(!!s.isConnected));
    AppState.addEventListener("change", () => NetInfo.refresh());
    return () => unsubscribe();
  }, []);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
