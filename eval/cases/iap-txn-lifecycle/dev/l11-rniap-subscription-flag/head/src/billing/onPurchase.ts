import { finishTransaction, type Purchase } from "react-native-iap";
import { api } from "../api";

export async function onPurchase(purchase: Purchase) {
  if (purchase.productId !== "pro_monthly") return;
  const ok = await api.activateSubscription(purchase.productId, purchase.purchaseToken);
  if (!ok) return;
  await finishTransaction({ purchase, isConsumable: false });
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
