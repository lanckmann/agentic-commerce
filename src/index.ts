export { ShopifyClient, createShopifyClient } from "./shopifyClient.js";
export { SemanticEngine, createSemanticEngine } from "./semanticEngine.js";
export { MCPCatalogServer, createMCPCatalogServer } from "./mcp/mcpServer.js";
export { createServer } from "./server.js";

export type {
  ShopifyConfig,
  Product,
  ProductVariant,
  Metafield,
  ProductsResponse,
  GraphQLResponse,
  RateLimitInfo,
  PageInfo,
} from "./types/shopify.types.js";

export type {
  SemanticEngineConfig,
  SemanticEngineOutput,
  ProductInput,
  ProductFacts,
  ShippingPolicy,
  ReturnPolicy,
  AgenticDescription,
  MissingDataFlag,
} from "./types/semantic.types.js";

export type {
  UCPCatalogItem,
  UCPSearchResponse,
  UCPMerchantReturnPolicy,
  UCPPrice,
  SearchCatalogParams,
} from "./types/ucp.types.js";

export type {
  MCPServerConfig,
  CatalogDataProvider,
  ProductWithPrice,
  CheckoutProvider,
} from "./mcp/ucpMappers.js";

export type {
  CartLineInput,
  CartResponse,
} from "./types/shopify.types.js";

export {
  ShopifyBillingService,
  HybridBillingService,
  createBillingService,
  calculateMonthlyBill,
  formatBillingSummary,
  getPlan,
  getPlanByName,
  PLANS,
} from "./billing/hybridBillingService.js";

export type {
  PlanSlug,
  PlanDefinition,
  BillingConfig,
  ShopifyOrder,
  ShopifyOrderLineItem,
  ShopifyOrderRefund,
  AttributedOrder,
  MonthlyBillBreakdown,
} from "./billing/hybridBillingService.js";

export type { UCPLink } from "./types/ucp.types.js";

export { setupShopifyWebhooks } from "./webhooks/shopifyWebhooks.js";

export type {
  WebhookPayload,
  InventoryUpdatePayload,
  ProductUpdatePayload,
  OrderCreatePayload,
  ShopifyWebhookPayload,
  CacheInvalidator,
} from "./webhooks/shopifyWebhooks.js";

export { setupIdentityProvider, validateAccessToken, hasScope } from "./auth/identityProvider.js";

export type {
  OAuthConfig,
  AuthorizationCode,
  AccessToken,
} from "./auth/identityProvider.js";

export {
  registerPartner,
  unregisterPartner,
  dispatchOrderEvent,
  handleShopifyOrderWebhook,
  buildUCPOrderEvent,
} from "./webhooks/orderEventDispatcher.js";

export type {
  UCPOrderLineItem,
  UCPOrderTotals,
  UCPFulfillmentEvent,
  UCPOrderEvent,
  PartnerConfig,
  ShopifyOrderForDispatch,
} from "./webhooks/orderEventDispatcher.js";

export {
  registerMerchant,
  unregisterMerchant,
  getMerchantRecord,
  bindSessionToMerchants,
  unbindSession,
  getSessionBinding,
  authorizeMerchantAccess,
  getShopifyClientForMerchant,
  seedMerchantFromEnv,
  isMerchantAuthEnforced,
  evictClientFromPool,
  clearClientPool,
} from "./services/merchantRegistry.js";

export type {
  MerchantCredentials,
  MerchantRecord,
  SessionMerchantBinding,
  MerchantAuthResult,
} from "./services/merchantRegistry.js";

export {
  runCatalogAudit,
  triggerCatalogAuditAsync,
  isAuditInProgress,
} from "./services/catalogAuditor.js";

export type {
  CatalogAuditConfig,
  AuditProductResult,
  CatalogAuditReport,
} from "./services/catalogAuditor.js";

export type {
  MetafieldInput,
  MetafieldsSetResponse,
} from "./types/shopify.types.js";

export {
  RedisCatalogProvider,
  createRedisCatalogProvider,
} from "./services/redisCatalogProvider.js";

