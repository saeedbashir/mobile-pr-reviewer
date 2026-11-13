import { finishTransaction, type Purchase } from "react-native-iap";
import { api } from "../api";

export async function completePurchase(purchase: Purchase) {
  const ok = await api.grantCoins(purchase.productId, purchase.transactionReceipt);
  if (!ok) {
    throw new Error("grant failed");
  }
  await finishTransaction({ purchase, isConsumable: true });
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
