/**
 * OpenTelemetry Type Definitions
 * 
 * Provides proper typing for OpenTelemetry context and span operations
 * when the full @opentelemetry packages may not be installed.
 */

/**
 * Span context with traceId and spanId.
 */
export interface SpanContext {
  traceId: string;
  spanId: string;
  traceFlags?: number;
  traceState?: unknown;
}

/**
 * Interface for objects that have a spanContext method (like OTel Span).
 */
export interface SpanLike {
  spanContext?(): SpanContext;
  setAttributes?(attributes: Record<string, unknown>): void;
  recordException?(error: Error): void;
  isRecording?(): boolean;
}

/**
 * Type guard to check if an object has spanContext method.
 */
export function hasSpanContext(obj: unknown): obj is SpanLike & { spanContext(): SpanContext } {
  return (
    typeof obj === "object" &&
    obj !== null &&
    "spanContext" in obj &&
    typeof (obj as SpanLike).spanContext === "function"
  );
}

/**
 * Type guard to check if an object has setAttributes method.
 */
export function hasSetAttributes(obj: unknown): obj is SpanLike & { setAttributes(attrs: Record<string, unknown>): void } {
  return (
    typeof obj === "object" &&
    obj !== null &&
    "setAttributes" in obj &&
    typeof (obj as SpanLike).setAttributes === "function"
  );
}

/**
 * Type guard to check if an object has recordException method.
 */
export function hasRecordException(obj: unknown): obj is SpanLike & { recordException(error: Error): void } {
  return (
    typeof obj === "object" &&
    obj !== null &&
    "recordException" in obj &&
    typeof (obj as SpanLike).recordException === "function"
  );
}
