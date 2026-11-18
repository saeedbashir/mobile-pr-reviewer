import AsyncStorage from "@react-native-async-storage/async-storage";

export type Preferences = { theme: "light" | "dark"; locale: string; newCheckout: boolean };

export async function savePreferences(p: Preferences, userId: string): Promise<void> {
  await AsyncStorage.multiSet([
    ["theme", p.theme],
    ["locale", p.locale],
    ["onboardingDone", "1"],
    ["lastUserId", userId],
    ["flag.newCheckout", p.newCheckout ? "1" : "0"],
  ]);
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
