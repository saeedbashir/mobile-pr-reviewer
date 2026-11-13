import { useEffect, useState } from "react";
import { api } from "../api";

export function AboutScreen() {
  const [version, setVersion] = useState("");
  useEffect(() => {
    api.version().then(setVersion);
  }, []);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
