/**
 * Observability Stack Initialization
 *
 * Central module for initializing all observability components:
 * - OpenTelemetry (traces)
 * - Metrics (OTLP)
 * - Loki (logs)
 *
 * Usage:
 *   // In server.ts or index.ts, BEFORE any other imports:
 *   import { initializeObservability } from './lib/observability.js';
 *   await initializeObservability();
 *
 *   // Then import and start your app
 *   import { app } from './app.js';
 */

import { logger } from '../utils/logger.js';

/**
 * Initialize all observability components.
 * Call this at the very start of your application, before other imports.
 */
export async function initializeObservability(): Promise<void> {
  const startTime = Date.now();

  logger.info({}, 'Initializing observability stack...');

  try {
    // 1. Initialize OpenTelemetry (traces)
    const { initializeTelemetry } = await import('./telemetry.js');
    await initializeTelemetry();

    // 2. Initialize Metrics
    const { initializeMetrics } = await import('./metrics.js');
    await initializeMetrics();

    // 3. Initialize Loki transport
    const { initializeLokiTransport } = await import('./lokiTransport.js');
    await initializeLokiTransport();

    const duration = Date.now() - startTime;
    logger.info({ duration }, `Observability stack initialized in ${duration}ms`);
  } catch (err) {
    logger.error({
      error: err instanceof Error ? err.message : String(err),
    }, 'Failed to initialize observability stack');
    // Don't throw - observability should not prevent app from starting
  }
}

/**
 * Get observability status for health checks.
 */
export function getObservabilityStatus(): {
  telemetry: boolean;
  metrics: boolean;
  loki: boolean;
} {
  let telemetryEnabled = false;
  let metricsEnabled = false;
  let lokiEnabled = false;

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const telemetry = require('./telemetry.js');
    telemetryEnabled = telemetry.isTelemetryEnabled?.() ?? false;
  } catch {
    // Module not loaded
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const metrics = require('./metrics.js');
    metricsEnabled = metrics.metrics?.isEnabled?.() ?? false;
  } catch {
    // Module not loaded
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const loki = require('./lokiTransport.js');
    lokiEnabled = loki.isLokiEnabled?.() ?? false;
  } catch {
    // Module not loaded
  }

  return {
    telemetry: telemetryEnabled,
    metrics: metricsEnabled,
    loki: lokiEnabled,
  };
}

export default {
  initializeObservability,
  getObservabilityStatus,
};
