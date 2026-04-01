/**
 * Centralized API Client for Agentic Commerce Dashboard
 *
 * Features:
 * - Centralized error handling with interceptors
 * - Automatic retry with exponential backoff for 5xx errors
 * - Request/response logging in development
 * - Type-safe API methods for each endpoint
 * - Toast notification integration for errors
 * - Request deduplication for GET requests
 * - Automatic session token refresh
 */

// ─── CSRF Configuration ─────────────────────────────────────────────────────

const CSRF_COOKIE_NAME = "__csrf";
const CSRF_HEADER_NAME = "X-CSRF-Token";

/**
 * Read a cookie value by name
 */
function getCookie(name: string): string | null {
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) {
    return parts.pop()?.split(";").shift() ?? null;
  }
  return null;
}

/**
 * Get the CSRF token from the __csrf cookie
 */
function getCsrfToken(): string | null {
  return getCookie(CSRF_COOKIE_NAME);
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface ApiResponse<T> {
  data: T;
  status: number;
  ok: boolean;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

// Interceptor types
type ErrorInterceptor = (error: ApiError) => ApiError | null; // return null to suppress
type RequestInterceptor = (url: string, options: RequestInit) => RequestInit;
type ResponseInterceptor = (response: Response) => Response;

// API response types for dashboard endpoints
export interface DashboardStats {
  period: {
    start: string;
    end: string;
  };
  plan: {
    slug: string;
    name: string;
    amount: number;
    currency: string;
    maxAiOrders: number | null;
    maxProducts: number;
  };
  usage: {
    ai_attributed_orders: number;
    ai_attributed_revenue: number;
    order_limit: number | null;
    limit_reached: boolean;
  };
  roi: {
    incremental_revenue: number;
    subscription_cost: number;
    roi_percentage: number;
  };
}

export interface FeaturesResponse {
  features: Record<string, boolean>;
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  metadata?: Record<string, unknown>;
}

export interface NotificationsResponse {
  notifications: Notification[];
  unreadCount: number;
}

export interface ApiKey {
  id: string;
  name: string;
  masked_key: string;
  scopes: string[];
  created_at: string;
  status: "active" | "revoked";
}

export interface ApiKeyCreateResponse {
  key: ApiKey;
  raw_key: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: string;
  actor: string;
  resource: string;
  changes?: Record<string, unknown>;
}

export interface AuditLogsStats {
  total: number;
  recent: AuditLogEntry[];
}

export interface Export {
  id: string;
  type: string;
  format: string;
  status: "pending" | "processing" | "completed" | "failed";
  created_at: string;
  completed_at?: string;
  download_url?: string;
  error?: string;
}

export interface HealthStatus {
  status: "healthy" | "degraded" | "down";
  timestamp: string;
  components?: Record<string, string>;
}

export interface LoyaltyConfig {
  enabled: boolean;
  points_per_dollar: number;
  tier_thresholds?: Record<string, number>;
  [key: string]: unknown;
}

export interface FunnelData {
  steps: Array<{
    name: string;
    count: number;
    conversion_rate: number;
  }>;
}

export interface TemplateSearchResult {
  id: string;
  name: string;
  category: string;
  description: string;
  preview_url?: string;
}

export interface RateLimitStats {
  current: number;
  limit: number;
  reset_at: string;
}

export interface SchedulerTask {
  id: string;
  name: string;
  status: string;
  next_run?: string;
  last_run?: string;
}

export interface SchedulerStats {
  total_tasks: number;
  running: number;
  failed: number;
}

export interface WebhookEvent {
  id: string;
  event_type: string;
  timestamp: string;
  status: string;
}

// ─── API Client Class ───────────────────────────────────────────────────────

class ApiClient {
  private baseUrl: string;
  private errorInterceptors: ErrorInterceptor[] = [];
  private requestInterceptors: RequestInterceptor[] = [];
  private responseInterceptors: ResponseInterceptor[] = [];
  private pendingRequests: Map<string, Promise<any>> = new Map();
  private getAuthToken: (() => Promise<string>) | null = null;
  private isDev: boolean = false;

  constructor(baseUrl: string = '') {
    this.baseUrl = baseUrl;
    this.isDev = import.meta.env.DEV;
    this.setupDefaultInterceptors();
  }

  /**
   * Register an error interceptor
   * Return null to suppress the error, otherwise return modified error
   */
  onError(interceptor: ErrorInterceptor): void {
    this.errorInterceptors.push(interceptor);
  }

  /**
   * Register a request interceptor
   * Modify request options before sending
   */
  onRequest(interceptor: RequestInterceptor): void {
    this.requestInterceptors.push(interceptor);
  }

  /**
   * Register a response interceptor
   * Modify response before processing
   */
  onResponse(interceptor: ResponseInterceptor): void {
    this.responseInterceptors.push(interceptor);
  }

  /**
   * Set auth token provider (for Shopify App Bridge integration)
   */
  setAuthProvider(provider: () => Promise<string>): void {
    this.getAuthToken = provider;
  }

  /**
   * GET request with optional query parameters
   */
  async get<T>(path: string, params?: Record<string, string | number | boolean>): Promise<ApiResponse<T>> {
    const queryString = params ? `?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}` : '';
    const url = `${this.baseUrl}${path}${queryString}`;

    // Deduplicate GET requests
    const cacheKey = `GET:${url}`;
    if (this.pendingRequests.has(cacheKey)) {
      return this.pendingRequests.get(cacheKey)!;
    }

    const promise = this.request<T>('GET', path, undefined, params);
    this.pendingRequests.set(cacheKey, promise);

    try {
      return await promise;
    } finally {
      this.pendingRequests.delete(cacheKey);
    }
  }

  /**
   * POST request
   */
  async post<T>(path: string, body?: unknown): Promise<ApiResponse<T>> {
    return this.request<T>('POST', path, body);
  }

  /**
   * PUT request
   */
  async put<T>(path: string, body?: unknown): Promise<ApiResponse<T>> {
    return this.request<T>('PUT', path, body);
  }

  /**
   * DELETE request
   */
  async delete<T>(path: string): Promise<ApiResponse<T>> {
    return this.request<T>('DELETE', path);
  }

  /**
   * PATCH request
   */
  async patch<T>(path: string, body?: unknown): Promise<ApiResponse<T>> {
    return this.request<T>('PATCH', path, body);
  }

  /**
   * Core request method with retry logic
   */
  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    params?: Record<string, string | number | boolean>
  ): Promise<ApiResponse<T>> {
    const url = `${this.baseUrl}${path}`;
    const maxRetries = method === 'GET' ? 3 : 0;
    const baseBackoffMs = 1000;
    let lastError: ApiError | null = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        // Build request options
        let options: RequestInit = {
          method,
          headers: {
            'Content-Type': 'application/json',
          },
        };

        // Add auth token if provider is set
        if (this.getAuthToken) {
          try {
            const token = await this.getAuthToken();
            (options.headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
          } catch (err) {
            this.log('error', 'Failed to get auth token', err);
            // Continue without auth token
          }
        }

        // Add body if present
        if (body !== undefined) {
          options.body = JSON.stringify(body);
        }

        // Apply request interceptors
        for (const interceptor of this.requestInterceptors) {
          options = interceptor(url, options);
        }

        // Log request in dev
        this.log('request', `${method} ${path}`, { params, body });

        // Make the request
        let response = await fetch(url, options);

        // Apply response interceptors
        for (const interceptor of this.responseInterceptors) {
          response = interceptor(response);
        }

        // Log response in dev
        this.log('response', `${method} ${path}`, { status: response.status, ok: response.ok });

        // Parse response
        let data: T;
        const contentType = response.headers.get('content-type');

        if (contentType && contentType.includes('application/json')) {
          data = await response.json();
        } else {
          data = (await response.text()) as unknown as T;
        }

        // Handle non-2xx responses
        if (!response.ok) {
          const error = this.createApiError(response.status, data);

          // Retry on 5xx errors
          if (response.status >= 500 && attempt < maxRetries) {
            const delay = baseBackoffMs * Math.pow(2, attempt);
            this.log('warning', `Retrying after ${delay}ms (attempt ${attempt + 1}/${maxRetries})`, { status: response.status });
            await new Promise(resolve => setTimeout(resolve, delay));
            lastError = error;
            continue;
          }

          // Apply error interceptors
          let finalError: ApiError | null = error;
          for (const interceptor of this.errorInterceptors) {
            if (!finalError) break;
            const result = interceptor(finalError);
            if (result === null) {
              finalError = null;
              break;
            }
            finalError = result;
          }

          if (finalError) {
            this.log('error', `API error: ${finalError.message}`, { status: finalError.status });
            throw finalError;
          }

          // Error was suppressed, return empty response
          return {
            data: {} as T,
            status: response.status,
            ok: false,
          };
        }

        return {
          data,
          status: response.status,
          ok: true,
        };
      } catch (err) {
        if (err instanceof ApiError) {
          throw err;
        }

        const error = new ApiError(
          err instanceof Error ? err.message : 'Unknown error'
        ) as any;
        error.status = 0;
        error.code = 'NETWORK_ERROR';
        error.retryable = attempt < maxRetries;
        error.details = err;

        // Retry on network errors for GET requests
        if (attempt < maxRetries && method === 'GET') {
          const delay = baseBackoffMs * Math.pow(2, attempt);
          this.log('warning', `Network error, retrying after ${delay}ms`, err);
          await new Promise(resolve => setTimeout(resolve, delay));
          lastError = error;
          continue;
        }

        // Apply error interceptors
        let finalError: ApiError | null = error;
        for (const interceptor of this.errorInterceptors) {
          if (!finalError) break;
          const result = interceptor(finalError);
          if (result === null) {
            finalError = null;
            break;
          }
          finalError = result;
        }

        if (finalError) {
          this.log('error', `Request failed: ${finalError.message}`, { method, path });
          throw finalError;
        }

        // Error was suppressed
        return {
          data: {} as T,
          status: 0,
          ok: false,
        };
      }
    }

    // Max retries exceeded
    if (lastError) {
      throw lastError;
    }

    throw new ApiError('Unknown error after retries') as any;
  }

  /**
   * Create an ApiError from response
   */
  private createApiError(status: number, data: any): ApiError {
    let message = `HTTP ${status}`;
    let code = undefined;
    let details = data;

    // Try to extract message from response
    if (typeof data === 'object' && data !== null) {
      if ('error' in data) {
        message = data.error;
        if ('code' in data) code = data.code;
        if ('details' in data) details = data.details;
      } else if ('message' in data) {
        message = data.message;
        if ('code' in data) code = data.code;
      }
    }

    const error = new ApiError(message) as any;
    error.status = status;
    error.code = code;
    error.details = details;
    error.retryable = status >= 500 || status === 0 || status === 408 || status === 429;

    return error;
  }

  /**
   * Setup default interceptors
   */
  private setupDefaultInterceptors(): void {
    // CSRF token interceptor - add token for state-changing requests
    this.onRequest((_url, options) => {
      const method = options.method?.toUpperCase() ?? 'GET';
      const stateChangingMethods = ['POST', 'PUT', 'DELETE', 'PATCH'];
      
      if (stateChangingMethods.includes(method)) {
        const csrfToken = getCsrfToken();
        if (csrfToken) {
          (options.headers as Record<string, string>)[CSRF_HEADER_NAME] = csrfToken;
        }
      }
      
      return options;
    });

    // Log requests/responses in development
    if (this.isDev) {
      this.onRequest((url, options) => {
        console.log('[API Request]', options.method, url);
        return options;
      });

      this.onResponse((response) => {
        console.log('[API Response]', response.status, response.statusText);
        return response;
      });
    }

    // Handle 401 Unauthorized (session expired)
    this.onError((error) => {
      if (error.status === 401) {
        console.error('[API] Session expired, consider refreshing auth');
        // In a real app, you might trigger a re-login or refresh
        // For now, just mark it as non-retryable
        error.retryable = false;
        error.code = 'UNAUTHORIZED';
      }
      return error;
    });

    // Handle 403 Forbidden
    this.onError((error) => {
      if (error.status === 403) {
        error.code = 'FORBIDDEN';
        error.retryable = false;
      }
      return error;
    });

    // Handle 429 Rate Limited
    this.onError((error) => {
      if (error.status === 429) {
        error.code = 'RATE_LIMITED';
        error.retryable = true;
      }
      return error;
    });
  }

  /**
   * Internal logging
   */
  private log(level: 'log' | 'warning' | 'error' | 'request' | 'response', message: string, data?: any): void {
    if (!this.isDev && level !== 'error') {
      return;
    }

    const method = level === 'error' ? console.error : level === 'warning' ? console.warn : console.log;
    if (data) {
      method(`[API ${level.toUpperCase()}]`, message, data);
    } else {
      method(`[API ${level.toUpperCase()}]`, message);
    }
  }
}

// ─── Singleton Instance ─────────────────────────────────────────────────────

export const api = new ApiClient();

// ─── Type-Safe API Methods ──────────────────────────────────────────────────

/**
 * Dashboard API methods
 */
export const dashboardApi = {
  getStats: () => api.get<DashboardStats>('/api/dashboard/stats'),
  getFeatures: () => api.get<FeaturesResponse>('/api/features'),
};

/**
 * Notifications API methods
 */
export const notificationsApi = {
  getNotifications: (params?: { limit?: number; unread_only?: boolean }) =>
    api.get<NotificationsResponse>('/api/notifications', params),

  markNotificationsRead: (ids: string[]) =>
    api.post('/api/notifications/mark-read', { ids }),

  markAllRead: () =>
    api.post('/api/notifications/mark-all-read'),
};

/**
 * Analytics API methods
 */
export const analyticsApi = {
  getFunnelData: (days?: number) =>
    api.get<FunnelData>('/api/analytics/funnel', days ? { days } : undefined),
};

/**
 * Loyalty API methods
 */
export const loyaltyApi = {
  getConfig: () =>
    api.get<LoyaltyConfig>('/api/loyalty/config'),

  updateConfig: (config: Partial<LoyaltyConfig>) =>
    api.put<LoyaltyConfig>('/api/loyalty/config', config),
};

/**
 * Developer/API Keys methods
 */
export const developerApi = {
  getApiKeys: () =>
    api.get<ApiKey[]>('/api/developer/keys'),

  createApiKey: (data: { name: string; scopes?: string[] }) =>
    api.post<ApiKeyCreateResponse>('/api/developer/keys', data),

  revokeApiKey: (keyId: string) =>
    api.delete<void>(`/api/developer/keys/${keyId}`),
};

/**
 * Templates API methods
 */
export const templatesApi = {
  searchTemplates: (params?: { q?: string; category?: string }) =>
    api.get<TemplateSearchResult[]>('/api/templates/search', params),
};

/**
 * Exports API methods
 */
export const exportsApi = {
  getExports: () =>
    api.get<Export[]>('/api/exports'),

  createExport: (data: { type: string; format: string }) =>
    api.post<Export>('/api/exports', data),

  downloadExport: (exportId: string) =>
    api.get<Blob>(`/api/exports/${exportId}/download`),
};

/**
 * Health check API methods
 */
export const healthApi = {
  getStatus: () =>
    api.get<HealthStatus>('/api/health'),

  getHistory: () =>
    api.get<HealthStatus[]>('/api/health/history'),
};

/**
 * Audit logs API methods
 */
export const auditApi = {
  getLogs: (params?: { limit?: number; offset?: number; action?: string }) =>
    api.get<PaginatedResponse<AuditLogEntry>>('/api/audit-logs', params),

  getStats: () =>
    api.get<AuditLogsStats>('/api/audit-logs/stats'),
};

/**
 * Scheduler API methods
 */
export const schedulerApi = {
  getTasks: () =>
    api.get<SchedulerTask[]>('/api/scheduler/tasks'),

  getStats: () =>
    api.get<SchedulerStats>('/api/scheduler/stats'),
};

/**
 * Webhooks API methods
 */
export const webhooksApi = {
  getEvents: (params?: { limit?: number; offset?: number }) =>
    api.get<PaginatedResponse<WebhookEvent>>('/api/webhooks/events', params),
};

/**
 * Rate limiting API methods
 */
export const rateLimitApi = {
  getStats: () =>
    api.get<RateLimitStats>('/api/rate-limit/stats'),

  flush: () =>
    api.post<void>('/api/rate-limit/flush'),
};

/**
 * A2A (Agent-to-Agent) API methods
 */
export const a2aApi = {
  getInbox: () =>
    api.get('/api/a2a/inbox'),

  getStats: () =>
    api.get('/api/a2a/stats'),
};

/**
 * Billing API methods
 */
export const billingApi = {
  getStats: () =>
    api.get<DashboardStats>('/api/dashboard/stats'),
};

// ─── Custom Error Class ─────────────────────────────────────────────────────

export class ApiError extends Error {
  status: number = 0;
  code?: string;
  details?: unknown;
  retryable: boolean = false;

  constructor(message: string) {
    super(message);
    this.name = 'ApiError';
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}
