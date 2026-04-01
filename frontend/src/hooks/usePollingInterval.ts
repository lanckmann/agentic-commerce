import { useEffect, useRef, useCallback } from "react";
import { useAppStore } from "../stores/useAppStore";

interface UsePollingOptions {
  /** Polling interval in milliseconds */
  intervalMs: number;
  /** Whether polling is enabled (default: true) */
  enabled?: boolean;
  /** Whether to call immediately on mount (default: true) */
  immediate?: boolean;
}

/**
 * Hook for polling with automatic Page Visibility awareness.
 * Suspends polling when the browser tab is not visible.
 *
 * Usage:
 *   usePollingInterval(() => fetchData(), { intervalMs: 30000 });
 */
export function usePollingInterval(
  callback: () => void | Promise<void>,
  options: UsePollingOptions
): void {
  const { intervalMs, enabled = true, immediate = true } = options;
  const isPageVisible = useAppStore((s) => s.isPageVisible);
  const savedCallback = useRef(callback);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Always update ref to latest callback
  useEffect(() => {
    savedCallback.current = callback;
  }, [callback]);

  const tick = useCallback(() => {
    savedCallback.current();
  }, []);

  useEffect(() => {
    // Don't poll if disabled or page is hidden
    if (!enabled || !isPageVisible) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }

    // Call immediately if requested
    if (immediate) {
      tick();
    }

    intervalRef.current = setInterval(tick, intervalMs);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [enabled, isPageVisible, intervalMs, immediate, tick]);
}
