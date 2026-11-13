import { useEffect, useState } from "react";
import { AppState } from "react-native";

export function HomeScreen() {
  const [active, setActive] = useState(true);
  useEffect(() => {
    AppState.addEventListener("change", (s) => setActive(s === "active"));
  }, []);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
