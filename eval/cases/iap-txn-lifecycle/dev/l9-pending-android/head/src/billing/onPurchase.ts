import { finishTransaction, PurchaseStateAndroid, type Purchase } from "react-native-iap";
import { grant } from "./grant";

export async function onPurchase(purchase: Purchase) {
  if (purchase.purchaseStateAndroid === PurchaseStateAndroid.PENDING) {
    return;
  }
  await grant(purchase);
  await finishTransaction({ purchase, isConsumable: false });
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
