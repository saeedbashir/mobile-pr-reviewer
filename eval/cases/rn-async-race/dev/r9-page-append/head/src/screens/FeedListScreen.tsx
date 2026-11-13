import { useEffect, useState } from "react";
import { api } from "../api";

export function FeedListScreen({ feed }: { feed: string }) {
  const [items, setItems] = useState<string[]>([]);
  useEffect(() => {
    api.page(feed, 1).then((page) => setItems(page));
  }, [feed]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
