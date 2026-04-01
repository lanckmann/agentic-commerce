# API Client Integration Guide

This guide explains how to use the new centralized API client (`apiClient.ts`) and hooks (`useApi.ts`) to replace the existing per-component fetch patterns.

## Overview

The new API client provides:
- **Centralized error handling** with customizable interceptors
- **Automatic retry logic** with exponential backoff for 5xx errors
- **Request deduplication** for GET requests
- **Type-safe API methods** grouped by feature
- **Development logging** for request/response debugging
- **React hooks** for easy integration in components

## Setup

### 1. Initialize Auth Provider (in App.tsx or main.tsx)

If using Shopify App Bridge authentication, set up the auth provider:

```typescript
import { useAuthenticatedFetch } from "@shopify/app-bridge-react";
import { api } from "./apiClient";

export function AppInitializer() {
  const fetch = useAuthenticatedFetch();

  useEffect(() => {
    api.setAuthProvider(async () => {
      // useAuthenticatedFetch handles token injection automatically
      // This is a workaround to get the token for our API client
      const response = await fetch('/api/auth/token');
      const data = await response.json();
      return data.token;
    });
  }, [fetch]);

  return null;
}
```

### 2. Configure Error Interceptors (Optional)

Add global error handling, e.g., for toast notifications:

```typescript
import { api } from "./apiClient";
import { showToast } from "@shopify/polaris"; // Or your toast library

api.onError((error) => {
  // Show user-friendly error messages
  if (error.status === 401) {
    showToast({ message: 'Session expired. Please log in again.' });
  } else if (error.status === 429) {
    showToast({ message: 'Too many requests. Please try again later.' });
  } else if (error.status >= 500) {
    showToast({ message: 'Server error. Please try again.' });
  }
  return error; // Return error to propagate it
});
```

## Usage Patterns

### Pattern 1: Simple Get with useApi Hook

Replace this:
```typescript
const [stats, setStats] = useState<DashboardStats | null>(null);
const [loading, setLoading] = useState(true);
const [error, setError] = useState<string | null>(null);
const fetch = useAuthenticatedFetch();

useEffect(() => {
  (async () => {
    try {
      const response = await fetch("/api/dashboard/stats");
      if (!response.ok) throw new Error("Failed to fetch");
      const data = await response.json();
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setLoading(false);
    }
  })();
}, [fetch]);
```

With this:
```typescript
import { useApi } from "./hooks/useApi";
import { dashboardApi } from "./apiClient";

const { data: stats, loading, error, retry } = useApi<DashboardStats>();

useEffect(() => {
  execute(() => dashboardApi.getStats());
}, [execute]);
```

### Pattern 2: List with Pagination

```typescript
import { useApiList } from "./hooks/useApi";
import { auditApi } from "./apiClient";

const { items, loading, error, page, setPage, execute } = useApiList<AuditLogEntry>();

useEffect(() => {
  execute((page, pageSize) =>
    auditApi.getLogs({ limit: pageSize, offset: (page - 1) * pageSize })
  );
}, [execute, page]);

// In render:
{items.map(item => <AuditLogRow key={item.id} entry={item} />)}
```

### Pattern 3: Mutations (POST/PUT/DELETE)

Replace this:
```typescript
const handleCreateKey = async () => {
  setSaving(true);
  try {
    const response = await fetch("/api/developer/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: keyName, scopes: selectedScopes }),
    });
    if (!response.ok) throw new Error("Failed to create key");
    const data = await response.json();
    setKeys([...keys, data.key]);
  } catch (err) {
    setError(err instanceof Error ? err.message : "Error");
  } finally {
    setSaving(false);
  }
};
```

With this:
```typescript
import { useApiMutation } from "./hooks/useApi";
import { developerApi } from "./apiClient";

const { loading: saving, error, success, execute, reset } = useApiMutation<ApiKeyCreateResponse>();

const handleCreateKey = async () => {
  const response = await execute(() =>
    developerApi.createApiKey({ name: keyName, scopes: selectedScopes })
  );
  if (response.ok) {
    setKeys([...keys, response.data.key]);
    resetForm();
  }
};
```

### Pattern 4: Using Typed API Methods

The client provides organized API methods for each feature:

```typescript
// Dashboard
const stats = await dashboardApi.getStats();

// Notifications
await notificationsApi.markAllRead();
const { notifications, unreadCount } = await notificationsApi.getNotifications({ limit: 20 });

// Developer/API Keys
const keys = await developerApi.getApiKeys();
const created = await developerApi.createApiKey({ name: "Prod", scopes: ["read:loyalty"] });
await developerApi.revokeApiKey(keyId);

// Analytics
const funnelData = await analyticsApi.getFunnelData(30);

// Loyalty
const config = await loyaltyApi.getConfig();
await loyaltyApi.updateConfig({ points_per_dollar: 1.5 });

// Audit Logs
const logs = await auditApi.getLogs({ limit: 50, offset: 0 });
const stats = await auditApi.getStats();

// Exports
const exports = await exportsApi.getExports();
const created = await exportsApi.createExport({ type: "orders", format: "csv" });

// Health
const status = await healthApi.getStatus();
const history = await healthApi.getHistory();

// Scheduler
const tasks = await schedulerApi.getTasks();
const stats = await schedulerApi.getStats();

// Rate Limiting
const stats = await rateLimitApi.getStats();
await rateLimitApi.flush();

// Webhooks
const events = await webhooksApi.getEvents({ limit: 50 });

// A2A
const inbox = await a2aApi.getInbox();
const stats = await a2aApi.getStats();
```

## Features

### Request Deduplication

GET requests to the same URL are automatically deduplicated:

```typescript
// Both calls will return the same promise
const call1 = api.get('/api/dashboard/stats');
const call2 = api.get('/api/dashboard/stats'); // Reuses call1's promise
```

### Automatic Retry with Exponential Backoff

GET requests automatically retry on 5xx errors:
- Attempt 1: immediate
- Attempt 2: after 1s
- Attempt 3: after 2s
- Attempt 4: after 4s

POST/PUT/DELETE requests don't retry by default (specify retries as needed).

### Error Properties

```typescript
try {
  await api.get('/api/data');
} catch (error) {
  if (error instanceof ApiError) {
    error.status        // HTTP status code
    error.message       // Error message
    error.code          // Error code: 'UNAUTHORIZED', 'RATE_LIMITED', etc.
    error.details       // Additional details from API
    error.retryable     // Whether error can be retried
  }
}
```

### Development Logging

In development mode, all requests/responses are logged to the console:

```
[API REQUEST] GET /api/dashboard/stats { params: undefined, body: undefined }
[API RESPONSE] 200 OK
```

### Custom Interceptors

Add global request/response processing:

```typescript
// Log all requests with auth header
api.onRequest((url, options) => {
  console.log('Calling:', url);
  return options;
});

// Transform all responses
api.onResponse((response) => {
  // Could modify headers, cache, etc.
  return response;
});

// Handle errors globally
api.onError((error) => {
  // Log to analytics
  analyticsService.trackError(error);

  // Transform message
  if (error.status === 0) {
    error.message = 'Network connection failed';
  }

  return error;
});
```

## Migration Checklist

When migrating existing components:

1. Replace `useAuthenticatedFetch` with typed API methods
2. Replace state management (loading/error/data) with `useApi`, `useApiList`, or `useApiMutation`
3. Remove manual retry logic (handled by client)
4. Remove manual error handling in components (use interceptors)
5. Test error scenarios to ensure proper handling

## Type Safety

All endpoints have full TypeScript support:

```typescript
// This is type-safe - TypeScript knows the return type
const response = await dashboardApi.getStats();
const stats: DashboardStats = response.data; // Properly typed

// Error handling is also typed
try {
  await api.get<MyType>('/api/custom');
} catch (error) {
  if (error instanceof ApiError) {
    // error is typed as ApiError
  }
}
```

## Best Practices

1. **Use typed API methods** instead of raw `api.get()` calls when possible
2. **Set up auth provider** early (in App.tsx or entry point)
3. **Configure error interceptors** for global error handling
4. **Use `useApiMutation`** for write operations (POST/PUT/DELETE)
5. **Handle network errors** gracefully in error UI
6. **Avoid duplicating** data fetching logic - use hooks
7. **Cache GET requests** automatically via deduplication
8. **Test error scenarios** with your error interceptor setup

## Examples

### Complete Dashboard Component

```typescript
import { useApi } from "./hooks/useApi";
import { dashboardApi } from "./apiClient";
import { DashboardStats } from "./apiClient";

export function Dashboard() {
  const { data: stats, loading, error, retry } = useApi<DashboardStats>();

  useEffect(() => {
    execute(() => dashboardApi.getStats());
  }, [execute]);

  if (loading) return <Spinner />;
  if (error) return <ErrorBanner error={error.message} onRetry={retry} />;
  if (!stats) return null;

  return (
    <Page>
      <StatsCard title="Revenue" value={stats.usage.ai_attributed_revenue} />
      <StatsCard title="Orders" value={stats.usage.ai_attributed_orders} />
      <PlanCard plan={stats.plan} />
    </Page>
  );
}
```

### API Keys Management

```typescript
import { useApi } from "./hooks/useApi";
import { useApiMutation } from "./hooks/useApi";
import { developerApi, ApiKeyCreateResponse } from "./apiClient";

export function ApiKeysPage() {
  const { data: keys, execute: fetchKeys, loading } = useApi<ApiKey[]>();
  const { execute: createKey, loading: creating } = useApiMutation<ApiKeyCreateResponse>();

  useEffect(() => {
    fetchKeys(() => developerApi.getApiKeys());
  }, [fetchKeys]);

  const handleCreate = async (name: string, scopes: string[]) => {
    const response = await createKey(() =>
      developerApi.createApiKey({ name, scopes })
    );
    if (response.ok) {
      // Refresh list
      fetchKeys(() => developerApi.getApiKeys());
    }
  };

  return (
    <div>
      {loading && <Spinner />}
      {keys?.map(key => <KeyRow key={key.id} {...key} />)}
    </div>
  );
}
```
