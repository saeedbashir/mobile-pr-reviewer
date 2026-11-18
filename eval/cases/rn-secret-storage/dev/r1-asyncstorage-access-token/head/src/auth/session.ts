import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "../api/client";

export type LoginResult = { userId: string; accessToken: string; refreshToken: string };

export async function signIn(email: string, password: string): Promise<LoginResult> {
  const res = await api.post<LoginResult>("/auth/login", { email, password });
  await AsyncStorage.setItem("lastUserId", res.data.userId);
  await AsyncStorage.setItem("accessToken", res.data.accessToken);
  return res.data;
}

export async function getAccessToken(): Promise<string | null> {
  return AsyncStorage.getItem("accessToken");
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
