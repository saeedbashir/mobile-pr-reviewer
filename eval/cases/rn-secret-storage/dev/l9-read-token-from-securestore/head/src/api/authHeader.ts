import * as SecureStore from "expo-secure-store";

export async function authHeader(): Promise<Record<string, string>> {
  const token = await SecureStore.getItemAsync("accessToken");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
