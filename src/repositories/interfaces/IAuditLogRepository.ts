/**
 * Audit Log Repository Interface
 * 
 * Abstracts audit log storage for compliance and security tracking.
 * Implementations can target Redis, PostgreSQL, or other data stores.
 */

export type AuditAction =
  | "auth.login"
  | "auth.logout"
  | "auth.failed"
  | "auth.oauth_callback"
  | "config.update"
  | "config.billing_change"
  | "apikey.create"
  | "apikey.revoke"
  | "apikey.validate"
  | "apikey.rate_limited"
  | "template.install"
  | "template.uninstall"
  | "template.submit"
  | "loyalty.config_update"
  | "loyalty.points_earn"
  | "loyalty.points_redeem"
  | "data.export"
  | "data.delete"
  | "webhook.received"
  | "webhook.failed"
  | "security.rate_limit_hit"
  | "security.invalid_request"
  | "security.suspicious_activity"
  | "mcp.tool_call"
  | "a2a.message_received"
  | "a2a.message_sent"
  | "credential.decrypt"
  | "credential.migrate"
  | "token.refresh";

export type AuditSeverity = "info" | "warning" | "error" | "critical";

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: AuditAction;
  severity: AuditSeverity;
  merchantDomain: string;
  actor: string;
  actorType: "merchant" | "agent" | "apikey" | "system" | "customer";
  resource?: string;
  resourceId?: string;
  details?: Record<string, unknown>;
  ip?: string;
  userAgent?: string;
  success: boolean;
  errorMessage?: string;
  integrityHash?: string;
}

export interface AuditLogQuery {
  merchantDomain?: string;
  action?: AuditAction;
  severity?: AuditSeverity;
  actor?: string;
  actorType?: string;
  startDate?: string;
  endDate?: string;
  success?: boolean;
  limit?: number;
  offset?: number;
}

export interface IAuditLogRepository {
  // Write operations
  saveEntry(entry: AuditLogEntry): Promise<void>;
  addToGlobalList(id: string): Promise<void>;
  addToMerchantList(merchantDomain: string, id: string): Promise<void>;
  
  // Read operations
  getEntry(id: string): Promise<AuditLogEntry | null>;
  getGlobalIdList(): Promise<string[]>;
  getMerchantIdList(merchantDomain: string): Promise<string[]>;
  
  // Stats operations
  incrementStat(key: string): Promise<void>;
  getStatValue(key: string): Promise<number>;
}
