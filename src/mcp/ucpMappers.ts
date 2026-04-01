/**
 * UCP Mappers Module
 * Extracts all UCP mapping/helper functions and types
 */

import { SemanticEngineOutput, ReturnPolicy } from "../types/semantic.types.js";
import {
  UCPCatalogItem,
  UCPMerchantReturnPolicy,
} from "../types/ucp.types.js";
import { CartResponse, CartLineInput, Product } from "../types/shopify.types.js";

// ─── Configuration Constants ──────────────────────────────────────────────

export const UTM_PARAMS = {
  utm_source: "ai_agent",
  utm_medium: "mcp_adapter",
  utm_campaign: "ai_discovery",
} as const;

export const MAX_ITEM_ID_LENGTH = 100;
export const MAX_TITLE_LENGTH = 150;

// ─── Type Definitions ────────────────────────────────────────────────────

export interface MCPServerConfig {
  serverName?: string;
  serverVersion?: string;
  storeBaseUrl: string;
  defaultCurrency?: string;
  port?: number;
}

export interface ProductWithPrice {
  semanticOutput: SemanticEngineOutput;
  rawPrice: string;
  productId: string;
  barcode?: string | null;
}

export interface ActivePromotion {
  code: string;
  description: string;
  value: string;
}

export interface CatalogDataProvider {
  searchProducts(merchantDomain: string, query: string, maxResults: number): Promise<ProductWithPrice[]>;
  getProductUrl(merchantDomain: string, productId: string): string;
  getActivePromotions?(merchantDomain: string): Promise<ActivePromotion[]>;
  fetchAllProducts?(merchantDomain: string): Promise<Product[]>;
  fetchSingleProduct?(merchantDomain: string, productId: string): Promise<Product | null>;
  searchByIntent?(merchantDomain: string, intent: string, maxResults: number): Promise<ProductWithPrice[]>;
  getOrderStatus?(merchantDomain: string, orderId: string): Promise<OrderStatusResult | null>;
  writeProductMetafields?(merchantDomain: string, metafields: Array<{ namespace: string; key: string; value: string; type: string; ownerId: string }>): Promise<{ success: boolean; setMetafields: Array<{ id: string; namespace: string; key: string }>; errors: string[] }>;
  getShippingPolicy?(merchantDomain: string, productId?: string): Promise<ShippingPolicyResult | null>;
  getReturnPolicy?(merchantDomain: string, productId?: string): Promise<ReturnPolicyResult | null>;
}

export interface OrderStatusResult {
  order_id: string;
  order_name: string;
  status: string;
  financial_status: string;
  fulfillment_status: string | null;
  created_at: string;
  total: { amount: string; currencyCode: string };
  line_items: Array<{ title: string; quantity: number; price: string }>;
  tracking?: { number: string; url: string; company: string } | null;
  status_page_url?: string;
}

export interface ShippingPolicyResult {
  free_shipping_threshold: number | null;
  estimated_delivery_days: { min: number; max: number } | null;
  shipping_cost: number | null;
  international_available: boolean | null;
  carriers: string[];
  restrictions: string[];
}

export interface ReturnPolicyResult {
  return_window_days: number | null;
  refund_type: "full" | "store_credit" | "exchange_only" | null;
  conditions_required: string[];
  return_shipping_paid_by: "customer" | "seller" | null;
  restocking_fee_percent: number | null;
  non_returnable_items: string[];
  applicable_country_iso: string | null;
}

export interface CheckoutProvider {
  createCart(merchantDomain: string, lineItems: CartLineInput[], discountCodes?: string[]): Promise<CartResponse>;
  completeCheckoutWithToken(merchantDomain: string, input: {
    checkoutId: string;
    paymentToken: string;
    idempotencyKey?: string;
  }): Promise<{
    orderId: string;
    orderName: string;
    status: "success" | "failed" | "pending";
    statusPageUrl: string;
    totals: {
      subtotal: { amount: string; currencyCode: string };
      tax: { amount: string; currencyCode: string } | null;
      total: { amount: string; currencyCode: string };
    };
    transactionId?: string;
    errorMessage?: string;
  }>;
}

export type MissingDataValue = "MISSING_DATA";

// ─── Helper Functions ────────────────────────────────────────────────────

export function sanitizeErrorDetails(message: string): string {
  if (process.env.NODE_ENV === "production") {
    return "An internal error occurred";
  }
  return message;
}

export function isMissingData(value: unknown): value is MissingDataValue {
  return value === "MISSING_DATA";
}

export function truncate(str: string, maxLength: number): string {
  if (str.length <= maxLength) return str;
  return str.slice(0, maxLength - 3) + "...";
}

export function extractPriceValue(priceStr: string): number {
  const cleaned = priceStr.replace(/[^0-9.]/g, "");
  const parsed = parseFloat(cleaned);
  return isNaN(parsed) ? 0 : parsed;
}

export function appendUtmParams(url: string): string {
  try {
    const urlObj = new URL(url);
    for (const [key, value] of Object.entries(UTM_PARAMS)) {
      urlObj.searchParams.set(key, value);
    }
    return urlObj.toString();
  } catch {
    const separator = url.includes("?") ? "&" : "?";
    const utmString = Object.entries(UTM_PARAMS)
      .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
      .join("&");
    return `${url}${separator}${utmString}`;
  }
}

export function mapRefundType(
  refundType: ReturnPolicy["refundType"]
): UCPMerchantReturnPolicy["refundType"] | undefined {
  if (isMissingData(refundType)) return undefined;
  switch (refundType) {
    case "full":
      return "FullRefund";
    case "store_credit":
      return "StoreCreditRefund";
    case "exchange_only":
      return "ExchangeOnly";
    default:
      return undefined;
  }
}

export function mapReturnPolicyToUCP(
  returnPolicy: ReturnPolicy
): UCPMerchantReturnPolicy | undefined {
  const mapped: UCPMerchantReturnPolicy = {};

  if (!isMissingData(returnPolicy.returnWindowDays)) {
    mapped.returnPolicyCategory = "MerchantReturnFiniteReturnWindow";
    mapped.merchantReturnDays = returnPolicy.returnWindowDays;
  }

  const refundType = mapRefundType(returnPolicy.refundType);
  if (refundType) {
    mapped.refundType = refundType;
  }

  if (!isMissingData(returnPolicy.returnShippingPaidBy)) {
    mapped.returnFees =
      returnPolicy.returnShippingPaidBy === "seller"
        ? "FreeReturn"
        : "ReturnShippingFees";
  }

  if (
    !isMissingData(returnPolicy.restockingFeePercent) &&
    returnPolicy.restockingFeePercent > 0
  ) {
    mapped.returnFees = "RestockingFee";
  }

  if (!isMissingData(returnPolicy.applicableCountryIso)) {
    mapped.applicableCountry = returnPolicy.applicableCountryIso;
  }

  if (Object.keys(mapped).length === 0) {
    return undefined;
  }

  return mapped;
}

export function mapSemanticOutputToUCP(
  output: SemanticEngineOutput,
  productId: string,
  productUrl: string,
  currency: string,
  rawPrice: string,
  barcode?: string | null
): UCPCatalogItem {
  const item: UCPCatalogItem = {
    item_id: truncate(productId, MAX_ITEM_ID_LENGTH),
    title: truncate(output.agenticDescription.facts.split(".")[0] || "Product", MAX_TITLE_LENGTH),
    description: output.agenticDescription.fullDescription,
    url: appendUtmParams(productUrl),
    price: {
      value: extractPriceValue(rawPrice),
      priceCurrency: currency,
    },
  };

  if (barcode) {
    item.gtin = barcode;
  }

  const returnPolicyUCP = mapReturnPolicyToUCP(output.returnPolicy);
  if (returnPolicyUCP) {
    item.hasMerchantReturnPolicy = returnPolicyUCP;
  }

  if (!isMissingData(output.productFacts.materials)) {
    item.material = output.productFacts.materials;
  }

  const dims = output.productFacts.dimensions;
  const hasDimensions =
    !isMissingData(dims.length) ||
    !isMissingData(dims.width) ||
    !isMissingData(dims.height);

  if (hasDimensions) {
    item.productDimensions = {};
    if (!isMissingData(dims.length)) {
      item.productDimensions.length = dims.length;
    }
    if (!isMissingData(dims.width)) {
      item.productDimensions.width = dims.width;
    }
    if (!isMissingData(dims.height)) {
      item.productDimensions.height = dims.height;
    }
  }

  if (!isMissingData(output.productFacts.weight)) {
    if (!item.productDimensions) {
      item.productDimensions = {};
    }
    item.productDimensions.weight = `${output.productFacts.weight.value} ${output.productFacts.weight.unit}`;
  }

  return item;
}
