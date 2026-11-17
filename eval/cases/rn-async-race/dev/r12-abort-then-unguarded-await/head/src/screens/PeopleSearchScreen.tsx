import { useEffect, useState } from "react";
import { enrichWithAvatars } from "../avatars";

export function PeopleSearchScreen({ query }: { query: string }) {
  const [items, setItems] = useState<unknown[]>([]);
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      const res = await fetch(`/people?q=${query}`, { signal: ctrl.signal });
      const people = await res.json();
      const enriched = await enrichWithAvatars(people);
      setItems(enriched);
    })().catch(() => {});
    return () => ctrl.abort();
  }, [query]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
