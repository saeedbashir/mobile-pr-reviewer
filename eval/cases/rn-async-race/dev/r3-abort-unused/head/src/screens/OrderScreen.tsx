import { useEffect, useState } from "react";

export function OrderScreen({ orderId }: { orderId: string }) {
  const [order, setOrder] = useState<unknown>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/orders/${orderId}`)
      .then((r) => r.json())
      .then(setOrder);
    return () => controller.abort();
  }, [orderId]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
