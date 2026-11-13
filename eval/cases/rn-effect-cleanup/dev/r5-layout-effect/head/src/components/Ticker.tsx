import { useLayoutEffect, useState } from "react";
import { prices } from "../prices";

export function Ticker({ symbol }: { symbol: string }) {
  const [price, setPrice] = useState(0);
  useLayoutEffect(() => {
    prices.subscribe(symbol, setPrice);
  }, [symbol]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
