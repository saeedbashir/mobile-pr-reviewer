export type EventName = "login_succeeded" | "logout";

export function track(name: EventName): void {
  globalThis.__analytics?.push(name);
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
