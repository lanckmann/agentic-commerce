import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useApi, useApiList, useApiMutation } from "../useApi";

// Mock apiClient
vi.mock("../../apiClient", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    code: string;
    retryable: boolean;
    constructor(message: string) {
      super(message);
      this.name = "ApiError";
      this.status = 0;
      this.code = "UNKNOWN";
      this.retryable = false;
    }
  },
}));

describe("useApi", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Initial State", () => {
    it("starts with null data", () => {
      const { result } = renderHook(() => useApi<string>());

      expect(result.current.data).toBeNull();
    });

    it("starts with loading false", () => {
      const { result } = renderHook(() => useApi<string>());

      expect(result.current.loading).toBe(false);
    });

    it("starts with null error", () => {
      const { result } = renderHook(() => useApi<string>());

      expect(result.current.error).toBeNull();
    });
  });

  describe("Loading State", () => {
    it("sets loading to true when executing", async () => {
      const { result } = renderHook(() => useApi<string>());

      const neverResolves = new Promise<{ data: string; ok: true; status: 200 }>(() => {});

      act(() => {
        result.current.execute(() => neverResolves);
      });

      expect(result.current.loading).toBe(true);
    });

    it("sets loading to false after success", async () => {
      const { result } = renderHook(() => useApi<string>());

      await act(async () => {
        await result.current.execute(() =>
          Promise.resolve({ data: "test", ok: true, status: 200 })
        );
      });

      expect(result.current.loading).toBe(false);
    });

    it("sets loading to false after error", async () => {
      const { result } = renderHook(() => useApi<string>());

      await act(async () => {
        try {
          await result.current.execute(() =>
            Promise.reject(new Error("Test error"))
          );
        } catch {
          // Expected
        }
      });

      expect(result.current.loading).toBe(false);
    });
  });

  describe("Success State", () => {
    it("sets data on successful response", async () => {
      const { result } = renderHook(() => useApi<{ name: string }>());

      await act(async () => {
        await result.current.execute(() =>
          Promise.resolve({ data: { name: "Test" }, ok: true, status: 200 })
        );
      });

      expect(result.current.data).toEqual({ name: "Test" });
    });

    it("clears error on successful response", async () => {
      const { result } = renderHook(() => useApi<string>());

      // First fail
      await act(async () => {
        try {
          await result.current.execute(() =>
            Promise.reject(new Error("Initial error"))
          );
        } catch {
          // Expected
        }
      });

      expect(result.current.error).not.toBeNull();

      // Then succeed
      await act(async () => {
        await result.current.execute(() =>
          Promise.resolve({ data: "success", ok: true, status: 200 })
        );
      });

      expect(result.current.error).toBeNull();
    });
  });

  describe("Error State", () => {
    it("sets error on failed response", async () => {
      const { result } = renderHook(() => useApi<string>());

      await act(async () => {
        await result.current.execute(() =>
          Promise.resolve({ data: null as any, ok: false, status: 500 })
        );
      });

      expect(result.current.error).not.toBeNull();
    });

    it("sets error on network error", async () => {
      const { result } = renderHook(() => useApi<string>());

      await act(async () => {
        try {
          await result.current.execute(() =>
            Promise.reject(new Error("Network error"))
          );
        } catch {
          // Expected
        }
      });

      expect(result.current.error).not.toBeNull();
    });
  });

  describe("Retry", () => {
    it("retries the last API call", async () => {
      const { result } = renderHook(() => useApi<string>());
      const mockApiCall = vi.fn()
        .mockResolvedValueOnce({ data: "first", ok: true, status: 200 })
        .mockResolvedValueOnce({ data: "second", ok: true, status: 200 });

      await act(async () => {
        await result.current.execute(mockApiCall);
      });

      expect(result.current.data).toBe("first");

      await act(async () => {
        await result.current.retry();
      });

      expect(result.current.data).toBe("second");
      expect(mockApiCall).toHaveBeenCalledTimes(2);
    });

    it("throws error when no previous call to retry", async () => {
      const { result } = renderHook(() => useApi<string>());

      await expect(
        act(async () => {
          await result.current.retry();
        })
      ).rejects.toThrow();
    });
  });

  describe("Reset", () => {
    it("resets all state to initial values", async () => {
      const { result } = renderHook(() => useApi<string>());

      await act(async () => {
        await result.current.execute(() =>
          Promise.resolve({ data: "test", ok: true, status: 200 })
        );
      });

      expect(result.current.data).toBe("test");

      act(() => {
        result.current.reset();
      });

      expect(result.current.data).toBeNull();
      expect(result.current.loading).toBe(false);
      expect(result.current.error).toBeNull();
    });
  });
});

describe("useApiList", () => {
  describe("Initial State", () => {
    it("starts with empty items array", () => {
      const { result } = renderHook(() => useApiList<string>());

      expect(result.current.items).toEqual([]);
    });

    it("starts with zero total", () => {
      const { result } = renderHook(() => useApiList<string>());

      expect(result.current.total).toBe(0);
    });

    it("starts with page 1", () => {
      const { result } = renderHook(() => useApiList<string>());

      expect(result.current.page).toBe(1);
    });

    it("starts with pageSize 10", () => {
      const { result } = renderHook(() => useApiList<string>());

      expect(result.current.pageSize).toBe(10);
    });
  });

  describe("Paginated Response", () => {
    it("handles paginated response with items property", async () => {
      const { result } = renderHook(() => useApiList<{ id: number }>());

      await act(async () => {
        await result.current.execute(() =>
          Promise.resolve({
            data: { items: [{ id: 1 }, { id: 2 }], total: 100 },
            ok: true,
            status: 200,
          })
        );
      });

      expect(result.current.items).toEqual([{ id: 1 }, { id: 2 }]);
      expect(result.current.total).toBe(100);
    });

    it("handles array response", async () => {
      const { result } = renderHook(() => useApiList<{ id: number }>());

      await act(async () => {
        await result.current.execute(() =>
          Promise.resolve({
            data: [{ id: 1 }, { id: 2 }, { id: 3 }],
            ok: true,
            status: 200,
          })
        );
      });

      expect(result.current.items).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
      expect(result.current.total).toBe(3);
    });
  });

  describe("Page Control", () => {
    it("allows setting page", () => {
      const { result } = renderHook(() => useApiList<string>());

      act(() => {
        result.current.setPage(5);
      });

      expect(result.current.page).toBe(5);
    });

    it("allows setting pageSize", () => {
      const { result } = renderHook(() => useApiList<string>());

      act(() => {
        result.current.setPageSize(25);
      });

      expect(result.current.pageSize).toBe(25);
    });
  });
});

describe("useApiMutation", () => {
  describe("Initial State", () => {
    it("starts with loading false", () => {
      const { result } = renderHook(() => useApiMutation<void>());

      expect(result.current.loading).toBe(false);
    });

    it("starts with success false", () => {
      const { result } = renderHook(() => useApiMutation<void>());

      expect(result.current.success).toBe(false);
    });

    it("starts with null error", () => {
      const { result } = renderHook(() => useApiMutation<void>());

      expect(result.current.error).toBeNull();
    });
  });

  describe("Success State", () => {
    it("sets success to true on successful mutation", async () => {
      const { result } = renderHook(() => useApiMutation<{ id: number }>());

      await act(async () => {
        await result.current.execute(() =>
          Promise.resolve({ data: { id: 1 }, ok: true, status: 201 })
        );
      });

      expect(result.current.success).toBe(true);
    });
  });

  describe("Error State", () => {
    it("sets error on failed mutation", async () => {
      const { result } = renderHook(() => useApiMutation<void>());

      await act(async () => {
        await result.current.execute(() =>
          Promise.resolve({ data: null as any, ok: false, status: 400 })
        );
      });

      expect(result.current.error).not.toBeNull();
    });
  });

  describe("Reset", () => {
    it("resets all state", async () => {
      const { result } = renderHook(() => useApiMutation<void>());

      await act(async () => {
        await result.current.execute(() =>
          Promise.resolve({ data: undefined as unknown as void, ok: true, status: 200 })
        );
      });

      expect(result.current.success).toBe(true);

      act(() => {
        result.current.reset();
      });

      expect(result.current.success).toBe(false);
      expect(result.current.loading).toBe(false);
      expect(result.current.error).toBeNull();
    });
  });
});
