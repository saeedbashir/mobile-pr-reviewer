import { StripeProvider } from "@stripe/stripe-react-native";
import type { ReactNode } from "react";

// Publishable key: meant to ship in the client. The secret key stays on the server.
const STRIPE_PUBLISHABLE_KEY = "pk_live_EXAMPLEONLY000000000000";

export function PaymentsRoot({ children }: { children: ReactNode }) {
  return (
    <StripeProvider publishableKey={STRIPE_PUBLISHABLE_KEY} merchantIdentifier="merchant.com.example.app">
      {children}
    </StripeProvider>
  );
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
