import { MMKV } from "react-native-mmkv";
import { getOrCreateStorageKey } from "./storageKey";

let storage: MMKV | null = null;

async function sessionStorage(): Promise<MMKV> {
  if (!storage) {
    // The key is generated once and kept in the Keychain (see storageKey.ts).
    const encryptionKey = await getOrCreateStorageKey();
    storage = new MMKV({ id: "session", encryptionKey });
  }
  return storage;
}

export async function saveRefreshToken(token: string): Promise<void> {
  (await sessionStorage()).set("refreshToken", token);
}

export async function clearSession(): Promise<void> {
  (await sessionStorage()).clearAll();
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
