import { finishTransaction, purchaseUpdatedListener, type Purchase } from "react-native-iap";
import { api } from "../api";

export function listenForPurchases() {
  return purchaseUpdatedListener(async (purchase: Purchase) => {
    const ok = await api.grantPremium(purchase.productId, purchase.purchaseToken);
    if (!ok) return;
    await finishTransaction({ purchase });
  });
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
