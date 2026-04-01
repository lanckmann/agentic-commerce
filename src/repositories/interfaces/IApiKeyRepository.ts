/**
 * API Key Repository Interface
 * 
 * Abstracts developer API key storage and lookup.
 * Implementations can target Redis, PostgreSQL, or other data stores.
 */

export type ApiScope =
  | "catalog:read"
  | "checkout:create"
  | "analytics:read"
  | "a2a:send"
  | "loyalty:read";

export interface DeveloperApiKey {
  id: string;
  merchantDomain: string;
  name: string;
  description: string;
  keyHash: string;
  keyPrefix: string;
  scopes: ApiScope[];
  rateLimitPerMinute: number;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revoked: boolean;
  revokedAt: string | null;
  totalRequests: number;
}

export interface ApiKeyLookup {
  keyId: string;
  merchantDomain: string;
}

export interface ApiKeyUsageEntry {
  timestamp: string;
  scope: string;
}

export interface IApiKeyRepository {
  // Key CRUD
  saveKey(merchantDomain: string, keyId: string, key: DeveloperApiKey): Promise<void>;
  getKey(merchantDomain: string, keyId: string): Promise<DeveloperApiKey | null>;
  
  // Key list per merchant
  getMerchantKeyIds(merchantDomain: string): Promise<string[]>;
  addKeyToMerchantList(merchantDomain: string, keyId: string): Promise<void>;
  
  // Key lookup (hash -> key info)
  saveKeyLookup(hash: string, lookup: ApiKeyLookup): Promise<void>;
  getKeyLookup(hash: string): Promise<ApiKeyLookup | null>;
  
  // Usage tracking
  getUsage(merchantDomain: string, keyId: string): Promise<ApiKeyUsageEntry[]>;
  saveUsage(merchantDomain: string, keyId: string, entries: ApiKeyUsageEntry[]): Promise<void>;
}
