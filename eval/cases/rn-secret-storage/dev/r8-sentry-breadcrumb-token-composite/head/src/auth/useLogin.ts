import * as Sentry from "@sentry/react-native";
import { useState } from "react";
import { login } from "../api/auth";
import { saveSession } from "./secureSession";
import { track } from "../shared/analytics";

export function useLogin() {
  const [pending, setPending] = useState(false);

  async function submit(email: string, password: string) {
    setPending(true);
    try {
      const res = await login(email, password);
      Sentry.addBreadcrumb({ category: "auth", message: "login succeeded", data: { email, token: res.token } });
      await saveSession(res.token);
      track("login_succeeded");
    } finally {
      setPending(false);
    }
  }

  return { pending, submit };
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
