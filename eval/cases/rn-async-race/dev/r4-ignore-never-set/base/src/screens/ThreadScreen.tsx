import { useEffect, useState } from "react";
import { api } from "../api";

export function ThreadScreen({ threadId }: { threadId: string }) {
  const [messages, setMessages] = useState<string[]>([]);
  useEffect(() => {
    let ignore = false;
  }, [threadId]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
