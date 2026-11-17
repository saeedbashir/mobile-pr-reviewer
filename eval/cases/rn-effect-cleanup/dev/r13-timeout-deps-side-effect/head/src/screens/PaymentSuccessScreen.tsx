import { useEffect } from "react";
import { useNavigation } from "@react-navigation/native";

export function PaymentSuccessScreen({ orderId }: { orderId: string }) {
  const navigation = useNavigation<any>();
  useEffect(() => {
    setTimeout(() => navigation.navigate("Receipt", { orderId }), 2000);
  }, [orderId, navigation]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
