import { useEffect } from "react";
import { useNavigation } from "@react-navigation/native";
import { refreshInbox } from "../inbox";

export function InboxScreen() {
  const navigation = useNavigation();
  useEffect(() => {
    navigation.addListener("focus", () => {
      refreshInbox();
    });
  }, [navigation]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
