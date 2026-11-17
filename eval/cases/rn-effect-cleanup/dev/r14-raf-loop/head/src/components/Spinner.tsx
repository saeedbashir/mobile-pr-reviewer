import { useEffect, useRef } from "react";
import { Animated } from "react-native";

export function Spinner() {
  const angle = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let value = 0;
    const update = () => {
      value = (value + 6) % 360;
      angle.setValue(value);
    };
    const loop = () => {
      update();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }, [angle]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
