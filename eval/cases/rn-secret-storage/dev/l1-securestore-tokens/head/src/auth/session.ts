import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { api } from "../api/client";

export type LoginResult = { userId: string; accessToken: string; refreshToken: string };

export async function signIn(email: string, password: string): Promise<LoginResult> {
  const res = await api.post<LoginResult>("/auth/login", { email, password });
  await AsyncStorage.setItem("lastUserId", res.data.userId);
  await SecureStore.setItemAsync("accessToken", res.data.accessToken);
  await SecureStore.setItemAsync("refreshToken", res.data.refreshToken);
  return res.data;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
