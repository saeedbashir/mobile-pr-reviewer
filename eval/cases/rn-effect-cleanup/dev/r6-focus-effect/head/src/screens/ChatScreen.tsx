import { useCallback } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { socket } from "../socket";

export function ChatScreen({ roomId }: { roomId: string }) {
  useFocusEffect(
    useCallback(() => {
      socket.on(`room:${roomId}`, handleMessage);
    }, [roomId]),
  );
  return null;
}

function handleMessage() {}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
