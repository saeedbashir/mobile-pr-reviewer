import { Linking } from "react-native";

export function ShareButton({ url }: { url: string }) {
  const onPress = () => {
    Linking.openURL(url);
  };
  return onPress ? null : null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
