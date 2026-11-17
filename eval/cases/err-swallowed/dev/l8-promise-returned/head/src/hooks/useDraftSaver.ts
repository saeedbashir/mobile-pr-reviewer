import { useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export function useDraftSaver(key: string) {
  return useCallback(
    (text: string) => AsyncStorage.setItem(`draft:${key}`, text),
    [key],
  );
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
