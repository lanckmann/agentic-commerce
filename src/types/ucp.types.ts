export interface UCPPrice {
  value: number;
  priceCurrency: string;
}

export interface UCPMerchantReturnPolicy {
  returnPolicyCategory?: "MerchantReturnFiniteReturnWindow" | "MerchantReturnNotPermitted" | "MerchantReturnUnlimitedWindow";
  merchantReturnDays?: number;
  returnMethod?: "ReturnByMail" | "ReturnInStore" | "ReturnAtKiosk";
  returnFees?: "FreeReturn" | "RestockingFee" | "ReturnShippingFees";
  applicableCountry?: string;
  refundType?: "FullRefund" | "StoreCreditRefund" | "ExchangeOnly";
}

export interface UCPCatalogItem {
  item_id: string;
  title: string;
  description: string;
  url: string;
  price: UCPPrice;
  gtin?: string;
  image_url?: string;
  brand?: string;
  category?: string;
  availability?: "InStock" | "OutOfStock" | "PreOrder" | "BackOrder";
  hasMerchantReturnPolicy?: UCPMerchantReturnPolicy;
  productDimensions?: {
    length?: string;
    width?: string;
    height?: string;
    weight?: string;
  };
  material?: string[];
}

export interface UCPRecommendationReason {
  item_id: string;
  reason: string;
  humanReadable: string;
}

export interface UCPRecommendationMetrics {
  applied: boolean;
  ndcg10: number;
  diversity: number;
  coverage: number;
  explorationCount: number;
  coldStartPhase?: "full_cold_start" | "transitioning" | "data_driven";
  recommendation_reasons?: UCPRecommendationReason[];
}

export interface UCPSearchResponse {
  items: UCPCatalogItem[];
  total_count: number;
  query: string;
  metadata: {
    source: string;
    timestamp: string;
    attribution: {
      utm_source: string;
      utm_medium: string;
      utm_campaign: string;
    };
    recommendation?: UCPRecommendationMetrics;
  };
}

export interface SearchCatalogParams {
  query: string;
  max_results?: number;
  price_min?: number;
  price_max?: number;
  currency?: string;
}

export interface UCPCheckoutLineItem {
  item_id: string;
  name: string;
  quantity: number;
  unit_price: UCPPrice;
  total_price: UCPPrice;
}

export interface UCPFulfillmentDetails {
  shipping_method?: string;
  shipping_cost?: UCPPrice;
  estimated_delivery?: string;
}

export interface UCPCheckoutTotals {
  subtotal: UCPPrice;
  tax: UCPPrice | null;
  shipping: UCPPrice | null;
  total: UCPPrice;
}

export interface UCPLink {
  type: string;
  url: string;
}

export interface UCPPaymentResult {
  status: "success" | "failed" | "pending" | "requires_action";
  transaction_id?: string;
  error_code?: string;
  error_message?: string;
  requires_action_url?: string;
}

export interface UCPCompletedCheckout {
  checkout_id: string;
  order_id: string;
  status: "completed" | "failed" | "pending";
  payment: UCPPaymentResult;
  totals: UCPCheckoutTotals;
  order_confirmation_url?: string;
  metadata: {
    source: string;
    timestamp: string;
    idempotency_key?: string;
  };
}

export interface UCPCheckoutSession {
  session_id: string;
  status: "created" | "pending" | "completed" | "expired" | "failed";
  checkout_url: string;
  line_items: UCPCheckoutLineItem[];
  totals: UCPCheckoutTotals;
  links: UCPLink[];
  fulfillment?: UCPFulfillmentDetails;
  expires_at?: string;
  metadata: {
    source: string;
    timestamp: string;
    attribution: {
      utm_source: string;
      utm_medium: string;
      utm_campaign: string;
    };
  };
}
