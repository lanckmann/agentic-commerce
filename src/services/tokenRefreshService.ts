/**
 * Shopify OAuth Token Refresh Service
 * ─────────────────────────────────────────────────────────────────────────────
 * Manages automatic refresh of Shopify Dev Dashboard access tokens that
 * expire every 24 hours. Uses a hybrid approach:
 *
 * 1. **Proactive refresh**: Timer-based refresh 2 hours before expiry
 * 2. **Reactive refresh**: On-demand refresh triggered by 401 responses
 *
 * Tokens are persisted in Redis (encrypted) so they survive restarts.
 * On cold start, if the stored token is expired, an immediate refresh
 * is performed before the app begins serving traffic.
 *
 * The service reads SHOPIFY_API_KEY (client_id) and SHOPIFY_API_SECRET
 * (client_secret) from environment variables — these are permanent and
 * do not expire.
 */

import { logger } from "../utils/logger.js";
import { EncryptedRedisStore } from "../cache/encryptedRedisStore.js";
import {
  registerMerchant,
  getMerchantRecord,
  evictClientFromPool,
} from "./merchantRegistry.js";
import { normalizeDomain } from "./merchant/types.js";
import { writeAuditLog } from "./auditLogService.js";

// ─── Configuration ──────────────────────────────────────────────────────────

/** How long before expiry to proactively refresh (ms) — 2 hours */
const REFRESH_BUFFER_MS = 2 * 60 * 60 * 1000;

/** Token lifetime as reported by Shopify (ms) — 24 hours */
const TOKEN_LIFETIME_MS = 24 * 60 * 60 * 1000;

/** Maximum consecutive failures before entering alert state */
const MAX_CONSECUTIVE_FAILURES = 5;

/** Initial retry delay after a failed refresh (ms) */
const INITIAL_RETRY_DELAY_MS = 60 * 1000; // 1 minute

/** Maximum retry delay (ms) */
const MAX_RETRY_DELAY_MS = 30 * 60 * 1000; // 30 minutes

// ─── Types ──────────────────────────────────────────────────────────────────

export interface TokenRefreshState {
  storeDomain: string;
  lastRefreshedAt: string; // ISO timestamp
  expiresAt: string; // ISO timestamp
  consecutiveFailures: number;
  lastFailureAt?: string;
  lastFailureReason?: string;
}

interface ShopifyOAuthResponse {
  access_token: string;
  scope: string;
}

// ─── Redis Store ────────────────────────────────────────────────────────────

const tokenStateStore = new EncryptedRedisStore<TokenRefreshState>(
  "token:refresh:state",
  86400 * 30 // 30 days TTL
);

// ─── Token Refresh Service ──────────────────────────────────────────────────

export class TokenRefreshService {
  private refreshTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private pendingRefreshes = new Map<string, Promise<string>>();
  private stopped = false;
  private grantTypeUnsupported = new Set<string>();

  /**
   * Fetch a new access token from Shopify's OAuth endpoint using
   * the client_credentials grant type.
   */
  async fetchNewToken(
    storeDomain: string,
    clientId: string,
    clientSecret: string
  ): Promise<string> {
    const domain = normalizeDomain(storeDomain);
    const url = `https://${domain}/admin/oauth/access_token`;

    logger.info({ domain }, "[TokenRefresh] Requesting new access token from Shopify");

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: clientId,
        client_secret: clientSecret,
      }).toString(),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      // Any 400/401/403/404 from the OAuth token endpoint is permanent —
      // the client_credentials grant is not supported by this app type
      // (Dev Dashboard, custom apps). Only 5xx are transient/retryable.
      const isGrantTypeError = response.status >= 400 && response.status < 500;
      const err = new Error(
        `Shopify OAuth token request failed: HTTP ${response.status} — ${body}`
      );
      (err as Error & { grantTypeUnsupported?: boolean }).grantTypeUnsupported = isGrantTypeError;
      throw err;
    }

    const data = (await response.json()) as ShopifyOAuthResponse;

    if (!data.access_token) {
      throw new Error("Shopify OAuth response missing access_token field");
    }

    logger.info(
      { domain, scope: data.scope },
      "[TokenRefresh] New access token obtained successfully"
    );

    return data.access_token;
  }

  /**
   * Refresh the token for a merchant and update credentials everywhere.
   * Deduplicates concurrent calls — if a refresh is already in-flight,
   * subsequent callers receive the same promise.
   */
  async refreshNow(storeDomain: string): Promise<string> {
    const domain = normalizeDomain(storeDomain);

    if (this.grantTypeUnsupported.has(domain)) {
      return "";
    }

    // Deduplicate concurrent refresh requests
    const pending = this.pendingRefreshes.get(domain);
    if (pending) {
      logger.info({ domain }, "[TokenRefresh] Joining in-flight refresh");
      return pending;
    }

    const refreshPromise = this._executeRefresh(domain);
    this.pendingRefreshes.set(domain, refreshPromise);

    try {
      const token = await refreshPromise;
      return token;
    } finally {
      this.pendingRefreshes.delete(domain);
    }
  }

  /**
   * Internal: perform the actual refresh, update Redis, and evict client pool.
   */
  private async _executeRefresh(domain: string): Promise<string> {
    const clientId = process.env.SHOPIFY_API_KEY;
    const clientSecret = process.env.SHOPIFY_API_SECRET;

    if (!clientId || !clientSecret) {
      throw new Error(
        "[TokenRefresh] Cannot refresh token: SHOPIFY_API_KEY and SHOPIFY_API_SECRET must be set"
      );
    }

    try {
      const newToken = await this.fetchNewToken(domain, clientId, clientSecret);
      const now = new Date();
      const expiresAt = new Date(now.getTime() + TOKEN_LIFETIME_MS);

      // Update merchant record in Redis with new token
      const existingRecord = await getMerchantRecord(domain);
      if (existingRecord) {
        await registerMerchant({
          ...existingRecord,
          credentials: {
            ...existingRecord.credentials,
            accessToken: newToken,
          },
        });
      }

      // Evict cached client so next request uses the new token
      evictClientFromPool(domain);

      // Save refresh state
      const state: TokenRefreshState = {
        storeDomain: domain,
        lastRefreshedAt: now.toISOString(),
        expiresAt: expiresAt.toISOString(),
        consecutiveFailures: 0,
      };
      await tokenStateStore.set(domain, state);

      // Reschedule proactive refresh
      this.scheduleRefresh(domain, expiresAt);

      // Audit log
      writeAuditLog({
        action: "token.refresh",
        severity: "info",
        merchantDomain: domain,
        actor: "system",
        actorType: "system",
        resource: "shopify_access_token",
        details: {
          expiresAt: expiresAt.toISOString(),
          triggeredBy: "proactive_or_reactive",
        },
        success: true,
      }).catch((err) =>
        logger.error({ err, domain }, "[TokenRefresh] Failed to write audit log")
      );

      logger.info(
        { domain, expiresAt: expiresAt.toISOString() },
        "[TokenRefresh] Token refreshed and credentials updated"
      );

      return newToken;
    } catch (error) {
      // Detect permanent grant-type incompatibility (Dev Dashboard apps
      // don't support client_credentials). Stop retrying entirely —
      // the app continues using the static env token.
      if ((error as Error & { grantTypeUnsupported?: boolean }).grantTypeUnsupported) {
        this.grantTypeUnsupported.add(domain);
        logger.info(
          { domain },
          "[TokenRefresh] Shopify store does not support client_credentials grant " +
            "(Dev Dashboard app). Token refresh disabled — using static env token. " +
            "This is expected and not an error."
        );
        writeAuditLog({
          action: "token.refresh",
          severity: "info",
          merchantDomain: domain,
          actor: "system",
          actorType: "system",
          resource: "shopify_access_token",
          details: { reason: "client_credentials_not_supported", action: "disabled" },
          success: true,
        }).catch(() => {});
        return "";
      }

      // Update failure state
      const state = await tokenStateStore.get(domain);
      const failures = (state?.consecutiveFailures ?? 0) + 1;

      await tokenStateStore.set(domain, {
        storeDomain: domain,
        lastRefreshedAt: state?.lastRefreshedAt ?? new Date().toISOString(),
        expiresAt: state?.expiresAt ?? new Date().toISOString(),
        consecutiveFailures: failures,
        lastFailureAt: new Date().toISOString(),
        lastFailureReason: error instanceof Error ? error.message : String(error),
      });

      if (failures >= MAX_CONSECUTIVE_FAILURES) {
        logger.error(
          { domain, failures },
          "[TokenRefresh] CRITICAL: Token refresh has failed %d consecutive times. " +
            "Shopify API calls will fail until this is resolved.",
          failures
        );
      } else {
        logger.warn(
          { domain, failures, error },
          "[TokenRefresh] Token refresh failed (attempt %d/%d)",
          failures,
          MAX_CONSECUTIVE_FAILURES
        );
      }

      // Schedule retry with exponential backoff
      const backoffDelay = Math.min(
        INITIAL_RETRY_DELAY_MS * Math.pow(2, failures - 1),
        MAX_RETRY_DELAY_MS
      );
      this.scheduleRefreshIn(domain, backoffDelay);

      writeAuditLog({
        action: "token.refresh",
        severity: "error",
        merchantDomain: domain,
        actor: "system",
        actorType: "system",
        resource: "shopify_access_token",
        details: {
          error: error instanceof Error ? error.message : String(error),
          consecutiveFailures: failures,
          nextRetryMs: backoffDelay,
        },
        success: false,
      }).catch(() => {});

      throw error;
    }
  }

  /**
   * Schedule a proactive refresh for the given expiry time.
   * Refresh happens REFRESH_BUFFER_MS (2h) before expiry.
   * Random jitter (0-60s) prevents thundering herd across instances.
   */
  private scheduleRefresh(domain: string, expiresAt: Date): void {
    const refreshAt = expiresAt.getTime() - REFRESH_BUFFER_MS;
    const jitterMs = Math.floor(Math.random() * 60_000); // 0-60s jitter
    const delayMs = Math.max(refreshAt - Date.now() + jitterMs, 0);
    this.scheduleRefreshIn(domain, delayMs);
  }

  /**
   * Schedule a refresh after a specific delay.
   */
  private scheduleRefreshIn(domain: string, delayMs: number): void {
    if (this.stopped) return;

    // Clear existing timer
    const existing = this.refreshTimers.get(domain);
    if (existing) clearTimeout(existing);

    const hours = (delayMs / 3600000).toFixed(1);
    logger.info(
      { domain, delayMs, hours: `${hours}h` },
      "[TokenRefresh] Next refresh scheduled in %sh",
      hours
    );

    const timer = setTimeout(async () => {
      if (this.stopped) return;
      try {
        await this.refreshNow(domain);
      } catch (_err) {
        // Error already logged and retry scheduled inside _executeRefresh
      }
    }, delayMs);

    // Don't block Node.js from exiting
    if (timer && typeof timer === "object" && "unref" in timer) {
      timer.unref();
    }

    this.refreshTimers.set(domain, timer);
  }

  /**
   * Start the proactive refresh loop for a merchant.
   * On startup, checks if the current token is expired or near-expiry
   * and refreshes immediately if needed.
   */
  async startProactiveRefresh(storeDomain: string): Promise<void> {
    const domain = normalizeDomain(storeDomain);

    // Check if we have existing refresh state
    const state = await tokenStateStore.get(domain);

    if (state && state.expiresAt) {
      const expiresAt = new Date(state.expiresAt);
      const now = new Date();

      if (expiresAt.getTime() - now.getTime() > REFRESH_BUFFER_MS) {
        // Token still valid with buffer — schedule refresh for later
        logger.info(
          { domain, expiresAt: state.expiresAt },
          "[TokenRefresh] Existing token still valid, scheduling proactive refresh"
        );
        this.scheduleRefresh(domain, expiresAt);
        return;
      }

      // Token expired or expiring soon — refresh immediately
      logger.info(
        { domain, expiresAt: state.expiresAt },
        "[TokenRefresh] Token expired or expiring soon, refreshing immediately"
      );
    } else {
      // No state — first time, do an initial refresh
      logger.info(
        { domain },
        "[TokenRefresh] No token refresh state found, performing initial refresh"
      );
    }

    try {
      await this.refreshNow(domain);
    } catch (err) {
      logger.error(
        { domain, error: err },
        "[TokenRefresh] Initial token refresh failed — app may use stale token from env"
      );
      // Don't throw — let app start with the env token as fallback
    }
  }

  /**
   * Stop all refresh timers. Call during graceful shutdown.
   */
  stopAll(): void {
    this.stopped = true;
    for (const [domain, timer] of this.refreshTimers) {
      clearTimeout(timer);
      logger.info({ domain }, "[TokenRefresh] Stopped refresh timer");
    }
    this.refreshTimers.clear();
    this.pendingRefreshes.clear();
    this.grantTypeUnsupported.clear();
  }

  /**
   * Get the current refresh state for a merchant.
   */
  async getState(storeDomain: string): Promise<TokenRefreshState | null> {
    return tokenStateStore.get(normalizeDomain(storeDomain));
  }

  /**
   * Check if token refresh is configured (client_id/secret available).
   */
  isConfigured(): boolean {
    return !!(process.env.SHOPIFY_API_KEY && process.env.SHOPIFY_API_SECRET);
  }
}

// ─── Singleton ──────────────────────────────────────────────────────────────

export const tokenRefreshService = new TokenRefreshService();
