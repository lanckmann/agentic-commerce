/**
 * Error Type Extensions
 * 
 * Additional type utilities for error handling.
 */

import type { AppError } from "../errors/index.js";

/**
 * Type guard to check if an AppError has extraFields method.
 * AppError subclasses define extraFields as protected, but we can still
 * check for its existence at runtime.
 */
export function hasExtraFields(err: AppError): boolean {
  return typeof (err as unknown as { extraFields?: () => Record<string, unknown> }).extraFields === "function";
}

/**
 * Safely call extraFields on an AppError if it exists.
 */
export function getExtraFields(err: AppError): Record<string, unknown> {
  const errWithExtra = err as unknown as { extraFields?: () => Record<string, unknown> };
  if (typeof errWithExtra.extraFields === "function") {
    return errWithExtra.extraFields();
  }
  return {};
}

/**
 * Type guard to check if an error has retryAfterMs property.
 */
export function hasRetryAfter(err: AppError): err is AppError & { retryAfterMs: number } {
  return (
    "retryAfterMs" in err &&
    typeof (err as AppError & { retryAfterMs?: number }).retryAfterMs === "number"
  );
}

/**
 * Interface for errors with HTTP status code (e.g., from external APIs).
 */
export interface HttpStatusError {
  statusCode: number;
  message?: string;
}

/**
 * Type guard to check if an error has an HTTP statusCode.
 */
export function hasHttpStatusCode(error: unknown): error is HttpStatusError {
  return (
    typeof error === "object" &&
    error !== null &&
    "statusCode" in error &&
    typeof (error as HttpStatusError).statusCode === "number"
  );
}
