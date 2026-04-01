/**
 * Merchant Repository Interface
 * 
 * Abstracts merchant configuration and session binding storage.
 * Implementations can target Redis, PostgreSQL, or other data stores.
 */

export interface MerchantCredentials {
  storeDomain: string;
  accessToken: string;
  storefrontAccessToken: string;
  apiVersion?: string;
}

export interface MerchantRecord {
  credentials: MerchantCredentials;
  authorizedAgentIds: string[];
  enabled: boolean;
  registeredAt: string;
}

export interface SessionMerchantBinding {
  sessionId: string;
  authorizedMerchants: string[];
  agentId: string;
  boundAt: string;
}

export interface IMerchantRepository {
  // Merchant CRUD
  saveMerchant(domain: string, record: MerchantRecord): Promise<void>;
  getMerchant(domain: string): Promise<MerchantRecord | null>;
  deleteMerchant(domain: string): Promise<void>;
  
  // Legacy migration support
  getLegacyMerchant(domain: string): Promise<MerchantRecord | null>;
  
  // Session bindings
  saveSessionBinding(sessionId: string, binding: SessionMerchantBinding): Promise<void>;
  getSessionBinding(sessionId: string): Promise<SessionMerchantBinding | null>;
  deleteSessionBinding(sessionId: string): Promise<void>;
  
  // Scan operations (for migrations)
  scanMerchantKeys(pattern: string, count: number): Promise<{ cursor: string; keys: string[] }>;
  getRawMerchantValue(key: string): Promise<string | null>;
}
