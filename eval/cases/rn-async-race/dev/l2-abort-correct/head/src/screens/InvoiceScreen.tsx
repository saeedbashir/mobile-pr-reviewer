import { useEffect, useState } from "react";

export function InvoiceScreen({ id }: { id: string }) {
  const [invoice, setInvoice] = useState<unknown>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/invoices/${id}`, { signal: controller.signal })
      .then((r) => r.json())
      .then(setInvoice)
      .catch(() => {});
    return () => controller.abort();
  }, [id]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
