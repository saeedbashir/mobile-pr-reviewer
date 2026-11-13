import { useState } from "react";
import { geocode } from "../geo";

export function CityPicker() {
  const [options, setOptions] = useState<string[]>([]);
  const onChangeText = async (text: string) => {
    const found = await geocode(text);
    setOptions(found);
  };
  return onChangeText ? null : null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
