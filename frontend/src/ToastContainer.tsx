/**
 * Global toast notification container.
 * Reads from Zustand store and renders Polaris Toast components.
 * Place once in App.tsx — all pages use useAppStore().addToast() to trigger.
 */

import { Toast } from "@shopify/polaris";
import { useAppStore } from "./stores";

export function ToastContainer() {
  const toasts = useAppStore((s) => s.toasts);
  const removeToast = useAppStore((s) => s.removeToast);

  if (toasts.length === 0) return null;

  // Polaris Toast only renders one at a time; show the first and let it dismiss
  const current = toasts[0];

  return (
    <Toast
      content={current.content}
      duration={current.duration ?? 3000}
      error={current.tone === "error"}
      onDismiss={() => removeToast(current.id)}
    />
  );
}
