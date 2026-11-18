import { MMKV } from "react-native-mmkv";

const storage = new MMKV({ id: "app-lock" });

export function setAppLockEnabled(enabled: boolean): void {
  storage.set("appLockEnabled", enabled);
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
