const STRIPE_API = "https://api.stripe.com/v1";

export async function refundCharge(chargeId: string): Promise<void> {
  const res = await fetch(`${STRIPE_API}/refunds`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.EXPO_PUBLIC_STRIPE_SECRET_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: `charge=${encodeURIComponent(chargeId)}`,
  });
  if (!res.ok) throw new Error(`refund failed: ${res.status}`);
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
