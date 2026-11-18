import Config from "react-native-config";
import { authorize } from "react-native-app-auth";

const config = {
  issuer: Config.OAUTH_ISSUER,
  clientId: Config.OAUTH_CLIENT_ID,
  clientSecret: Config.OAUTH_CLIENT_SECRET,
  redirectUrl: "com.example.app:/oauth",
  scopes: ["openid", "profile", "offline_access"],
  usePKCE: false,
};

export function signInWithProvider() {
  return authorize(config);
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
