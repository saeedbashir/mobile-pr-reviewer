import { useEffect, useState } from "react";
import NetInfo from "@react-native-community/netinfo";

export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    NetInfo.addEventListener((state) => setOnline(!!state.isConnected));
  }, []);
  return online;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
