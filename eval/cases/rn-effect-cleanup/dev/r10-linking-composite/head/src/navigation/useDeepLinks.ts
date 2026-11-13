import { useEffect } from "react";
import { Linking } from "react-native";
import { route } from "./route";

export function useDeepLinks() {
  useEffect(() => {
    Linking.addEventListener("url", ({ url }) => route(url));
  }, []);
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
