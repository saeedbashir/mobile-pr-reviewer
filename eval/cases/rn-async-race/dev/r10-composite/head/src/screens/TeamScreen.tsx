import { useEffect, useState } from "react";
import { api } from "../api";

export function TeamScreen({ teamId }: { teamId: string }) {
  const [members, setMembers] = useState<string[]>([]);
  useEffect(() => {
    api.members(teamId).then(setMembers);
  }, [teamId]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
