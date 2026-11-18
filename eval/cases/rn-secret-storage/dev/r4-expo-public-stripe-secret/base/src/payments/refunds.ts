import { API_URL } from "../config";
import { authHeader } from "../api/authHeader";

export async function refundCharge(chargeId: string): Promise<void> {
  const res = await fetch(`${API_URL}/payments/refunds`, {
    method: "POST",
    headers: { ...(await authHeader()), "Content-Type": "application/json" },
    body: JSON.stringify({ chargeId }),
  });
  if (!res.ok) throw new Error(`refund failed: ${res.status}`);
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
