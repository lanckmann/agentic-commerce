/**
 * Shopify Client Module
 * Single Responsibility: Core GraphQL client for Shopify Admin and Storefront APIs
 */

import {
  ShopifyConfig,
  Product,
  ProductVariant,
  Metafield,
  GraphQLResponse,
  RateLimitInfo,
  RawVariantNode,
  ProductsQueryResponse,
  ProductVariantsQueryResponse,
  SingleProductQueryResponse,
  CartLineInput,
  CartResponse,
  CartCreateResponse,
  CheckoutCompleteInput,
  MetafieldInput,
  MetafieldsSetResponse,
} from "../types/shopify.types.js";
import { logger } from "../utils/logger.js";
import { withSpan } from "../lib/telemetry.js";
import { ShopifyApiError, RateLimitError, ValidationError } from "../errors/index.js";
import { idempotencyStore } from "../cache/redisClient.js";
import {
  CircuitBreaker,
  CircuitOpenError,
  SHOPIFY_CB_CONFIG,
} from "../lib/circuitBreaker.js";
import {
  DEFAULT_API_VERSION,
  MAX_RETRIES,
  INITIAL_RETRY_DELAY_MS,
  VARIANTS_PER_PAGE,
  PRODUCTS_PER_PAGE,
} from "./types.js";
import {
  PRODUCTS_QUERY,
  PRODUCT_VARIANTS_QUERY,
  SINGLE_PRODUCT_QUERY,
  CUSTOMER_QUERY,
  RECENT_ORDERS_QUERY,
  ACTIVE_SUBSCRIPTION_QUERY,
} from "./queries.js";
import {
  CART_CREATE_MUTATION,
  DRAFT_ORDER_COMPLETE_MUTATION,
  METAFIELDS_SET_MUTATION,
} from "./mutations.js";

/**
 * Custom error class for Shopify HTTP errors.
 */
export class ShopifyHttpError extends ShopifyApiError {
  constructor(
    public readonly statusCode: number,
    message: string
  ) {
    super(message, { originalStatus: statusCode });
    this.name = "ShopifyHttpError";
  }
}

/**
 * Specific error for 401 Unauthorized — signals that the access token
 * is expired or invalid and needs to be refreshed.
 */
export class ShopifyAuthError extends ShopifyHttpError {
  constructor(message: string) {
    super(401, message);
    this.name = "ShopifyAuthError";
  }
}

/**
 * Predicate for circuit breaker: only count 5xx and network errors as failures.
 */
function shopifyShouldTrip(error: unknown): boolean {
  if (error instanceof ShopifyHttpError) {
    return error.statusCode >= 500;
  }
  if (error instanceof Error) {
    return (
      error.message.includes("ECONNRESET") ||
      error.message.includes("ETIMEDOUT") ||
      error.message.includes("fetch failed") ||
      error.message.includes("Max retries")
    );
  }
  return true;
}

export class ShopifyClient {
  private readonly storeDomain: string;
  private readonly accessToken: string;
  private readonly storefrontAccessToken: string;
  private readonly apiVersion: string;
  private readonly graphqlUrl: string;
  private readonly storefrontGraphqlUrl: string;
  private rateLimitInfo: RateLimitInfo | null = null;

  private readonly adminCircuitBreaker: CircuitBreaker;
  private readonly storefrontCircuitBreaker: CircuitBreaker;

  constructor(config: ShopifyConfig, circuitBreaker?: CircuitBreaker) {
    this.storeDomain = config.storeDomain.replace(/^https?:\/\//, "");
    this.accessToken = config.accessToken;
    this.storefrontAccessToken = config.storefrontAccessToken;
    this.apiVersion = config.apiVersion ?? DEFAULT_API_VERSION;
    this.graphqlUrl = `https://${this.storeDomain}/admin/api/${this.apiVersion}/graphql.json`;
    this.storefrontGraphqlUrl = `https://${this.storeDomain}/api/${this.apiVersion}/graphql.json`;

    const cbConfig = { ...SHOPIFY_CB_CONFIG, shouldTrip: shopifyShouldTrip };
    this.adminCircuitBreaker = circuitBreaker ?? new CircuitBreaker(cbConfig);
    this.storefrontCircuitBreaker = circuitBreaker
      ? circuitBreaker
      : new CircuitBreaker(cbConfig);
  }

  getCircuitBreakerMetrics() {
    return {
      admin: this.adminCircuitBreaker.getMetrics(),
      storefront: this.storefrontCircuitBreaker.getMetrics(),
    };
  }

  private async executeStorefrontGraphQL<T>(
    query: string,
    variables: Record<string, unknown> = {},
    retryCount = 0
  ): Promise<GraphQLResponse<T>> {
    return withSpan("shopify.storefront.graphql", () => this.storefrontCircuitBreaker.execute(async () => {
      try {
        const response = await fetch(this.storefrontGraphqlUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Shopify-Storefront-Access-Token": this.storefrontAccessToken,
          },
          body: JSON.stringify({ query, variables }),
        });

        if (response.status === 429 || response.status === 503) {
          if (retryCount >= MAX_RETRIES) {
            throw new ShopifyHttpError(
              response.status,
              `Max retries (${MAX_RETRIES}) exceeded for Storefront API request (HTTP ${response.status})`
            );
          }
          const delay = INITIAL_RETRY_DELAY_MS * Math.pow(2, retryCount);
          await this.sleep(delay);
          return this.executeStorefrontGraphQL<T>(query, variables, retryCount + 1);
        }

        if (!response.ok) {
          throw new ShopifyHttpError(
            response.status,
            `Storefront API HTTP ${response.status}: ${response.statusText}`
          );
        }

        const result = (await response.json()) as GraphQLResponse<T>;

        if (result.errors?.length) {
          logger.error({ errors: result.errors }, "Storefront GraphQL Errors");
        }

        return result;
      } catch (error) {
        if (error instanceof CircuitOpenError || error instanceof ShopifyHttpError) {
          throw error;
        }
        if (
          retryCount < MAX_RETRIES &&
          error instanceof Error &&
          (error.message.includes("ECONNRESET") ||
            error.message.includes("ETIMEDOUT") ||
            error.message.includes("fetch failed"))
        ) {
          const delay = INITIAL_RETRY_DELAY_MS * Math.pow(2, retryCount);
          await this.sleep(delay);
          return this.executeStorefrontGraphQL<T>(query, variables, retryCount + 1);
        }
        throw error;
      }
    }), { 'shopify.api': 'storefront', 'shopify.retry': retryCount });
  }

  private async executeGraphQL<T>(
    query: string,
    variables: Record<string, unknown> = {},
    retryCount = 0
  ): Promise<GraphQLResponse<T>> {
    return withSpan("shopify.admin.graphql", () => this.adminCircuitBreaker.execute(async () => {
      try {
        const response = await fetch(this.graphqlUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Shopify-Access-Token": this.accessToken,
          },
          body: JSON.stringify({ query, variables }),
        });

        if (response.status === 401 || response.status === 403) {
          throw new ShopifyAuthError(
            `Shopify Admin API authentication failed (HTTP ${response.status}). ` +
            `Access token may be expired or revoked.`
          );
        }

        if (response.status === 429 || response.status === 503) {
          return this.handleRateLimitRetry<T>(query, variables, retryCount);
        }

        if (!response.ok) {
          throw new ShopifyHttpError(
            response.status,
            `HTTP ${response.status}: ${response.statusText}`
          );
        }

        const result = (await response.json()) as GraphQLResponse<T>;

        if (result.extensions?.cost?.throttleStatus) {
          this.rateLimitInfo = result.extensions.cost.throttleStatus;
        }

        if (result.errors?.length) {
          const throttledError = result.errors.find(
            (e) =>
              e.message.toLowerCase().includes("throttled") ||
              e.extensions?.code === "THROTTLED"
          );

          if (throttledError) {
            return this.handleRateLimitRetry<T>(query, variables, retryCount);
          }

          logger.error({ errors: result.errors }, "GraphQL Errors");
        }

        return result;
      } catch (error) {
        if (error instanceof CircuitOpenError || error instanceof ShopifyHttpError) {
          throw error;
        }
        if (
          retryCount < MAX_RETRIES &&
          error instanceof Error &&
          (error.message.includes("ECONNRESET") ||
            error.message.includes("ETIMEDOUT") ||
            error.message.includes("fetch failed"))
        ) {
          return this.handleRateLimitRetry<T>(query, variables, retryCount);
        }
        throw error;
      }
    }), { 'shopify.api': 'admin', 'shopify.retry': retryCount });
  }

  private async handleRateLimitRetry<T>(
    query: string,
    variables: Record<string, unknown>,
    retryCount: number
  ): Promise<GraphQLResponse<T>> {
    if (retryCount >= MAX_RETRIES) {
      throw new RateLimitError(
        `Max retries (${MAX_RETRIES}) exceeded for GraphQL request`,
        INITIAL_RETRY_DELAY_MS * Math.pow(2, MAX_RETRIES)
      );
    }

    const delay = this.calculateRetryDelay(retryCount);
    logger.warn({ delay, attempt: retryCount + 1, maxRetries: MAX_RETRIES }, "Rate limited, retrying");

    await this.sleep(delay);
    return this.executeGraphQL<T>(query, variables, retryCount + 1);
  }

  private calculateRetryDelay(retryCount: number): number {
    const baseDelay = INITIAL_RETRY_DELAY_MS * Math.pow(2, retryCount);
    const jitter = Math.random() * 500;

    if (this.rateLimitInfo && this.rateLimitInfo.currentlyAvailable < 100) {
      const deficit = 100 - this.rateLimitInfo.currentlyAvailable;
      const restoreTime = (deficit / this.rateLimitInfo.restoreRate) * 1000;
      return Math.max(baseDelay, restoreTime) + jitter;
    }

    return baseDelay + jitter;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private parseMetafields(
    rawMetafields: unknown
  ): Metafield[] {
    if (!rawMetafields || typeof rawMetafields !== "object") {
      return [];
    }

    // Handle connection format: { edges: [{ node: Metafield }] }
    const conn = rawMetafields as { edges?: Array<{ node: Metafield }> };
    if (conn.edges && Array.isArray(conn.edges)) {
      return conn.edges
        .map((edge) => edge.node)
        .filter(
          (mf): mf is Metafield =>
            mf !== null &&
            typeof mf === "object" &&
            typeof mf.id === "string" &&
            typeof mf.namespace === "string" &&
            typeof mf.key === "string" &&
            mf.value !== undefined
        );
    }

    // Legacy flat array format
    if (Array.isArray(rawMetafields)) {
      return (rawMetafields as Array<Metafield | null>).filter(
        (mf): mf is Metafield =>
          mf !== null &&
          typeof mf === "object" &&
          typeof mf.id === "string" &&
          typeof mf.namespace === "string" &&
          typeof mf.key === "string" &&
          mf.value !== undefined
      );
    }

    return [];
  }

  private parseVariant(rawVariant: RawVariantNode): ProductVariant {
    return {
      id: rawVariant.id,
      title: rawVariant.title,
      price: rawVariant.price,
      sku: rawVariant.sku,
      barcode: rawVariant.barcode,
      inventoryQuantity: rawVariant.inventoryQuantity,
      metafields: this.parseMetafields(rawVariant.metafields),
    };
  }

  private async fetchRemainingVariants(
    productId: string,
    initialCursor: string
  ): Promise<ProductVariant[]> {
    const allVariants: ProductVariant[] = [];
    let cursor: string | null = initialCursor;
    let hasMore = true;

    while (hasMore && allVariants.length < 2048) {
      const response: GraphQLResponse<ProductVariantsQueryResponse> =
        await this.executeGraphQL<ProductVariantsQueryResponse>(
          PRODUCT_VARIANTS_QUERY,
          {
            productId,
            first: VARIANTS_PER_PAGE,
            after: cursor,
          }
        );

      const variantsData = response.data?.product?.variants;
      if (!variantsData?.edges) break;

      for (const edge of variantsData.edges) {
        allVariants.push(this.parseVariant(edge.node));
      }

      hasMore = variantsData.pageInfo.hasNextPage;
      cursor = variantsData.pageInfo.endCursor;
    }

    return allVariants;
  }

  async fetchProducts(options?: { maxProducts?: number }): Promise<Product[]> {
    const allProducts: Product[] = [];
    let cursor: string | null = null;
    let hasMore = true;
    const maxProducts = options?.maxProducts ?? Infinity;

    while (hasMore && allProducts.length < maxProducts) {
      const response: GraphQLResponse<ProductsQueryResponse> =
        await this.executeGraphQL<ProductsQueryResponse>(PRODUCTS_QUERY, {
          first: Math.min(PRODUCTS_PER_PAGE, maxProducts - allProducts.length),
          after: cursor,
        });

      if (response.errors?.length && !response.data) {
        throw new ShopifyApiError(
          `GraphQL query failed: ${response.errors.map((e: { message: string }) => e.message).join(", ")}`,
          { query: "products" }
        );
      }

      const productsData = response.data?.products;
      if (!productsData?.edges) break;

      for (const edge of productsData.edges) {
        const node = edge.node;
        const initialVariants: ProductVariant[] = [];

        for (const variantEdge of node.variants.edges) {
          initialVariants.push(this.parseVariant(variantEdge.node));
        }

        let allVariants = initialVariants;

        if (node.variants.pageInfo.hasNextPage && node.variants.pageInfo.endCursor) {
          const remainingVariants = await this.fetchRemainingVariants(
            node.id,
            node.variants.pageInfo.endCursor
          );
          allVariants = [...initialVariants, ...remainingVariants];
        }

        const product: Product = {
          id: node.id,
          title: node.title,
          description: node.description ?? "",
          descriptionHtml: node.descriptionHtml ?? "",
          handle: node.handle,
          productType: node.productType ?? "",
          vendor: node.vendor ?? "",
          tags: node.tags ?? [],
          metafields: this.parseMetafields(node.metafields),
          variants: allVariants,
        };

        allProducts.push(product);

        if (allProducts.length >= maxProducts) break;
      }

      hasMore = productsData.pageInfo.hasNextPage;
      cursor = productsData.pageInfo.endCursor;
    }

    return allProducts;
  }

  async fetchSingleProduct(productId: string): Promise<Product | null> {
    const response: GraphQLResponse<SingleProductQueryResponse> =
      await this.executeGraphQL<SingleProductQueryResponse>(SINGLE_PRODUCT_QUERY, {
        id: productId,
      });

    const node = response.data?.product;
    if (!node) return null;

    const initialVariants: ProductVariant[] = [];
    for (const variantEdge of node.variants.edges) {
      initialVariants.push(this.parseVariant(variantEdge.node));
    }

    let allVariants = initialVariants;

    if (node.variants.pageInfo.hasNextPage && node.variants.pageInfo.endCursor) {
      const remainingVariants = await this.fetchRemainingVariants(
        node.id,
        node.variants.pageInfo.endCursor
      );
      allVariants = [...initialVariants, ...remainingVariants];
    }

    return {
      id: node.id,
      title: node.title,
      description: node.description ?? "",
      descriptionHtml: node.descriptionHtml ?? "",
      handle: node.handle,
      productType: node.productType ?? "",
      vendor: node.vendor ?? "",
      tags: node.tags ?? [],
      metafields: this.parseMetafields(node.metafields),
      variants: allVariants,
    };
  }

  getRateLimitInfo(): RateLimitInfo | null {
    return this.rateLimitInfo;
  }

  async createCart(
    lineItems: CartLineInput[],
    discountCodes?: string[]
  ): Promise<CartResponse> {
    const cartInput: {
      lines: Array<{ merchandiseId: string; quantity: number; sellingPlanId?: string }>;
      discountCodes?: string[];
    } = {
      lines: lineItems.map((item) => {
        const line: { merchandiseId: string; quantity: number; sellingPlanId?: string } = {
          merchandiseId: item.merchandiseId,
          quantity: item.quantity,
        };
        if (item.sellingPlanId) {
          line.sellingPlanId = item.sellingPlanId;
        }
        return line;
      }),
    };

    if (discountCodes && discountCodes.length > 0) {
      cartInput.discountCodes = discountCodes;
    }

    const response = await this.executeStorefrontGraphQL<CartCreateResponse>(
      CART_CREATE_MUTATION,
      { input: cartInput }
    );

    if (response.errors?.length) {
      throw new ShopifyApiError(
        `Cart creation failed (Storefront API): ${response.errors.map((e) => e.message).join(", ")}`,
        { query: "cartCreate" }
      );
    }

    const cartData = response.data?.cartCreate;

    if (cartData?.userErrors?.length) {
      throw new ValidationError(
        `Cart user errors: ${cartData.userErrors.map((e) => e.message).join(", ")}`,
        { query: "cartCreate", userErrors: cartData.userErrors }
      );
    }

    if (!cartData?.cart) {
      throw new ShopifyApiError("Cart creation returned no cart data", { query: "cartCreate" });
    }

    return cartData.cart;
  }

  async completeCheckoutWithToken(
    input: CheckoutCompleteInput
  ): Promise<{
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
  }> {
    // Check idempotency
    const cachedResult = await idempotencyStore.get(input.idempotencyKey);
    if (cachedResult) {
      if (cachedResult.status === "processing" as string) {
        logger.warn({ idempotencyKey: input.idempotencyKey }, "[AP2] Concurrent request detected");
        return {
          orderId: "",
          orderName: "",
          status: "failed",
          statusPageUrl: "",
          totals: {
            subtotal: { amount: "0", currencyCode: "USD" },
            tax: null,
            total: { amount: "0", currencyCode: "USD" },
          },
          errorMessage: "This checkout is already being processed. Please retry with the same idempotency key in a few seconds.",
        };
      }
      logger.info({ idempotencyKey: input.idempotencyKey }, "[AP2] Returning cached result");
      return {
        orderId: cachedResult.orderId,
        orderName: cachedResult.orderName,
        status: cachedResult.status,
        statusPageUrl: cachedResult.statusPageUrl,
        totals: cachedResult.totals,
        transactionId: cachedResult.transactionId,
        errorMessage: cachedResult.errorMessage,
      };
    }

    // Claim idempotency key
    const PROCESSING_TTL = 300;
    const claimed = await idempotencyStore.setNX(input.idempotencyKey, {
      orderId: "",
      orderName: "",
      status: "pending",
      statusPageUrl: "",
      totals: {
        subtotal: { amount: "0", currencyCode: "USD" },
        tax: null,
        total: { amount: "0", currencyCode: "USD" },
      },
      processedAt: "",
    }, PROCESSING_TTL);

    if (!claimed) {
      logger.warn({ idempotencyKey: input.idempotencyKey }, "[AP2] Idempotency key claim race lost");
      return {
        orderId: "",
        orderName: "",
        status: "failed",
        statusPageUrl: "",
        totals: {
          subtotal: { amount: "0", currencyCode: "USD" },
          tax: null,
          total: { amount: "0", currencyCode: "USD" },
        },
        errorMessage: "Duplicate checkout request detected. Please retry with the same idempotency key shortly.",
      };
    }

    const draftOrderId = input.checkoutId.startsWith("gid://")
      ? input.checkoutId
      : `gid://shopify/DraftOrder/${input.checkoutId}`;

    try {
      const completeResponse = await this.executeGraphQL<{
        draftOrderComplete: {
          draftOrder: {
            id: string;
            order: {
              id: string;
              name: string;
              statusPageUrl: string;
              totalPriceSet: { shopMoney: { amount: string; currencyCode: string } };
              subtotalPriceSet: { shopMoney: { amount: string; currencyCode: string } };
              totalTaxSet: { shopMoney: { amount: string; currencyCode: string } } | null;
            } | null;
          } | null;
          userErrors: Array<{ field: string[]; message: string }>;
        };
      }>(DRAFT_ORDER_COMPLETE_MUTATION, {
        id: draftOrderId,
        paymentPending: true,
      });

      if (completeResponse.errors?.length) {
        throw new ShopifyApiError(
          `Draft order completion failed: ${completeResponse.errors.map((e) => e.message).join(", ")}`,
          { query: "draftOrderComplete" }
        );
      }

      const draftOrderData = completeResponse.data?.draftOrderComplete;

      if (draftOrderData?.userErrors?.length) {
        const userErrorMsg = draftOrderData.userErrors.map((e) => e.message).join(", ");
        logger.error({ draftOrderId, userErrors: userErrorMsg }, "[AP2] Draft order completion failed");

        return {
          orderId: "",
          orderName: "",
          status: "failed",
          statusPageUrl: "",
          totals: {
            subtotal: { amount: "0", currencyCode: "USD" },
            tax: null,
            total: { amount: "0", currencyCode: "USD" },
          },
          errorMessage: `Order creation failed: ${userErrorMsg}`,
        };
      }

      const order = draftOrderData?.draftOrder?.order;

      if (!order) {
        throw new ShopifyApiError("Draft order completion returned no order data", { query: "draftOrderComplete" });
      }

      const successResult = {
        orderId: order.id,
        orderName: order.name,
        status: "pending" as const,
        statusPageUrl: order.statusPageUrl,
        totals: {
          subtotal: {
            amount: order.subtotalPriceSet.shopMoney.amount,
            currencyCode: order.subtotalPriceSet.shopMoney.currencyCode,
          },
          tax: order.totalTaxSet
            ? {
                amount: order.totalTaxSet.shopMoney.amount,
                currencyCode: order.totalTaxSet.shopMoney.currencyCode,
              }
            : null,
          total: {
            amount: order.totalPriceSet.shopMoney.amount,
            currencyCode: order.totalPriceSet.shopMoney.currencyCode,
          },
        },
        transactionId: `ap2_${Date.now()}`,
      };

      await idempotencyStore.set(input.idempotencyKey, {
        ...successResult,
        processedAt: new Date().toISOString(),
      });
      logger.info({ idempotencyKey: input.idempotencyKey }, "[AP2] Stored payment result for idempotency");

      return successResult;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      logger.error({ draftOrderId, error: errorMessage }, "[AP2] Checkout completion failed");

      await idempotencyStore.delete(input.idempotencyKey);

      return {
        orderId: "",
        orderName: "",
        status: "failed",
        statusPageUrl: "",
        totals: {
          subtotal: { amount: "0", currencyCode: "USD" },
          tax: null,
          total: { amount: "0", currencyCode: "USD" },
        },
        errorMessage,
      };
    }
  }

  async getCustomerById(customerId: string): Promise<{
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
  } | null> {
    const gid = customerId.startsWith("gid://")
      ? customerId
      : `gid://shopify/Customer/${customerId}`;

    const response = await this.executeGraphQL<{
      customer: {
        id: string;
        email: string;
        firstName: string | null;
        lastName: string | null;
      } | null;
    }>(CUSTOMER_QUERY, { id: gid });

    if (response.errors?.length) {
      logger.error({ errors: response.errors, customerId }, "[ShopifyClient] Failed to fetch customer");
      return null;
    }

    return response.data?.customer || null;
  }

  async getRecentOrders(limit: number = 100): Promise<Array<{
    id: string;
    name: string;
    createdAt: string;
    totalPriceSet: { shopMoney: { amount: string; currencyCode: string } };
    customAttributes: Array<{ key: string; value: string }>;
    displayFinancialStatus: string;
  }>> {
    const response = await this.executeGraphQL<{
      orders: {
        nodes: Array<{
          id: string;
          name: string;
          createdAt: string;
          displayFinancialStatus: string;
          totalPriceSet: { shopMoney: { amount: string; currencyCode: string } };
          customAttributes: Array<{ key: string; value: string }>;
        }>;
      };
    }>(RECENT_ORDERS_QUERY, { first: limit });

    if (response.errors?.length) {
      logger.error({ errors: response.errors }, "[ShopifyClient] Failed to fetch recent orders");
      return [];
    }

    return response.data?.orders?.nodes || [];
  }

  async writeProductMetafields(
    metafields: MetafieldInput[]
  ): Promise<{ success: boolean; setMetafields: Array<{ id: string; namespace: string; key: string }>; errors: string[] }> {
    if (metafields.length === 0) {
      return { success: true, setMetafields: [], errors: [] };
    }

    const response = await this.executeGraphQL<MetafieldsSetResponse>(
      METAFIELDS_SET_MUTATION,
      { metafields }
    );

    if (response.errors?.length) {
      const messages = response.errors.map((e) => e.message);
      logger.error({ errors: messages }, "[ShopifyClient] metafieldsSet GraphQL errors");
      return { success: false, setMetafields: [], errors: messages };
    }

    const result = response.data?.metafieldsSet;

    if (result?.userErrors?.length) {
      const messages = result.userErrors.map((e) => e.message);
      logger.error({ userErrors: messages }, "[ShopifyClient] metafieldsSet user errors");
      return { success: false, setMetafields: [], errors: messages };
    }

    const written = result?.metafields ?? [];
    logger.info(
      { count: written.length, productId: metafields[0]?.ownerId },
      "[ShopifyClient] Metafields written successfully"
    );
    return { success: true, setMetafields: written, errors: [] };
  }

  async getActiveSubscription(): Promise<{
    name: string;
    status: string;
    lineItems: Array<{
      plan: { pricingDetails: { price: { amount: string; currencyCode: string } } };
    }>;
  } | null> {
    try {
      const response = await this.executeGraphQL<{
        currentAppInstallation: {
          activeSubscriptions: Array<{
            id: string;
            name: string;
            status: string;
            lineItems: Array<{
              plan: { pricingDetails: { price: { amount: string; currencyCode: string } } };
            }>;
          }>;
        };
      }>(ACTIVE_SUBSCRIPTION_QUERY, {});

      if (response.errors?.length) {
        logger.error({ errors: response.errors }, "[ShopifyClient] Failed to fetch active subscription");
        return null;
      }

      const subscriptions = response.data?.currentAppInstallation?.activeSubscriptions || [];
      const active = subscriptions.find((s) => s.status === "ACTIVE");

      if (!active) {
        logger.debug("[ShopifyClient] No active subscription found — merchant is on Free plan");
        return null;
      }

      logger.debug({ name: active.name, status: active.status }, "[ShopifyClient] Active subscription found");
      return active;
    } catch (error) {
      logger.error({ error: String(error) }, "[ShopifyClient] Error fetching subscription");
      return null;
    }
  }
}

export function createShopifyClient(
  config: ShopifyConfig,
  circuitBreaker?: CircuitBreaker
): ShopifyClient {
  return new ShopifyClient(config, circuitBreaker);
}
