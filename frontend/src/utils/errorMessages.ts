/**
 * Centralized error categorization.
 * Maps HTTP status codes to user-friendly, actionable error messages.
 * Each category provides a title, description, concrete actions, and an error code
 * so the user is never blocked without recourse.
 */

import type { Translations } from "../i18n";

export interface ErrorAction {
  label: string;
  type: "retry" | "reauth" | "support" | "dismiss";
}

export type BannerTone = "critical" | "warning" | "info";

export interface CategorizedError {
  title: string;
  description: string;
  actions: ErrorAction[];
  errorCode: string;
  canRetry: boolean;
  tone: BannerTone;
  retryDelaySeconds?: number;
}

/**
 * Categorize an HTTP error into an actionable, user-friendly message.
 *
 * @param status  HTTP status code (0 for network errors)
 * @param context Upper-case context tag, e.g. "DASHBOARD_STATS"
 * @param t       Current i18n translations
 * @param retryAfterSeconds  Optional Retry-After value from 429 responses
 */
export function categorizeError(
  status: number,
  context: string,
  t: Translations,
  retryAfterSeconds?: number,
): CategorizedError {
  const errorCode = `ERR_${status}_${context.toUpperCase()}`;

  // 5xx — Temporary server problem
  if (status >= 500) {
    return {
      title: t.error_server_title,
      description: t.error_server_description,
      actions: [
        { label: t.retry, type: "retry" },
        { label: t.error_contact_support, type: "support" },
      ],
      errorCode,
      canRetry: true,
      tone: "warning",
    };
  }

  // 401 / 403 — Session expired or forbidden
  if (status === 401 || status === 403) {
    return {
      title: t.error_session_expired_title,
      description: t.error_session_expired_description,
      actions: [
        { label: t.error_reconnect, type: "reauth" },
      ],
      errorCode,
      canRetry: false,
      tone: "critical",
    };
  }

  // 429 — Rate limited
  if (status === 429) {
    const delay = retryAfterSeconds ?? 30;
    return {
      title: t.error_rate_limit_title,
      description: t.error_rate_limit_description.replace("{seconds}", String(delay)),
      actions: [
        { label: t.error_retry_in.replace("{seconds}", String(delay)), type: "retry" },
      ],
      errorCode,
      canRetry: true,
      tone: "warning",
      retryDelaySeconds: delay,
    };
  }

  // 404 — Data not found
  if (status === 404) {
    return {
      title: t.error_not_found_title,
      description: t.error_not_found_description,
      actions: [
        { label: t.retry, type: "retry" },
        { label: t.error_contact_support, type: "support" },
      ],
      errorCode,
      canRetry: true,
      tone: "warning",
    };
  }

  // 0 / network error — No connectivity
  if (status === 0) {
    return {
      title: t.error_network_title,
      description: t.error_network_description,
      actions: [
        { label: t.retry, type: "retry" },
      ],
      errorCode: `ERR_NETWORK_${context.toUpperCase()}`,
      canRetry: true,
      tone: "warning",
    };
  }

  // Default — Generic error with code for support
  return {
    title: t.error,
    description: t.error_generic_description,
    actions: [
      { label: t.retry, type: "retry" },
      { label: t.error_contact_support, type: "support" },
    ],
    errorCode,
    canRetry: true,
    tone: "critical",
  };
}
