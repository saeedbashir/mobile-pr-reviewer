import { useEffect, useState } from "react";
import { Dimensions } from "react-native";

export function ProfileScreen() {
  const [width, setWidth] = useState(Dimensions.get("window").width);
  useEffect(() => {
    const sub = Dimensions.addEventListener("change", ({ window }) => setWidth(window.width));
    return () => sub.remove();
  }, []);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
