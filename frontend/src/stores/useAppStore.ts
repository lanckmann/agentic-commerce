import { create } from "zustand";

// ─── Types ──────────────────────────────────────────────────────────────────

export type Locale = "fr" | "en";

export interface AuthState {
  shop: string | null;
  host: string | null;
  isAuthenticated: boolean;
}

export interface NotificationState {
  unreadCount: number;
  lastFetchedAt: number | null;
}

// Toast system
export type ToastTone = "default" | "success" | "error";

export interface ToastMessage {
  id: string;
  content: string;
  tone?: ToastTone;
  duration?: number; // ms, default 3000
}

interface AppState {
  // Auth
  auth: AuthState;
  setAuth: (auth: Partial<AuthState>) => void;

  // Locale
  locale: Locale;
  setLocale: (locale: Locale) => void;

  // Notifications
  notifications: NotificationState;
  setUnreadCount: (count: number) => void;
  markNotificationsFetched: () => void;

  // Page Visibility
  isPageVisible: boolean;
  setPageVisible: (visible: boolean) => void;

  // Polling control
  pollingEnabled: boolean;
  setPollingEnabled: (enabled: boolean) => void;

  // Onboarding
  onboardingCompleted: boolean;
  onboardingStep: number;
  setOnboardingCompleted: (completed: boolean) => void;
  setOnboardingStep: (step: number) => void;

  // Toast notifications
  toasts: ToastMessage[];
  addToast: (toast: Omit<ToastMessage, "id">) => void;
  removeToast: (id: string) => void;
}

// ─── URL Helpers ────────────────────────────────────────────────────────────

function getInitialLocale(): Locale {
  const urlParams = new URLSearchParams(window.location.search);
  const langParam = urlParams.get("lang");
  if (langParam === "en") return "en";
  if (langParam === "fr") return "fr";
  const browserLang = navigator.language?.slice(0, 2);
  if (browserLang === "en") return "en";
  return "fr";
}

function getInitialAuth(): AuthState {
  const urlParams = new URLSearchParams(window.location.search);
  const shop = urlParams.get("shop");
  const host = urlParams.get("host");
  return {
    shop,
    host,
    isAuthenticated: !!shop,
  };
}

// ─── Store ──────────────────────────────────────────────────────────────────

export const useAppStore = create<AppState>((set) => ({
  // Auth
  auth: getInitialAuth(),
  setAuth: (auth) => set((state) => ({ auth: { ...state.auth, ...auth } })),

  // Locale
  locale: getInitialLocale(),
  setLocale: (locale) => set({ locale }),

  // Notifications
  notifications: { unreadCount: 0, lastFetchedAt: null },
  setUnreadCount: (count) =>
    set((state) => ({
      notifications: { ...state.notifications, unreadCount: count },
    })),
  markNotificationsFetched: () =>
    set((state) => ({
      notifications: { ...state.notifications, lastFetchedAt: Date.now() },
    })),

  // Page Visibility
  isPageVisible: true,
  setPageVisible: (visible) => set({ isPageVisible: visible }),

  // Polling control
  pollingEnabled: true,
  setPollingEnabled: (enabled) => set({ pollingEnabled: enabled }),

  // Onboarding
  onboardingCompleted: false,
  onboardingStep: 0,
  setOnboardingCompleted: (completed) => set({ onboardingCompleted: completed }),
  setOnboardingStep: (step) => set({ onboardingStep: step }),

  // Toast notifications
  toasts: [],
  addToast: (toast) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    set((state) => ({
      toasts: [...state.toasts, { id, duration: 3000, tone: "default", ...toast }],
    }));
  },
  removeToast: (id) => {
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }));
  },
}));
