export interface ShopifyConfig {
  storeDomain: string;
  accessToken: string;
  storefrontAccessToken: string;
  apiVersion?: string;
}

export interface Metafield {
  id: string;
  namespace: string;
  key: string;
  value: string;
  type: string;
}

export interface ProductVariant {
  id: string;
  title: string;
  price: string;
  sku: string | null;
  barcode: string | null;
  inventoryQuantity: number | null;
  metafields: Metafield[];
}

export interface Product {
  id: string;
  title: string;
  descriptionHtml: string;
  description: string;
  handle: string;
  productType: string;
  vendor: string;
  tags: string[];
  variants: ProductVariant[];
  metafields: Metafield[];
}

export interface PageInfo {
  hasNextPage: boolean;
  endCursor: string | null;
}

export interface ProductsResponse {
  products: Product[];
  pageInfo: PageInfo;
}

export interface GraphQLResponse<T> {
  data?: T;
  errors?: GraphQLError[];
  extensions?: {
    cost: {
      requestedQueryCost: number;
      actualQueryCost: number;
      throttleStatus: {
        maximumAvailable: number;
        currentlyAvailable: number;
        restoreRate: number;
      };
    };
  };
}

export interface GraphQLError {
  message: string;
  locations?: { line: number; column: number }[];
  path?: string[];
  extensions?: Record<string, unknown>;
}

export interface RateLimitInfo {
  maximumAvailable: number;
  currentlyAvailable: number;
  restoreRate: number;
}

export interface RawVariantNode {
  id: string;
  title: string;
  price: string;
  sku: string | null;
  barcode: string | null;
  inventoryQuantity: number | null;
  metafields: Array<Metafield | null>;
}

export interface RawProductNode {
  id: string;
  title: string;
  description: string;
  descriptionHtml: string;
  handle: string;
  productType?: string;
  vendor?: string;
  tags?: string[];
  metafields: Array<Metafield | null>;
  variants: {
    pageInfo: PageInfo;
    edges: Array<{ node: RawVariantNode }>;
  };
}

export interface ProductsQueryResponse {
  products: {
    pageInfo: PageInfo;
    edges: Array<{ node: RawProductNode }>;
  };
}

export interface ProductVariantsQueryResponse {
  product: {
    variants: {
      pageInfo: PageInfo;
      edges: Array<{ node: RawVariantNode }>;
    };
  } | null;
}

export interface SingleProductQueryResponse {
  product: RawProductNode | null;
}

export interface CartLineInput {
  merchandiseId: string;
  quantity: number;
  sellingPlanId?: string;
}

export interface DiscountAllocation {
  discountedAmount: {
    amount: string;
    currencyCode: string;
  };
}

export interface AppliedDiscountCode {
  code: string;
  applicable: boolean;
}

export interface CartLine {
  id: string;
  quantity: number;
  merchandise: {
    id: string;
    title: string;
    product: {
      title: string;
    };
  };
  cost: {
    amountPerQuantity: { amount: string; currencyCode: string };
    totalAmount: { amount: string; currencyCode: string };
  };
  discountAllocations?: DiscountAllocation[];
}

export interface CartCost {
  subtotalAmount: { amount: string; currencyCode: string };
  totalAmount: { amount: string; currencyCode: string };
  totalTaxAmount: { amount: string; currencyCode: string } | null;
}

export interface CartResponse {
  id: string;
  checkoutUrl: string;
  lines: { edges: Array<{ node: CartLine }> };
  cost: CartCost;
  totalQuantity: number;
  discountCodes?: AppliedDiscountCode[];
  discountAllocations?: DiscountAllocation[];
}

export interface CartCreateResponse {
  cartCreate: {
    cart: CartResponse | null;
    userErrors: Array<{
      field: string[];
      message: string;
    }>;
  };
}

export interface CheckoutCompleteInput {
  checkoutId: string;
  paymentToken: string;
  idempotencyKey: string;
}

export interface CheckoutCompleteResponse {
  id: string;
  order: {
    id: string;
    name: string;
    statusUrl: string;
  } | null;
  completedAt: string | null;
  totalPriceV2: {
    amount: string;
    currencyCode: string;
  };
  subtotalPriceV2: {
    amount: string;
    currencyCode: string;
  };
  totalTaxV2: {
    amount: string;
    currencyCode: string;
  } | null;
}

export interface CheckoutCompleteWithTokenizedPaymentResponse {
  checkoutCompleteWithTokenizedPaymentV3: {
    checkout: CheckoutCompleteResponse | null;
    checkoutUserErrors: Array<{
      code: string;
      field: string[];
      message: string;
    }>;
    payment: {
      id: string;
      ready: boolean;
      errorMessage: string | null;
      transaction: {
        statusV2: "SUCCESS" | "FAILURE" | "PENDING" | "ERROR";
        kind: string;
      } | null;
    } | null;
  };
}

export interface DraftOrderCompleteResponse {
  draftOrderComplete: {
    draftOrder: {
      id: string;
      order: {
        id: string;
        name: string;
        statusPageUrl: string;
      } | null;
    } | null;
    userErrors: Array<{
      field: string[];
      message: string;
    }>;
  };
}

export interface MetafieldInput {
  key: string;
  namespace: string;
  ownerId: string;
  type: string;
  value: string;
}

export interface MetafieldsSetResponse {
  metafieldsSet: {
    metafields: Array<{
      id: string;
      namespace: string;
      key: string;
    }> | null;
    userErrors: Array<{
      field: string[];
      message: string;
    }>;
  };
}

export interface OrderMarkAsPaidResponse {
  orderMarkAsPaid: {
    order: {
      id: string;
      name: string;
      displayFinancialStatus: string;
      statusPageUrl: string;
      totalPriceSet: {
        shopMoney: {
          amount: string;
          currencyCode: string;
        };
      };
      subtotalPriceSet: {
        shopMoney: {
          amount: string;
          currencyCode: string;
        };
      };
      totalTaxSet: {
        shopMoney: {
          amount: string;
          currencyCode: string;
        };
      } | null;
    } | null;
    userErrors: Array<{
      field: string[];
      message: string;
    }>;
  };
}
