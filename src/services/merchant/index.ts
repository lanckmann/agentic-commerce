/**
 * Merchant Services Index (Facade)
 * Single Responsibility: Re-export all merchant services for backward compatibility
 */

// Types
export {
  MerchantCredentials,
  MerchantRecord,
  SessionMerchantBinding,
  MerchantAuthResult,
  normalizeDomain,
} from "./types.js";

// Credential Manager
export {
  registerMerchant,
  unregisterMerchant,
  getMerchantRecord,
  migrateUnencryptedMerchants,
} from "./credentialManager.js";

// Session Binder
export {
  bindSessionToMerchants,
  unbindSession,
  getSessionBinding,
  authorizeMerchantAccess,
} from "./sessionBinder.js";

// Client Pool
export {
  getCircuitBreakerMetrics,
  getMerchantCircuitBreakerMetrics,
  getShopifyClientForMerchant,
  evictClientFromPool,
  clearClientPool,
} from "./clientPool.js";
