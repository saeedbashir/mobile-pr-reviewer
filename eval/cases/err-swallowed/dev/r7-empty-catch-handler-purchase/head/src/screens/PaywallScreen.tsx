import { Button, View } from "react-native";
import Purchases, { PurchasesPackage } from "react-native-purchases";

type Props = { pkg: PurchasesPackage; onUnlocked: () => void };

export function PaywallScreen({ pkg, onUnlocked }: Props) {
  const onBuy = () => {
    Purchases.purchasePackage(pkg).then(() => onUnlocked()).catch(() => {});
  };

  return (
    <View>
      <Button title={pkg.product.priceString} onPress={onBuy} />
    </View>
  );
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
