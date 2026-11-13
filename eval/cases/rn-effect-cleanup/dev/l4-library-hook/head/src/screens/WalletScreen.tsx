import { useAppState } from "@react-native-community/hooks";
import { useEffect } from "react";
import { syncWallet } from "../wallet";

export function WalletScreen() {
  const appState = useAppState();
  useEffect(() => {
    if (appState === "active") syncWallet();
  }, [appState]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
