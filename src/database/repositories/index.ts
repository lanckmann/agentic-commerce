/**
 * Repository Index
 * 
 * Centralized exports for all PostgreSQL repositories.
 */

// Merchant
export {
  upsertMerchant,
  getMerchantByDomain,
  getMerchantId,
  deleteMerchant,
  setMerchantEnabled,
  updateMerchantPlan,
  listAllMerchants,
  countMerchantsByPlan,
  type MerchantCredentials,
  type MerchantRecord,
} from "./merchantRepository.js";

// Audit
export {
  writeAuditLog,
  queryAuditLogs,
  getAuditLogEntry,
  verifyAuditLogIntegrity,
  getAuditLogStats,
  deleteOldAuditLogs,
  type AuditAction,
  type AuditSeverity,
  type AuditLogEntry,
  type AuditLogQuery,
  type AuditLogStats,
} from "./auditRepository.js";

// Analytics
export {
  recordFunnelEvent,
  recordRecoEvent,
  getFunnelSummary,
  recordMerchantInstall,
  recordFirstAiOrder,
  getMerchantLifecycle,
  getLifecycleAggregation,
  type FunnelStage,
  type FunnelEvent,
  type DailyFunnelStats,
  type FunnelSummary,
  type MerchantLifecycle,
} from "./analyticsRepository.js";

// API Keys
export {
  createApiKey,
  getApiKey,
  validateApiKey,
  revokeApiKey,
  trackApiUsage,
  getDeveloperPortalStats,
  hasScope,
  type ApiScope,
  type DeveloperApiKey,
  type ApiKeyCreateResult,
  type ValidateResult,
} from "./apiKeyRepository.js";

// OAuth Sessions
export {
  storeSession,
  loadSession,
  deleteSession,
  deleteSessions,
  findSessionsByShop,
  deleteExpiredSessions,
  PostgresSessionStorage,
  type ShopifySessionData,
} from "./oauthSessionRepository.js";

// Billing
export {
  createBillingRecord,
  getBillingRecords,
  getCurrentBillingPeriod,
  updateBillingRecordStatus,
  getBillingSummary,
  type BillingRecordType,
  type BillingRecordInput,
  type BillingRecordOutput,
} from "./billingRepository.js";
