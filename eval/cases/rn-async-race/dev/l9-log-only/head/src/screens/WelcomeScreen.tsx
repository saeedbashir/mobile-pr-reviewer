import { useEffect } from "react";
import { analytics } from "../analytics";

export function WelcomeScreen({ variant }: { variant: string }) {
  useEffect(() => {
    analytics.track("welcome", { variant }).then(() => console.log("tracked"));
  }, [variant]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
