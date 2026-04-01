export interface SemanticEngineConfig {
  anthropicApiKey: string;
  model?: string;
  maxTokens?: number;
}

export type MissingDataFlag = "MISSING_DATA";

export interface ShippingPolicy {
  freeShippingThreshold: number | MissingDataFlag;
  estimatedDeliveryDays: { min: number; max: number } | MissingDataFlag;
  shippingCost: number | MissingDataFlag;
  internationalAvailable: boolean | MissingDataFlag;
  carriers: string[] | MissingDataFlag;
  restrictions: string[] | MissingDataFlag;
}

export interface ReturnPolicy {
  returnWindowDays: number | MissingDataFlag;
  refundType: "full" | "store_credit" | "exchange_only" | MissingDataFlag;
  conditionsRequired: string[] | MissingDataFlag;
  returnShippingPaidBy: "customer" | "seller" | MissingDataFlag;
  restockingFeePercent: number | MissingDataFlag;
  nonReturnableItems: string[] | MissingDataFlag;
  applicableCountryIso: string | MissingDataFlag;
}

export interface ProductFacts {
  productType: string | MissingDataFlag;
  dimensions: {
    length: string | MissingDataFlag;
    width: string | MissingDataFlag;
    height: string | MissingDataFlag;
    unit: string | MissingDataFlag;
  };
  weight: { value: number; unit: string } | MissingDataFlag;
  materials: string[] | MissingDataFlag;
  quantitativeSpecs: Record<string, string | number>;
}

export interface AgenticDescription {
  facts: string;
  feel: string;
  proof: string;
  fullDescription: string;
}

export interface SemanticEngineOutput {
  originalDescription: string;
  agenticDescription: AgenticDescription;
  productFacts: ProductFacts;
  shippingPolicy: ShippingPolicy;
  returnPolicy: ReturnPolicy;
  warnings: string[];
  processingMetadata: {
    model: string;
    inputTokens: number;
    outputTokens: number;
    processingTimeMs: number;
  };
}

export interface ProductInput {
  title: string;
  description: string;
  descriptionHtml?: string;
  price: string;
  metafields?: Array<{
    namespace: string;
    key: string;
    value: string;
    type: string;
  }>;
  variants?: Array<{
    title: string;
    price: string;
    sku: string | null;
  }>;
}
