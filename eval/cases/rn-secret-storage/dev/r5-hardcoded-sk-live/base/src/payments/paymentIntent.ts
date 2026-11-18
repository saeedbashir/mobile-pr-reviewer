import { API_URL } from "../config";
import { authHeader } from "../api/authHeader";

export async function createPaymentIntent(amount: number, currency: string): Promise<string> {
  const res = await fetch(`${API_URL}/payments/intents`, {
    method: "POST",
    headers: { ...(await authHeader()), "Content-Type": "application/json" },
    body: JSON.stringify({ amount, currency }),
  });
  if (!res.ok) throw new Error(`payment intent failed: ${res.status}`);
  const { clientSecret } = (await res.json()) as { clientSecret: string };
  return clientSecret;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
