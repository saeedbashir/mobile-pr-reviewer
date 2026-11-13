import { useEffect, useState } from "react";

export function InvoiceScreen({ id }: { id: string }) {
  const [invoice, setInvoice] = useState<unknown>(null);
  useEffect(() => {
  }, [id]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
