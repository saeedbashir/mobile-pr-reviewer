import * as Keychain from "react-native-keychain";

const SERVICE = "com.example.app.auth";

export async function saveRefreshToken(refreshToken: string): Promise<void> {
  await Keychain.setGenericPassword("refreshToken", refreshToken, {
    service: SERVICE,
    accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function saveServerLogin(username: string, password: string): Promise<void> {
  await Keychain.setInternetCredentials("api.example.com", username, password);
}

export async function clearRefreshToken(): Promise<void> {
  await Keychain.resetGenericPassword({ service: SERVICE });
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
