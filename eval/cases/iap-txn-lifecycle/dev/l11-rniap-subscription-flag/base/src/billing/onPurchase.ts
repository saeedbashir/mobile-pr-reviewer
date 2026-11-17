import { finishTransaction, type Purchase } from "react-native-iap";
import { api } from "../api";

export async function onPurchase(purchase: Purchase) {
  if (purchase.productId !== "pro_lifetime") return;
  const ok = await api.activatePro(purchase.productId, purchase.purchaseToken);
  if (!ok) return;
  await finishTransaction({ purchase });
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
