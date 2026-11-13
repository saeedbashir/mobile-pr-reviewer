import { useState } from "react";
import { api } from "../api";

export function LoginScreen() {
  const [error, setError] = useState("");
  const onSubmit = async (email: string, password: string) => {
    const r = await api.login(email, password);
    if (!r.ok) setError(r.message);
  };
  return onSubmit ? null : null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
