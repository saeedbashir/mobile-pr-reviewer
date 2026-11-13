import { useRef, useState } from "react";
import { api } from "../api";

export function Suggest() {
  const [items, setItems] = useState<string[]>([]);
  const seq = useRef(0);
  const onChangeText = async (text: string) => {
    const mine = ++seq.current;
    const r = await api.suggest(text);
    if (mine === seq.current) setItems(r);
  };
  return onChangeText ? null : null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
