import { useEffect, useEffectEvent, useState } from "react";
import { api } from "../api";

export function ProfileCardScreen({ userId }: { userId: string }) {
  const [profile, setProfile] = useState<unknown>(null);
  const onLoaded = useEffectEvent((data: unknown) => setProfile(data));
  useEffect(() => {
    api.getProfile(userId).then(onLoaded);
  }, [userId]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
