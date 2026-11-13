import { useEffect, useState } from "react";
import { catalog } from "../catalog";

export function ProductScreen({ sku }: { sku: string }) {
  const [product, setProduct] = useState<unknown>(null);
  useEffect(() => {
    const load = async () => {
      const p = await catalog.get(sku);
      setProduct(p);
    };
    load();
  }, [sku]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
