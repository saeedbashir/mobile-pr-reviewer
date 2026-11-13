import { useQuery } from "@tanstack/react-query";
import { api } from "../api";

export function OrdersScreen({ status }: { status: string }) {
  const { data } = useQuery({ queryKey: ["orders", status], queryFn: () => api.orders(status) });
  return data ? null : null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
