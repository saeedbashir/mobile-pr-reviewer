import { useEffect, useState } from "react";
import { api } from "../api";

export function UserScreen({ userId }: { userId: string }) {
  const [profile, setProfile] = useState<unknown>(null);
  useEffect(() => {
    api.getProfile(userId).then(setProfile);
  }, [userId]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
