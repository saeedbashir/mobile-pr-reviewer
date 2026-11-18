import * as Sentry from "@sentry/react-native";
import { initializeApp } from "firebase/app";

const firebaseConfig = {
  apiKey: "example-firebase-web-api-key",
  authDomain: "example-app.firebaseapp.com",
  projectId: "example-app",
  appId: "1:000000000000:web:0000example",
};

export function initMonitoring(): void {
  Sentry.init({ dsn: "https://examplepublickey@o0.ingest.sentry.io/0", enabled: !__DEV__ });
  initializeApp(firebaseConfig);
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
