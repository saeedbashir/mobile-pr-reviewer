import { useEffect, useState } from "react";
import { api } from "../api";

export function SearchBox({ text }: { text: string }) {
  const [hits, setHits] = useState<string[]>([]);
  useEffect(() => {
    const t = setTimeout(() => {
      api.search(text).then(setHits);
    }, 300);
    return () => clearTimeout(t);
  }, [text]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
