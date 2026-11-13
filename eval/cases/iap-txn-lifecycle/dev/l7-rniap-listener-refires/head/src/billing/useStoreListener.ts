import { useEffect } from "react";
import { purchaseUpdatedListener, finishTransaction } from "react-native-iap";
import { verifyOnServer } from "./verify";

export function useStoreListener() {
  useEffect(() => {
    const sub = purchaseUpdatedListener(async (purchase) => {
      const verified = await verifyOnServer(purchase);
      if (!verified) return;
      await finishTransaction({ purchase, isConsumable: false });
    });
    return () => sub.remove();
  }, []);
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
