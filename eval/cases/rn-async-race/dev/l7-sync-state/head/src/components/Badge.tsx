import { useEffect, useState } from "react";

export function Badge({ count }: { count: number }) {
  const [label, setLabel] = useState("");
  useEffect(() => {
    setLabel(count > 99 ? "99+" : String(count));
  }, [count]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
