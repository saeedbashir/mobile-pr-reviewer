const STRIPE_SECRET_KEY = "sk_live_EXAMPLEONLY000000000000";

export async function createPaymentIntent(amount: number, currency: string): Promise<string> {
  const res = await fetch("https://api.stripe.com/v1/payment_intents", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${STRIPE_SECRET_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: `amount=${amount}&currency=${currency}`,
  });
  if (!res.ok) throw new Error(`payment intent failed: ${res.status}`);
  const { client_secret } = (await res.json()) as { client_secret: string };
  return client_secret;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
