/**
 * Session Binder Module
 * Single Responsibility: Manage session-to-merchant bindings and authorization
 */

import { RedisStore } from "../../cache/redisClient.js";
import { logger } from "../../utils/logger.js";
import { writeAuditLog } from "../auditLogService.js";
import {
  SessionMerchantBinding,
  MerchantAuthResult,
  normalizeDomain,
} from "./types.js";
import { merchantStore, legacyPlaintextStore } from "./credentialManager.js";

const SESSION_BINDING_TTL = 86400; // 24 hours

const sessionBindingStore = new RedisStore<SessionMerchantBinding>(
  "merchant:session",
  SESSION_BINDING_TTL
);

export async function bindSessionToMerchants(
  sessionId: string,
  agentId: string,
  authorizedMerchants: string[]
): Promise<void> {
  const normalized = authorizedMerchants.map(normalizeDomain);
  const binding: SessionMerchantBinding = {
    sessionId,
    authorizedMerchants: normalized,
    agentId,
    boundAt: new Date().toISOString(),
  };
  await sessionBindingStore.set(sessionId, binding);
  logger.info(
    { sessionId, agentId, merchants: normalized },
    "[MerchantRegistry] Session bound to merchants"
  );
}

export async function unbindSession(sessionId: string): Promise<void> {
  await sessionBindingStore.delete(sessionId);
}

export async function getSessionBinding(
  sessionId: string
): Promise<SessionMerchantBinding | null> {
  return sessionBindingStore.get(sessionId);
}

export async function authorizeMerchantAccess(
  sessionId: string,
  merchantDomain: string
): Promise<MerchantAuthResult> {
  const domain = normalizeDomain(merchantDomain);

  // 1. Verify the merchant exists and is enabled (with legacy fallback)
  let merchantRecord = await merchantStore.get(domain);
  if (!merchantRecord) {
    // Legacy fallback: try plaintext store and auto-migrate
    merchantRecord = await legacyPlaintextStore.get(domain);
    if (merchantRecord) {
      await merchantStore.set(domain, merchantRecord);
      writeAuditLog({
        action: "credential.migrate",
        severity: "info",
        merchantDomain: domain,
        actor: "system",
        actorType: "system",
        resource: "merchant_credentials",
        details: { reason: "auto_migration_on_auth_check" },
        success: true,
      }).catch((err) =>
        logger.error({ err, domain }, "[MerchantRegistry] Failed to write migration audit log")
      );
    }
  }
  if (!merchantRecord) {
    return {
      authorized: false,
      error: `Merchant '${domain}' is not registered in this adapter`,
    };
  }

  if (!merchantRecord.enabled) {
    return {
      authorized: false,
      error: `Merchant '${domain}' is currently disabled`,
    };
  }

  // 2. Verify the session is bound to this merchant
  const binding = await sessionBindingStore.get(sessionId);
  if (!binding) {
    return {
      authorized: false,
      error: "Session has no merchant authorization binding",
    };
  }

  if (!binding.authorizedMerchants.includes(domain)) {
    logger.warn(
      {
        sessionId,
        agentId: binding.agentId,
        requestedMerchant: domain,
        authorizedMerchants: binding.authorizedMerchants,
      },
      "[MerchantRegistry] BLOCKED — agent attempted cross-merchant access"
    );
    return {
      authorized: false,
      error: "Agent is not authorized to access this merchant",
    };
  }

  // 3. Optionally verify the agent ID is in the merchant's allowlist
  if (merchantRecord.authorizedAgentIds.length > 0) {
    if (!merchantRecord.authorizedAgentIds.includes(binding.agentId)) {
      logger.warn(
        {
          sessionId,
          agentId: binding.agentId,
          merchant: domain,
        },
        "[MerchantRegistry] BLOCKED — agent ID not in merchant allowlist"
      );
      return {
        authorized: false,
        error: "Agent is not in this merchant's authorized agent list",
      };
    }
  }

  return { authorized: true, merchantRecord };
}

export { sessionBindingStore };
