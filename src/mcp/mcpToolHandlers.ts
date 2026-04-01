/**
 * MCP Tool Handlers Module
 * Re-exports all handlers from the handlers directory for backward compatibility.
 * See src/mcp/handlers/ for individual handler implementations.
 */

// Re-export all handlers from the new modular structure
export {
  // Types
  ToolResult,
  HandlerDependencies,
  makeError,
  makeSuccess,
  // Search Catalog
  getSearchCatalogTool,
  handleSearchCatalog,
  // Create Checkout
  getCreateCheckoutSessionTool,
  handleCreateCheckoutSession,
  // Complete Checkout
  getCompleteCheckoutTool,
  handleCompleteCheckout,
  // List Promotions
  getListActivePromotionsTool,
  handleListActivePromotions,
  // Reindex Catalog
  getReindexCatalogTool,
  handleReindexCatalog,
  // Get Search Stats
  getSearchStatsTool,
  handleGetSearchStats,
  // Search By Intent
  getSearchByIntentTool,
  handleSearchByIntent,
  // Get Product Facts
  getGetProductFactsTool,
  handleGetProductFacts,
  // Get Order Status
  getGetOrderStatusTool,
  handleGetOrderStatus,
  // Write Metafields
  getWriteMetafieldsTool,
  handleWriteMetafields,
  // Get Shipping Policy
  getGetShippingPolicyTool,
  handleGetShippingPolicy,
  // Get Return Policy
  getGetReturnPolicyTool,
  handleGetReturnPolicy,
} from "./handlers/index.js";
