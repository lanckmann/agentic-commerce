import { z } from "zod";

export const SearchCatalogInputSchema = z.object({
  merchant_domain: z
    .string()
    .min(1)
    .describe("The Shopify store domain (e.g., mystore.myshopify.com)"),
  query: z
    .string()
    .min(1)
    .describe("Natural language search query for product discovery"),
  max_results: z
    .number()
    .int()
    .min(1)
    .max(50)
    .default(10)
    .describe("Maximum number of results to return (1-50)"),
  price_min: z
    .number()
    .min(0)
    .optional()
    .describe("Minimum price filter"),
  price_max: z
    .number()
    .min(0)
    .optional()
    .describe("Maximum price filter"),
  currency: z
    .string()
    .length(3)
    .default("USD")
    .describe("ISO 4217 currency code (e.g., USD, EUR, GBP)"),
});

export type SearchCatalogInput = z.infer<typeof SearchCatalogInputSchema>;

export const CheckoutLineItemSchema = z.object({
  variant_id: z
    .string()
    .min(1)
    .describe("The Shopify variant ID (e.g., gid://shopify/ProductVariant/12345)"),
  quantity: z
    .number()
    .int()
    .min(1)
    .max(100)
    .describe("Quantity of items to add (1-100)"),
  selling_plan_id: z
    .string()
    .optional()
    .describe("Shopify Selling Plan ID for recurring subscriptions"),
});

export const CreateCheckoutSessionInputSchema = z.object({
  merchant_domain: z
    .string()
    .min(1)
    .describe("The Shopify store domain (e.g., mystore.myshopify.com)"),
  line_items: z
    .array(CheckoutLineItemSchema)
    .min(1)
    .max(50)
    .describe("Array of line items to add to the checkout (1-50 items)"),
  discount_codes: z
    .array(z.string().min(1).max(100))
    .max(10)
    .optional()
    .describe("Optional array of discount/promo codes to apply (max 10 codes)"),
});

export type CreateCheckoutSessionInput = z.infer<typeof CreateCheckoutSessionInputSchema>;

export const PaymentCredentialSchema = z.object({
  token: z
    .string()
    .min(1)
    .max(500)
    .describe("Opaque payment token provided by the AI agent (e.g., Shopify payment token, delegated mandate token). NEVER contains raw card data (PAN, CVV)."),
  token_type: z
    .enum(["shopify_payments", "ap2_mandate", "delegated"])
    .default("ap2_mandate")
    .describe("Type of payment token"),
  mandate_id: z
    .string()
    .optional()
    .describe("Optional mandate identifier for recurring payments"),
});

export const CompleteCheckoutInputSchema = z.object({
  merchant_domain: z
    .string()
    .min(1)
    .describe("The Shopify store domain (e.g., mystore.myshopify.com)"),
  checkout_id: z
    .string()
    .min(1)
    .describe("The checkout/cart session ID returned from create_checkout_session"),
  credential: PaymentCredentialSchema
    .describe("Payment credential containing the opaque token (no raw card data)"),
  idempotency_key: z
    .string()
    .min(1)
    .max(256)
    .describe("Required idempotency key to prevent duplicate charges and replay attacks. Must be a unique string per checkout attempt (e.g., UUID)."),
});

export type PaymentCredential = z.infer<typeof PaymentCredentialSchema>;
export type CompleteCheckoutInput = z.infer<typeof CompleteCheckoutInputSchema>;

export const ListActivePromotionsInputSchema = z.object({
  merchant_domain: z
    .string()
    .min(1)
    .describe("The Shopify store domain (e.g., mystore.myshopify.com)"),
});

export type ListActivePromotionsInput = z.infer<typeof ListActivePromotionsInputSchema>;

// ─── New Tool Schemas ────────────────────────────────────────────────────

export const SearchByIntentInputSchema = z.object({
  merchant_domain: z
    .string()
    .min(1)
    .describe("The Shopify store domain (e.g., mystore.myshopify.com)"),
  intent: z
    .string()
    .min(1)
    .max(500)
    .describe("Natural language description of what the customer is looking for (e.g., 'a gift for my dad who likes hiking')"),
  max_results: z
    .number()
    .int()
    .min(1)
    .max(20)
    .default(5)
    .describe("Maximum number of results to return (1-20)"),
  currency: z
    .string()
    .length(3)
    .default("USD")
    .describe("ISO 4217 currency code (e.g., USD, EUR, GBP)"),
});

export type SearchByIntentInput = z.infer<typeof SearchByIntentInputSchema>;

export const GetProductFactsInputSchema = z.object({
  merchant_domain: z
    .string()
    .min(1)
    .describe("The Shopify store domain (e.g., mystore.myshopify.com)"),
  product_id: z
    .string()
    .min(1)
    .describe("The Shopify product GID (e.g., gid://shopify/Product/12345)"),
});

export type GetProductFactsInput = z.infer<typeof GetProductFactsInputSchema>;

export const GetOrderStatusInputSchema = z.object({
  merchant_domain: z
    .string()
    .min(1)
    .describe("The Shopify store domain (e.g., mystore.myshopify.com)"),
  order_id: z
    .string()
    .min(1)
    .describe("The Shopify order ID or name (e.g., gid://shopify/Order/12345 or #1001)"),
});

export type GetOrderStatusInput = z.infer<typeof GetOrderStatusInputSchema>;

export const ALLOWED_METAFIELD_NAMESPACES = [
  "agentic_commerce",
  "ai_enrichment",
  "custom",
] as const;

export const MetafieldEntrySchema = z.object({
  namespace: z
    .enum(ALLOWED_METAFIELD_NAMESPACES)
    .describe(`Metafield namespace — only allowed: ${ALLOWED_METAFIELD_NAMESPACES.join(", ")}`),
  key: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_]+$/, "Key must be alphanumeric with underscores only")
    .describe("Metafield key (alphanumeric and underscores)"),
  value: z
    .string()
    .min(1)
    .max(10000)
    .describe("Metafield value (string, max 10KB)"),
  type: z
    .enum(["single_line_text_field", "multi_line_text_field", "json", "number_integer", "number_decimal", "boolean"])
    .default("single_line_text_field")
    .describe("Shopify metafield type"),
});

export const WriteMetafieldsInputSchema = z.object({
  merchant_domain: z
    .string()
    .min(1)
    .describe("The Shopify store domain (e.g., mystore.myshopify.com)"),
  product_id: z
    .string()
    .min(1)
    .describe("The Shopify product GID that owns these metafields"),
  metafields: z
    .array(MetafieldEntrySchema)
    .min(1)
    .max(25)
    .describe("Array of metafields to write (1-25 entries)"),
});

export type WriteMetafieldsInput = z.infer<typeof WriteMetafieldsInputSchema>;

export const GetShippingPolicyInputSchema = z.object({
  merchant_domain: z
    .string()
    .min(1)
    .describe("The Shopify store domain (e.g., mystore.myshopify.com)"),
  product_id: z
    .string()
    .optional()
    .describe("Optional product GID to get product-specific shipping info"),
});

export type GetShippingPolicyInput = z.infer<typeof GetShippingPolicyInputSchema>;

export const GetReturnPolicyInputSchema = z.object({
  merchant_domain: z
    .string()
    .min(1)
    .describe("The Shopify store domain (e.g., mystore.myshopify.com)"),
  product_id: z
    .string()
    .optional()
    .describe("Optional product GID to get product-specific return policy"),
});

export type GetReturnPolicyInput = z.infer<typeof GetReturnPolicyInputSchema>;

// ─── Search Admin Schemas ────────────────────────────────────────────────

export const ReindexCatalogInputSchema = z.object({
  merchant_domain: z
    .string()
    .min(1)
    .describe("The Shopify store domain (e.g., mystore.myshopify.com)"),
  recreate_index: z
    .boolean()
    .default(false)
    .describe("If true, drops and recreates the search index before reindexing"),
});

export type ReindexCatalogInput = z.infer<typeof ReindexCatalogInputSchema>;

export const GetSearchStatsInputSchema = z.object({
  merchant_domain: z
    .string()
    .min(1)
    .optional()
    .describe("Optional merchant domain to filter stats"),
});

export type GetSearchStatsInput = z.infer<typeof GetSearchStatsInputSchema>;
