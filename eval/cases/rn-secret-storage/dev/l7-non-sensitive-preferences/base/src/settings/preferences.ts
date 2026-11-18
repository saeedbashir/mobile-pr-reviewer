import AsyncStorage from "@react-native-async-storage/async-storage";

export type Preferences = { theme: "light" | "dark"; locale: string };

export async function savePreferences(p: Preferences): Promise<void> {
  await AsyncStorage.setItem("theme", p.theme);
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
