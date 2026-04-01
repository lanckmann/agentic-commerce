/**
 * Analytics Repository Interface
 * 
 * Abstracts analytics and funnel tracking storage.
 * Implementations can target Redis, PostgreSQL, or other data stores.
 */

export interface DailyFunnelStats {
  date: string;
  ai_views: number;
  ai_carts: number;
  ai_orders: number;
  revenue: number;
  currency: string;
}

export interface MerchantLifecycle {
  merchant_domain: string;
  merchant_installed_at: string;
  first_ai_order_at: string | null;
  time_to_first_value_hours: number | null;
}

export interface IAnalyticsRepository {
  // Daily stats
  getDailyStats(merchantDomain: string, date: string): Promise<DailyFunnelStats | null>;
  saveDailyStats(merchantDomain: string, date: string, stats: DailyFunnelStats): Promise<void>;
  
  // Agent stats
  getAgentStats(merchantDomain: string, agentId: string, date: string): Promise<Record<string, number> | null>;
  saveAgentStats(merchantDomain: string, agentId: string, date: string, stats: Record<string, number>): Promise<void>;
  
  // Product stats
  getProductStats(merchantDomain: string, productId: string, date: string): Promise<Record<string, number> | null>;
  saveProductStats(merchantDomain: string, productId: string, date: string, stats: Record<string, number>): Promise<void>;
  
  // Lifecycle tracking
  getLifecycle(merchantDomain: string): Promise<MerchantLifecycle | null>;
  saveLifecycle(merchantDomain: string, lifecycle: MerchantLifecycle): Promise<void>;
  
  // Lifecycle index
  getLifecycleIndex(): Promise<string[]>;
  addToLifecycleIndex(merchantDomain: string): Promise<void>;
}
