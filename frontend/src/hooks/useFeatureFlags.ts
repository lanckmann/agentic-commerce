import { useState, useEffect, useCallback } from "react";
import { useApiClient } from "./useApiClient";

/**
 * Feature flags for dashboard page visibility.
 * Synced from backend via /api/features endpoint.
 */
export interface FeatureFlags {
  // Core features
  subscriptions: boolean;
  a2a_messaging: boolean;
  loyalty_program: boolean;
  advanced_analytics: boolean;
  semantic_engine: boolean;
  priority_support: boolean;
  // Dashboard page visibility
  page_api_keys: boolean;
  page_exports: boolean;
  page_audit_logs: boolean;
  page_rate_limit: boolean;
  page_scheduler: boolean;
  page_templates: boolean;
  page_webhooks: boolean;
}

const DEFAULT_FLAGS: FeatureFlags = {
  subscriptions: true,
  a2a_messaging: false,
  loyalty_program: false,
  advanced_analytics: true,
  semantic_engine: true,
  priority_support: false,
  page_api_keys: false,
  page_exports: false,
  page_audit_logs: false,
  page_rate_limit: false,
  page_scheduler: false,
  page_templates: false,
  page_webhooks: false,
};

interface UseFeatureFlagsResult {
  flags: FeatureFlags;
  loading: boolean;
  error: string | null;
  isEnabled: (flag: keyof FeatureFlags) => boolean;
}

/**
 * Hook to fetch and access feature flags from the backend.
 * Falls back to safe defaults if the API call fails.
 */
export function useFeatureFlags(): UseFeatureFlagsResult {
  const api = useApiClient();
  const [flags, setFlags] = useState<FeatureFlags>(DEFAULT_FLAGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchFlags = async () => {
      try {
        setLoading(true);
        setError(null);

        const response = await api.get<Record<string, { enabled: boolean }>>(
          "/api/features"
        );

        if (!response.ok) {
          throw new Error("Failed to fetch feature flags");
        }

        // Map API response to FeatureFlags shape
        const apiFlags = response.data;
        const mappedFlags: FeatureFlags = { ...DEFAULT_FLAGS };

        for (const [key, value] of Object.entries(apiFlags)) {
          if (key in mappedFlags) {
            mappedFlags[key as keyof FeatureFlags] = value.enabled;
          }
        }

        setFlags(mappedFlags);
      } catch (err) {
        // On error, use safe defaults (most features disabled)
        setError(err instanceof Error ? err.message : "Unknown error");
        setFlags(DEFAULT_FLAGS);
      } finally {
        setLoading(false);
      }
    };

    fetchFlags();
  }, [api.get]);

  const isEnabled = useCallback((flag: keyof FeatureFlags): boolean => {
    return flags[flag] ?? false;
  }, [flags]);

  return { flags, loading, error, isEnabled };
}
