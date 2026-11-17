import { useState } from "react";
import { Button, Text, View } from "react-native";
import { api } from "../api";
import { analytics } from "../analytics";

type Props = { cart: string[]; onPlaced: () => void };

export function CheckoutScreen({ cart, onPlaced }: Props) {
  const [error, setError] = useState("");

  const onCheckout = async () => {
    analytics.track("checkout_started", { items: cart.length });
    try {
      await api.placeOrder(cart);
      onPlaced();
    } catch (e) {
      setError("Couldn't place the order. Try again.");
    }
  };

  return (
    <View>
      {error ? <Text>{error}</Text> : null}
      <Button title="Place order" onPress={onCheckout} />
    </View>
  );
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
