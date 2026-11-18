import crashlytics from "@react-native-firebase/crashlytics";
import { api } from "../api/client";

export async function changePassword(current: string, next: string): Promise<void> {
  crashlytics().log(`changePassword started current=${current} next=${next}`);
  await api.post("/account/password", { current, next });
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
