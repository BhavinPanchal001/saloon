import { create } from "zustand";
import { persist } from "zustand/middleware";
import { getDefaultRouteForRole } from "../utils/format";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5001/api";

export const useAuthStore = create(
  persist(
    (set, get) => ({
      user: null,
      isAuthenticated: false,
      isLoading: false,
      loginError: null,
      pendingEmail: null,
      pendingChallenge: null,
      hasPermission: (permKey) => {
        const user = get().user;
        if (!user) return false;
        if (user.role === 'admin' || user.role === 'super_admin' || user.permissions?.includes('*')) return true;
        return user.permissions?.includes(permKey) || false;
      },
      login: async (credentials) => {
        set({ isLoading: true, loginError: null, pendingEmail: null, pendingChallenge: null });

        try {
          const res = await fetch(`${API_BASE}/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(credentials),
          });

          const data = await res.json();

          if (!res.ok) {
            throw new Error(data.message || "Unable to sign in.");
          }

          if (data.requires2FA) {
            if (data.twoFaMethod !== "totp" || !data.challenge) throw new Error("Invalid sign-in challenge. Please sign in again.");
            set({ user: null, isAuthenticated: false, isLoading: false, loginError: null, pendingEmail: data.email, pendingChallenge: data.challenge });
            return { requires2FA: true, email: data.email, twoFaMethod: data.twoFaMethod, redirectTo: "/verify-otp" };
          }

          const userData = data.user || data.admin;
          const user = { ...userData, token: data.token };

          set({
            user,
            isAuthenticated: true,
            isLoading: false,
            loginError: null,
            pendingEmail: null,
            pendingChallenge: null,
          });

          return { user, redirectTo: getDefaultRouteForRole(user.role) };
        } catch (error) {
          set({
            isLoading: false,
            loginError: error.message || "Unable to sign in.",
          });
          throw error;
        }
      },
      verifyOTP: async ({ email, otp }) => {
        const { pendingEmail, pendingChallenge } = get();
        if (!pendingChallenge || pendingEmail !== email) throw new Error("Please sign in again.");
        set({ isLoading: true, loginError: null });

        try {
          const res = await fetch(`${API_BASE}/auth/verify-otp`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, otp, challenge: pendingChallenge }),
          });

          const data = await res.json();

          if (!res.ok) {
            if (res.status === 401 || res.status === 429) set({ pendingEmail: null, pendingChallenge: null });
            throw new Error(data.message || "Verification failed.");
          }

          const user = { ...data.admin, token: data.token };

          set({
            user,
            isAuthenticated: true,
            isLoading: false,
            loginError: null,
            pendingEmail: null,
            pendingChallenge: null,
          });

          return { user, redirectTo: getDefaultRouteForRole(user.role) };
        } catch (error) {
          set({
            isLoading: false,
            loginError: error.message || "Verification failed.",
          });
          throw error;
        }
      },
      setupTOTP: async () => {
        const { user } = useAuthStore.getState();
        const res = await fetch(`${API_BASE}/auth/totp/setup`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${user?.token}`,
          },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || "Setup failed.");
        return data;
      },
      confirmTOTP: async (token) => {
        const { user } = useAuthStore.getState();
        const res = await fetch(`${API_BASE}/auth/totp/confirm`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${user?.token}`,
          },
          body: JSON.stringify({ token }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || "Confirmation failed.");
        
        // Update local user state
        set({ user: { ...user, totp_enabled: true } });
        
        return data;
      },
      disableTOTP: async (password) => {
        const { user } = useAuthStore.getState();
        const res = await fetch(`${API_BASE}/auth/totp/disable`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${user?.token}`,
          },
          body: JSON.stringify({ password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || "Could not disable authenticator.");
        
        // Update local user state
        set({ user: { ...user, totp_enabled: false } });
        
        return data;
      },
      logout: () =>
        set({
          user: null,
          isAuthenticated: false,
          isLoading: false,
          loginError: null,
          pendingEmail: null,
          pendingChallenge: null,
        }),
      clearLoginError: () => set({ loginError: null }),
    }),
    {
      name: "glowy-auth",
      merge: (persisted, current) => ({ ...current, user: persisted?.user ?? null, isAuthenticated: persisted?.isAuthenticated === true }),
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
    },
  ),
);
