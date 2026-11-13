import useSWR from "swr";
import { api } from "../api";

export function StatsScreen({ range }: { range: string }) {
  const { data } = useSWR(["stats", range], () => api.stats(range));
  return data ? null : null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
