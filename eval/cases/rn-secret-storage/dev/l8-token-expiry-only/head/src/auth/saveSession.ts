import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";

export async function saveSession(accessToken: string, expiresAt: number): Promise<void> {
  await SecureStore.setItemAsync("accessToken", accessToken);
  // Only the expiry time, so the splash screen can decide whether to refresh before reading the keychain.
  await AsyncStorage.setItem("tokenExpiresAt", String(expiresAt));
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
