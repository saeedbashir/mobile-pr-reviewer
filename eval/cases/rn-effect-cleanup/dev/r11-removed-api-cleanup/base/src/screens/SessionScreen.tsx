import { useCallback, useEffect, useState } from "react";
import { AppState, AppStateStatus } from "react-native";

export function SessionScreen() {
  const [state, setState] = useState<AppStateStatus>(AppState.currentState);
  const onChange = useCallback((next: AppStateStatus) => setState(next), []);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
