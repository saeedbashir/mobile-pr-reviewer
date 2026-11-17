import { useCallback, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { api } from "../api";

export function InboxScreen({ filter }: { filter: string }) {
  const [messages, setMessages] = useState<string[]>([]);
  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      api.fetchInbox(filter).then((m) => {
        if (isActive) setMessages(m);
      });
      return () => {
        isActive = false;
      };
    }, [filter]),
  );
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
