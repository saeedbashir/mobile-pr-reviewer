import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

export function useAppActive() {
  const state = useSyncExternalStore(
    (cb) => {
      const sub = AppState.addEventListener("change", cb);
      return () => sub.remove();
    },
    () => AppState.currentState,
  );
  return state === "active";
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
