/**
 * MCP Handlers Index
 * Single Responsibility: Re-export all handlers for backward compatibility
 */

// Types
export { ToolResult, HandlerDependencies, makeError, makeSuccess } from "./types.js";

// Search Catalog
export { getSearchCatalogTool, handleSearchCatalog } from "./searchCatalog.js";

// Create Checkout
export { getCreateCheckoutSessionTool, handleCreateCheckoutSession } from "./createCheckout.js";

// Complete Checkout
export { getCompleteCheckoutTool, handleCompleteCheckout } from "./completeCheckout.js";

// List Promotions
export { getListActivePromotionsTool, handleListActivePromotions } from "./listPromotions.js";

// Reindex Catalog
export { getReindexCatalogTool, handleReindexCatalog } from "./reindexCatalog.js";

// Get Search Stats
export { getSearchStatsTool, handleGetSearchStats } from "./getSearchStats.js";

// Search By Intent
export { getSearchByIntentTool, handleSearchByIntent } from "./searchByIntent.js";

// Get Product Facts
export { getGetProductFactsTool, handleGetProductFacts } from "./getProductFacts.js";

// Get Order Status
export { getGetOrderStatusTool, handleGetOrderStatus } from "./getOrderStatus.js";

// Write Metafields
export { getWriteMetafieldsTool, handleWriteMetafields } from "./writeMetafields.js";

// Get Shipping Policy
export { getGetShippingPolicyTool, handleGetShippingPolicy } from "./getShippingPolicy.js";

// Get Return Policy
export { getGetReturnPolicyTool, handleGetReturnPolicy } from "./getReturnPolicy.js";
