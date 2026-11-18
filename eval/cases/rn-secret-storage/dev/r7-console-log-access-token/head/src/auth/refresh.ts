import { API_URL } from "../config";
import { saveTokens } from "./secureTokens";

export type Tokens = { accessToken: string; refreshToken: string; expiresAt: number };

export async function refreshTokens(refreshToken: string): Promise<Tokens> {
  const res = await fetch(`${API_URL}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken }),
  });
  if (!res.ok) throw new Error(`refresh failed: ${res.status}`);
  const tokens = (await res.json()) as Tokens;
  console.log("[auth] refreshed, new access token:", tokens.accessToken);
  await saveTokens(tokens);
  return tokens;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
