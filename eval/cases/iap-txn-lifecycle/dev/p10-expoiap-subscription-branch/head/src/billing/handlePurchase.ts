import { finishTransaction, type Purchase } from "expo-iap";
import { grant } from "./grant";

export async function handlePurchase(purchase: Purchase) {
  if (purchase.productId.startsWith("coins.")) {
    await grant(purchase);
    await finishTransaction({ purchase, isConsumable: true });
    return;
  }
  if (purchase.productId.startsWith("sub.")) {
    await grant(purchase);
    return;
  }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
