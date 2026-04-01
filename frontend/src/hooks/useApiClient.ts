import { useCallback, useRef } from "react";
import { useAppBridgeAvailable } from "./useAppBridgeAvailable";

// ─── Types ──────────────────────────────────────────────────────────────────

interface ApiClientOptions {
  /** Max retries for 5xx errors (default: 2) */
  maxRetries?: number;
  /** Base delay for exponential backoff in ms (default: 1000) */
  retryBaseDelay?: number;
  /** Request timeout in ms (default: 30000) */
  timeout?: number;
}

interface ApiResponse<T = unknown> {
  ok: boolean;
  status: number;
  data: T;
  headers: Headers;
}

interface ApiError {
  status: number;
  message: string;
  code?: string;
  retryable: boolean;
}

type HttpMethod = "GET" | "POST" | "PUT" | "DELETE" | "PATCH";

interface RequestInterceptor {
  (url: string, options: RequestInit): RequestInit;
}

interface ResponseInterceptor {
  (response: Response, url: string): Response | Promise<Response>;
}

interface ErrorInterceptor {
  (error: ApiError, url: string, method: HttpMethod): void;
}

// ─── Hook ───────────────────────────────────────────────────────────────────

/**
 * Centralized API client hook with interceptors.
 * Wraps Shopify App Bridge's authenticated fetch with:
 * - Automatic retry with exponential backoff for 5xx errors
 * - Request timeout via AbortController
 * - Request/Response/Error interceptors
 * - JSON parsing with error handling
 * - Rate limit (429) detection with Retry-After support
 *
 * Usage:
 *   const api = useApiClient();
 *   const data = await api.get<StatsData>("/api/dashboard/stats");
 *   await api.post("/api/exports", { type: "orders", format: "csv" });
 */
export function useApiClient(options: ApiClientOptions = {}) {
  const {
    maxRetries = 2,
    retryBaseDelay = 1000,
    timeout = 30000,
  } = options;

  const authenticatedFetch = useAppBridgeAvailable();
  const requestInterceptors = useRef<RequestInterceptor[]>([]);
  const responseInterceptors = useRef<ResponseInterceptor[]>([]);
  const errorInterceptors = useRef<ErrorInterceptor[]>([]);

  // Register interceptors
  const onRequest = useCallback((interceptor: RequestInterceptor) => {
    requestInterceptors.current.push(interceptor);
    return () => {
      requestInterceptors.current = requestInterceptors.current.filter(
        (i) => i !== interceptor
      );
    };
  }, []);

  const onResponse = useCallback((interceptor: ResponseInterceptor) => {
    responseInterceptors.current.push(interceptor);
    return () => {
      responseInterceptors.current = responseInterceptors.current.filter(
        (i) => i !== interceptor
      );
    };
  }, []);

  const onError = useCallback((interceptor: ErrorInterceptor) => {
    errorInterceptors.current.push(interceptor);
    return () => {
      errorInterceptors.current = errorInterceptors.current.filter(
        (i) => i !== interceptor
      );
    };
  }, []);

  // Core fetch with retries and interceptors
  const request = useCallback(
    async <T = unknown>(
      method: HttpMethod,
      url: string,
      body?: unknown,
      customHeaders?: Record<string, string>
    ): Promise<ApiResponse<T>> => {
      let lastError: ApiError | null = null;

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeout);

        try {
          // Build request options
          let requestOptions: RequestInit = {
            method,
            signal: controller.signal,
            headers: {
              "Content-Type": "application/json",
              "X-Request-Id": `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
              ...customHeaders,
            },
          };

          if (body && method !== "GET") {
            requestOptions.body = JSON.stringify(body);
          }

          // Apply request interceptors
          for (const interceptor of requestInterceptors.current) {
            requestOptions = interceptor(url, requestOptions);
          }

          // Execute fetch
          let response = await authenticatedFetch(url, requestOptions);

          // Apply response interceptors
          for (const interceptor of responseInterceptors.current) {
            response = await interceptor(response, url);
          }

          clearTimeout(timeoutId);

          // Handle rate limiting
          if (response.status === 429) {
            const retryAfter = response.headers.get("Retry-After");
            const delay = retryAfter
              ? parseInt(retryAfter, 10) * 1000
              : retryBaseDelay * Math.pow(2, attempt);

            if (attempt < maxRetries) {
              await sleep(delay);
              continue;
            }
          }

          // Handle server errors with retry
          if (response.status >= 500 && attempt < maxRetries) {
            const delay = retryBaseDelay * Math.pow(2, attempt);
            await sleep(delay);
            continue;
          }

          // Parse response
          let data: T;
          const contentType = response.headers.get("content-type") || "";
          if (contentType.includes("application/json")) {
            data = await response.json();
          } else {
            data = (await response.text()) as unknown as T;
          }

          if (!response.ok) {
            const error: ApiError = {
              status: response.status,
              message:
                typeof data === "object" && data !== null && "error" in (data as Record<string, unknown>)
                  ? String((data as Record<string, unknown>).error)
                  : `HTTP ${response.status}`,
              code:
                typeof data === "object" && data !== null && "code" in (data as Record<string, unknown>)
                  ? String((data as Record<string, unknown>).code)
                  : undefined,
              retryable: response.status >= 500,
            };

            // Notify error interceptors
            for (const interceptor of errorInterceptors.current) {
              interceptor(error, url, method);
            }

            return { ok: false, status: response.status, data, headers: response.headers };
          }

          return { ok: true, status: response.status, data, headers: response.headers };
        } catch (err) {
          clearTimeout(timeoutId);

          const isAbort = err instanceof DOMException && err.name === "AbortError";
          const error: ApiError = {
            status: 0,
            message: isAbort ? "Request timeout" : (err instanceof Error ? err.message : "Network error"),
            code: isAbort ? "TIMEOUT" : "NETWORK_ERROR",
            retryable: !isAbort,
          };

          lastError = error;

          // Notify error interceptors
          for (const interceptor of errorInterceptors.current) {
            interceptor(error, url, method);
          }

          if (attempt < maxRetries && error.retryable) {
            const delay = retryBaseDelay * Math.pow(2, attempt);
            await sleep(delay);
            continue;
          }

          return {
            ok: false,
            status: 0,
            data: { error: error.message } as unknown as T,
            headers: new Headers(),
          };
        }
      }

      // Should not reach here, but safety net
      return {
        ok: false,
        status: lastError?.status ?? 0,
        data: { error: lastError?.message ?? "Unknown error" } as unknown as T,
        headers: new Headers(),
      };
    },
    [authenticatedFetch, maxRetries, retryBaseDelay, timeout]
  );

  // Convenience methods
  const get = useCallback(
    <T = unknown>(url: string, headers?: Record<string, string>) =>
      request<T>("GET", url, undefined, headers),
    [request]
  );

  const post = useCallback(
    <T = unknown>(url: string, body?: unknown, headers?: Record<string, string>) =>
      request<T>("POST", url, body, headers),
    [request]
  );

  const put = useCallback(
    <T = unknown>(url: string, body?: unknown, headers?: Record<string, string>) =>
      request<T>("PUT", url, body, headers),
    [request]
  );

  const del = useCallback(
    <T = unknown>(url: string, headers?: Record<string, string>) =>
      request<T>("DELETE", url, undefined, headers),
    [request]
  );

  const patch = useCallback(
    <T = unknown>(url: string, body?: unknown, headers?: Record<string, string>) =>
      request<T>("PATCH", url, body, headers),
    [request]
  );

  return {
    get,
    post,
    put,
    delete: del,
    patch,
    request,
    // Interceptor registration
    onRequest,
    onResponse,
    onError,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
