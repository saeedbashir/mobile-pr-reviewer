import * as SecureStore from "expo-secure-store";

export async function saveSession(accessToken: string): Promise<void> {
  await SecureStore.setItemAsync("accessToken", accessToken);
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
