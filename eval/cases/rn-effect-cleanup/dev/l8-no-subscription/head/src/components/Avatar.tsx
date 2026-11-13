import { useEffect, useState } from "react";

export function Avatar({ uri }: { uri: string }) {
  const [source, setSource] = useState({ uri });
  useEffect(() => {
    setSource({ uri });
  }, [uri]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
