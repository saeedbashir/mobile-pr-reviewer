import { useState } from "react";
import { Keyboard } from "react-native";
import { useFocusEffect } from "@react-navigation/native";

export function SearchScreen() {
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const onShow = () => setKeyboardOpen(true);
  useFocusEffect(() => {
    const sub = Keyboard.addListener("keyboardDidShow", onShow);
    return () => sub.remove();
  });
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
