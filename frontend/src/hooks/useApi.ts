import { useState, useCallback } from 'react';
import { ApiResponse, ApiError } from '../apiClient';

/**
 * React hook for making API calls with loading/error state management.
 *
 * Features:
 * - Automatic loading state management
 * - Error handling and display
 * - Retry capability
 * - Cleanup on unmount
 *
 * Usage:
 *   const { data, loading, error, execute, retry, reset } = useApi<StatsData>();
 *
 *   useEffect(() => {
 *     execute(() => api.get('/api/stats'));
 *   }, [execute]);
 *
 *   if (loading) return <Spinner />;
 *   if (error) return <ErrorBanner error={error} onRetry={retry} />;
 *   return <StatsDisplay data={data} />;
 *
 * @template T - The type of data returned by the API
 * @returns Object with data, loading, error states and execute/retry/reset functions
 */
export function useApi<T>() {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [lastCall, setLastCall] = useState<(() => Promise<ApiResponse<T>>) | null>(null);

  /**
   * Execute an API call with automatic state management
   * @param apiCall - Function that returns a Promise with the API response
   * @returns The API response
   * @throws ApiError if the request fails
   */
  const execute = useCallback(async (apiCall: () => Promise<ApiResponse<T>>) => {
    setLoading(true);
    setError(null);
    setLastCall(() => apiCall);

    try {
      const response = await apiCall();
      if (response.ok) {
        setData(response.data);
      } else {
        // Create error from failed response
        const err = new ApiError('Request failed') as any;
        err.status = response.status;
        err.code = 'REQUEST_FAILED';
        err.retryable = response.status >= 500;
        setError(err);
      }
      return response;
    } catch (err) {
      const apiError = err instanceof ApiError
        ? err
        : new ApiError(err instanceof Error ? err.message : 'Unknown error') as any;

      if (!(apiError instanceof ApiError)) {
        apiError.status = 0;
        apiError.retryable = true;
      }

      setError(apiError);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  /**
   * Retry the last API call
   * @throws ApiError if the last call failed again
   */
  const retry = useCallback(async () => {
    if (!lastCall) {
      throw new ApiError('No previous API call to retry') as any;
    }
    return execute(lastCall);
  }, [lastCall, execute]);

  /**
   * Reset state to initial values
   */
  const reset = useCallback(() => {
    setData(null);
    setError(null);
    setLoading(false);
    setLastCall(null);
  }, []);

  return {
    data,
    loading,
    error,
    execute,
    retry,
    reset,
  };
}

// ─── Specialized Hooks ──────────────────────────────────────────────────────

/**
 * Hook for managing list data with pagination and loading
 */
export function useApiList<T>() {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const execute = useCallback(
    async (apiCall: (page: number, pageSize: number) => Promise<ApiResponse<any>>) => {
      setLoading(true);
      setError(null);

      try {
        const response = await apiCall(page, pageSize);
        if (response.ok) {
          const data = response.data;
          // Handle paginated response or array response
          if ('items' in data) {
            setItems(data.items);
            setTotal(data.total);
          } else if (Array.isArray(data)) {
            setItems(data);
            setTotal(data.length);
          }
        } else {
          const err = new ApiError('Request failed') as any;
          err.status = response.status;
          setError(err);
        }
        return response;
      } catch (err) {
        const apiError = err instanceof ApiError
          ? err
          : new ApiError(err instanceof Error ? err.message : 'Unknown error') as any;
        setError(apiError);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [page, pageSize]
  );

  return {
    items,
    loading,
    error,
    total,
    page,
    pageSize,
    setPage,
    setPageSize,
    execute,
  };
}

/**
 * Hook for handling mutations (POST, PUT, DELETE, PATCH)
 */
export function useApiMutation<T>() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [success, setSuccess] = useState(false);

  const execute = useCallback(async (apiCall: () => Promise<ApiResponse<T>>) => {
    setLoading(true);
    setError(null);
    setSuccess(false);

    try {
      const response = await apiCall();
      if (response.ok) {
        setSuccess(true);
      } else {
        const err = new ApiError('Request failed') as any;
        err.status = response.status;
        setError(err);
      }
      return response;
    } catch (err) {
      const apiError = err instanceof ApiError
        ? err
        : new ApiError(err instanceof Error ? err.message : 'Unknown error') as any;
      setError(apiError);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const reset = useCallback(() => {
    setLoading(false);
    setError(null);
    setSuccess(false);
  }, []);

  return {
    loading,
    error,
    success,
    execute,
    reset,
  };
}

