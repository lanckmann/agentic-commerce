/**
 * Merchant Types Module
 * Single Responsibility: Type definitions for merchant services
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

export interface MerchantAuthResult {
  authorized: boolean;
  error?: string;
  merchantRecord?: MerchantRecord;
}

export function normalizeDomain(domain: string): string {
  return domain.replace(/^https?:\/\//, "").toLowerCase().trim();
}
