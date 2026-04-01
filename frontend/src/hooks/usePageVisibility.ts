import { useEffect } from "react";
import { useAppStore } from "../stores/useAppStore";

/**
 * Hook that tracks page visibility and updates the global store.
 * Components using polling can check `isPageVisible` to skip fetch when tab is hidden.
 *
 * Usage:
 *   // Call once in App.tsx
 *   usePageVisibility();
 *
 *   // In any component with polling
 *   const isVisible = useAppStore((s) => s.isPageVisible);
 *   useEffect(() => {
 *     if (!isVisible) return;
 *     const interval = setInterval(fetchData, 30000);
 *     return () => clearInterval(interval);
 *   }, [isVisible]);
 */
export function usePageVisibility(): void {
  const setPageVisible = useAppStore((s) => s.setPageVisible);

  useEffect(() => {
    function handleVisibilityChange() {
      setPageVisible(!document.hidden);
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    // Set initial state
    setPageVisible(!document.hidden);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [setPageVisible]);
}
