import { useEffect } from "react";
import { Alert, Button, Text, View } from "react-native";
import { useIAP } from "react-native-iap";
import { api } from "../api";

const COINS = "coins_100";

export function CoinShop() {
  const { connected, products, fetchProducts, requestPurchase, finishTransaction } = useIAP({
    onPurchaseSuccess: async (purchase) => {
      const ok = await api.grant(purchase.productId, purchase.purchaseToken);
      if (!ok) return;
      await finishTransaction({ purchase, isConsumable: true });
    },
    onPurchaseError: (error) => Alert.alert("Purchase failed", error.message),
  });

  useEffect(() => {
    if (connected) fetchProducts({ skus: [COINS], type: "in-app" });
  }, [connected, fetchProducts]);

  const coins = products.find((p) => p.id === COINS);
  const buy = () => requestPurchase({ request: { ios: { sku: COINS }, android: { skus: [COINS] } }, type: "in-app" });

  return (
    <View>
      <Text>{coins?.displayPrice ?? "..."}</Text>
      <Button title="Buy 100 coins" onPress={buy} />
    </View>
  );
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
