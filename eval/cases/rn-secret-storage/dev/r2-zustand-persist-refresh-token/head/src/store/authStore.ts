import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

type AuthState = {
  userId: string | null;
  refreshToken: string | null;
  locale: string;
  setSession: (userId: string, refreshToken: string) => void;
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      userId: null,
      refreshToken: null,
      locale: "en",
      setSession: (userId, refreshToken) => set({ userId, refreshToken }),
    }),
    {
      name: "auth",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ userId: s.userId, refreshToken: s.refreshToken, locale: s.locale }),
    },
  ),
);

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
