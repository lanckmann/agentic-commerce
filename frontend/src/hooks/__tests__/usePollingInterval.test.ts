import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { usePollingInterval } from "../usePollingInterval";

// Mock useAppStore
const mockIsPageVisible = vi.fn(() => true);

vi.mock("../../stores/useAppStore", () => ({
  useAppStore: (selector: (state: { isPageVisible: boolean }) => boolean) =>
    selector({ isPageVisible: mockIsPageVisible() }),
}));

describe("usePollingInterval", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mockIsPageVisible.mockReturnValue(true);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("Basic Polling", () => {
    it("calls callback immediately when immediate is true", () => {
      const callback = vi.fn();

      renderHook(() =>
        usePollingInterval(callback, {
          intervalMs: 1000,
          immediate: true,
        })
      );

      expect(callback).toHaveBeenCalledTimes(1);
    });

    it("does not call callback immediately when immediate is false", () => {
      const callback = vi.fn();

      renderHook(() =>
        usePollingInterval(callback, {
          intervalMs: 1000,
          immediate: false,
        })
      );

      expect(callback).not.toHaveBeenCalled();
    });

    it("calls callback at specified interval", () => {
      const callback = vi.fn();

      renderHook(() =>
        usePollingInterval(callback, {
          intervalMs: 1000,
          immediate: false,
        })
      );

      expect(callback).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1000);
      expect(callback).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(1000);
      expect(callback).toHaveBeenCalledTimes(2);

      vi.advanceTimersByTime(1000);
      expect(callback).toHaveBeenCalledTimes(3);
    });

    it("respects custom interval", () => {
      const callback = vi.fn();

      renderHook(() =>
        usePollingInterval(callback, {
          intervalMs: 5000,
          immediate: false,
        })
      );

      vi.advanceTimersByTime(4999);
      expect(callback).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1);
      expect(callback).toHaveBeenCalledTimes(1);
    });
  });

  describe("Enabled Control", () => {
    it("does not poll when enabled is false", () => {
      const callback = vi.fn();

      renderHook(() =>
        usePollingInterval(callback, {
          intervalMs: 1000,
          enabled: false,
        })
      );

      vi.advanceTimersByTime(5000);
      expect(callback).not.toHaveBeenCalled();
    });

    it("polls when enabled is true", () => {
      const callback = vi.fn();

      renderHook(() =>
        usePollingInterval(callback, {
          intervalMs: 1000,
          enabled: true,
          immediate: false,
        })
      );

      vi.advanceTimersByTime(1000);
      expect(callback).toHaveBeenCalledTimes(1);
    });

    it("stops polling when enabled changes to false", () => {
      const callback = vi.fn();
      let enabled = true;

      const { rerender } = renderHook(() =>
        usePollingInterval(callback, {
          intervalMs: 1000,
          enabled,
          immediate: false,
        })
      );

      vi.advanceTimersByTime(1000);
      expect(callback).toHaveBeenCalledTimes(1);

      enabled = false;
      rerender();

      vi.advanceTimersByTime(5000);
      expect(callback).toHaveBeenCalledTimes(1); // No additional calls
    });
  });

  describe("Page Visibility", () => {
    it("does not poll when page is not visible", () => {
      mockIsPageVisible.mockReturnValue(false);
      const callback = vi.fn();

      renderHook(() =>
        usePollingInterval(callback, {
          intervalMs: 1000,
        })
      );

      vi.advanceTimersByTime(5000);
      expect(callback).not.toHaveBeenCalled();
    });

    it("resumes polling when page becomes visible", () => {
      mockIsPageVisible.mockReturnValue(false);
      const callback = vi.fn();

      const { rerender } = renderHook(() =>
        usePollingInterval(callback, {
          intervalMs: 1000,
          immediate: false,
        })
      );

      vi.advanceTimersByTime(5000);
      expect(callback).not.toHaveBeenCalled();

      mockIsPageVisible.mockReturnValue(true);
      rerender();

      vi.advanceTimersByTime(1000);
      expect(callback).toHaveBeenCalledTimes(1);
    });

    it("suspends polling when page becomes hidden", () => {
      mockIsPageVisible.mockReturnValue(true);
      const callback = vi.fn();

      const { rerender } = renderHook(() =>
        usePollingInterval(callback, {
          intervalMs: 1000,
          immediate: false,
        })
      );

      vi.advanceTimersByTime(1000);
      expect(callback).toHaveBeenCalledTimes(1);

      mockIsPageVisible.mockReturnValue(false);
      rerender();

      vi.advanceTimersByTime(5000);
      expect(callback).toHaveBeenCalledTimes(1); // No additional calls
    });
  });

  describe("Cleanup", () => {
    it("clears interval on unmount", () => {
      const callback = vi.fn();

      const { unmount } = renderHook(() =>
        usePollingInterval(callback, {
          intervalMs: 1000,
          immediate: false,
        })
      );

      vi.advanceTimersByTime(1000);
      expect(callback).toHaveBeenCalledTimes(1);

      unmount();

      vi.advanceTimersByTime(5000);
      expect(callback).toHaveBeenCalledTimes(1); // No additional calls
    });
  });

  describe("Callback Updates", () => {
    it("uses latest callback on each tick", () => {
      let callCount = 0;
      const callback = vi.fn(() => {
        callCount++;
      });

      const { rerender } = renderHook(() =>
        usePollingInterval(callback, {
          intervalMs: 1000,
          immediate: false,
        })
      );

      vi.advanceTimersByTime(1000);
      expect(callback).toHaveBeenCalledTimes(1);

      rerender();
      vi.advanceTimersByTime(1000);
      expect(callback).toHaveBeenCalledTimes(2);
      expect(callCount).toBe(2);
    });
  });

  describe("Async Callbacks", () => {
    it("handles async callbacks", async () => {
      const asyncCallback = vi.fn().mockResolvedValue(undefined);

      renderHook(() =>
        usePollingInterval(asyncCallback, {
          intervalMs: 1000,
          immediate: true,
        })
      );

      expect(asyncCallback).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(1000);
      expect(asyncCallback).toHaveBeenCalledTimes(2);
    });
  });
});
