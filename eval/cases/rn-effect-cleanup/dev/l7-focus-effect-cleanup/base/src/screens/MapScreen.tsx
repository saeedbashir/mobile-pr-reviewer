import { useCallback } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { location } from "../location";

export function MapScreen() {
  useFocusEffect(
    useCallback(() => {
    }, []),
  );
  return null;
}

function onFix() {}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
