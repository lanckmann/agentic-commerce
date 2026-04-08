import { Product, ProductVariant } from "../types/shopify.types.js";
import { feedCacheStore, semanticIndexStore, TTL } from "../cache/redisClient.js";
import { AgenticDescription, ProductFacts, ReturnPolicy } from "../types/semantic.types.js";
import { logger } from "../utils/logger.js";

const UTM_PARAMS = {
  utm_source: "ai_agent",
  utm_medium: "product_feed",
  utm_campaign: "openai_acp",
} as const;

export interface OpenAIProduct {
  id: string;
  title: string;
  description: string;
  link: string;
  image_link: string;
  price: string;
  currency: string;
  availability: "in_stock" | "out_of_stock";
  inventory_quantity: number;
  enable_checkout: true;
  gtin?: string;
  brand?: string;
  category?: string;
}

export interface OpenAIProductFeed {
  version: string;
  generated_at: string;
  merchant: {
    name: string;
    domain: string;
  };
  products: OpenAIProduct[];
  metadata: {
    total_products: number;
    cached: boolean;
    cache_expires_at?: string;
  };
}

export interface FeedCache {
  feed: OpenAIProductFeed;
  generatedAt: Date;
  expiresAt: Date;
}

export interface MerchantDirectives {
  name: string;
  domain: string;
  returnPolicy?: string;
  supportEmail?: string;
  supportPhone?: string;
  shippingInfo?: string;
  customDirectives?: string[];
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_SYNC_PRODUCTS = 1000;

function appendUtmParams(url: string): string {
  try {
    const parsedUrl = new URL(url);
    Object.entries(UTM_PARAMS).forEach(([key, value]) => {
      parsedUrl.searchParams.set(key, value);
    });
    return parsedUrl.toString();
  } catch {
    return url;
  }
}

function getFirstAvailableVariant(variants: ProductVariant[]): ProductVariant | null {
  const available = variants.find((v) => (v.inventoryQuantity ?? 0) > 0);
  return available || variants[0] || null;
}

function extractPlainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Build an enriched description string from cached semantic data.
 * Combines the agentic fullDescription with structured specs (materials,
 * return policy) so AI agents receive pre-processed, fact-dense text
 * instead of raw storefront HTML.
 */
function buildEnrichedDescription(
  agenticDescription: AgenticDescription,
  productFacts: ProductFacts,
  returnPolicy: ReturnPolicy
): string {
  const parts: string[] = [agenticDescription.fullDescription];

  // Append materials if available
  if (Array.isArray(productFacts.materials) && productFacts.materials.length > 0) {
    parts.push(`Materials: ${productFacts.materials.join(", ")}.`);
  }

  // Append return policy summary if available
  if (typeof returnPolicy.returnWindowDays === "number") {
    let policyLine = `Returns: ${returnPolicy.returnWindowDays}-day return window`;
    if (typeof returnPolicy.refundType === "string" && returnPolicy.refundType !== "MISSING_DATA") {
      policyLine += ` (${returnPolicy.refundType.replace("_", " ")})`;
    }
    policyLine += ".";
    parts.push(policyLine);
  }

  return parts.join(" ");
}

export async function mapProductToOpenAI(
  product: Product,
  storeBaseUrl: string
): Promise<OpenAIProduct | null> {
  const variant = getFirstAvailableVariant(product.variants);

  if (!variant) {
    return null;
  }

  const productUrl = `${storeBaseUrl}/products/${product.handle}`;

  const totalInventory = product.variants.reduce(
    (sum, v) => sum + (v.inventoryQuantity ?? 0),
    0
  );

  const isInStock = product.variants.some(
    (v) => (v.inventoryQuantity ?? 0) > 0
  );

  // Attempt to enrich description from the semantic index
  let description: string;
  try {
    const cached = await semanticIndexStore.get(product.id);
    if (cached?.agenticDescription) {
      description = buildEnrichedDescription(
        cached.agenticDescription as AgenticDescription,
        cached.productFacts as ProductFacts,
        cached.returnPolicy as ReturnPolicy
      );
    } else {
      description = extractPlainText(product.descriptionHtml || product.description || "");
    }
  } catch {
    // Redis unavailable — fall back gracefully to raw HTML stripping
    description = extractPlainText(product.descriptionHtml || product.description || "");
  }

  return {
    id: product.id,
    title: product.title,
    description,
    link: appendUtmParams(productUrl),
    image_link: "",
    price: variant.price,
    currency: "USD",
    availability: isInStock ? "in_stock" : "out_of_stock",
    inventory_quantity: totalInventory,
    enable_checkout: true,
    gtin: variant.barcode || undefined,
  };
}

export async function generateOpenAIFeed(
  products: Product[],
  merchantName: string,
  merchantDomain: string
): Promise<OpenAIProductFeed> {
  const mappedProducts: OpenAIProduct[] = [];

  for (const product of products) {
    const mapped = await mapProductToOpenAI(product, `https://${merchantDomain}`);
    if (mapped) {
      mappedProducts.push(mapped);
    }
  }

  return {
    version: "1.0",
    generated_at: new Date().toISOString(),
    merchant: {
      name: merchantName,
      domain: merchantDomain,
    },
    products: mappedProducts,
    metadata: {
      total_products: mappedProducts.length,
      cached: false,
    },
  };
}

export async function getCachedFeed(cacheKey: string): Promise<OpenAIProductFeed | null> {
  const cached = await feedCacheStore.get(cacheKey);

  if (!cached) {
    return null;
  }

  if (Date.now() > cached.expiresAt) {
    await feedCacheStore.delete(cacheKey);
    return null;
  }

  const feed = cached.data as OpenAIProductFeed;
  return {
    ...feed,
    metadata: {
      ...feed.metadata,
      cached: true,
      cache_expires_at: new Date(cached.expiresAt).toISOString(),
    },
  };
}

export async function setCachedFeed(cacheKey: string, feed: OpenAIProductFeed): Promise<void> {
  const now = Date.now();
  const expiresAt = now + CACHE_TTL_MS;

  await feedCacheStore.set(cacheKey, {
    data: feed,
    generatedAt: now,
    expiresAt,
  }, TTL.FEED_CACHE);
}

export function shouldUseAsyncGeneration(productCount: number): boolean {
  return productCount > MAX_SYNC_PRODUCTS;
}

export function generateLlmsTxt(directives: MerchantDirectives): string {
  const lines: string[] = [
    `# ${directives.name} - AI Agent Directives`,
    "",
    "## Overview",
    `Welcome AI agents! This file provides directives for interacting with ${directives.name}.`,
    "",
    "## Capabilities",
    "- Product catalog search via MCP protocol",
    "- Checkout session creation with discount codes",
    "- Subscription management (Selling Plans)",
    "- Autonomous payment via AP2 mandate",
    "",
    "## Product Feeds",
    "- **OpenAI ACP Feed**: `/feeds/openai-products.json`",
    "- **Detailed Products**: `/llms-products.txt`",
    "",
  ];

  if (directives.returnPolicy) {
    lines.push("## Return Policy");
    lines.push(directives.returnPolicy);
    lines.push("");
  }

  if (directives.shippingInfo) {
    lines.push("## Shipping Information");
    lines.push(directives.shippingInfo);
    lines.push("");
  }

  lines.push("## Customer Support");
  if (directives.supportEmail) {
    lines.push(`- **Email**: ${directives.supportEmail}`);
  }
  if (directives.supportPhone) {
    lines.push(`- **Phone**: ${directives.supportPhone}`);
  }
  lines.push("");

  if (directives.customDirectives && directives.customDirectives.length > 0) {
    lines.push("## Additional Directives");
    for (const directive of directives.customDirectives) {
      lines.push(`- ${directive}`);
    }
    lines.push("");
  }

  lines.push("## MCP Connection");
  lines.push("Connect via Server-Sent Events:");
  lines.push("```");
  lines.push(`GET https://${directives.domain}/mcp/sse`);
  lines.push(`POST https://${directives.domain}/mcp/message`);
  lines.push("```");
  lines.push("");

  lines.push("## UCP Capabilities");
  lines.push("This merchant supports the Universal Commerce Protocol (UCP) with:");
  lines.push("- `dev.ucp.shopping.catalog`");
  lines.push("- `dev.ucp.shopping.checkout`");
  lines.push("- `dev.ucp.common.identity_linking`");
  lines.push("- `dev.ucp.shopping.order`");
  lines.push("");
  lines.push("Extensions:");
  lines.push("- `dev.ucp.shopping.fulfillment`");
  lines.push("- `dev.ucp.shopping.ap2_mandate`");
  lines.push("- `dev.ucp.shopping.discount`");
  lines.push("- `dev.ucp.shopping.subscription`");
  lines.push("");

  lines.push(`---`);
  lines.push(`Generated: ${new Date().toISOString()}`);

  return lines.join("\n");
}

let backgroundGenerationInProgress = false;
let lastBackgroundGeneration: OpenAIProductFeed | null = null;

export async function generateFeedAsync(
  fetchProducts: () => Promise<Product[]>,
  merchantName: string,
  merchantDomain: string,
  cacheKey: string
): Promise<void> {
  if (backgroundGenerationInProgress) {
    return;
  }

  backgroundGenerationInProgress = true;

  try {
    const products = await fetchProducts();
    const feed = await generateOpenAIFeed(products, merchantName, merchantDomain);
    await setCachedFeed(cacheKey, feed);
    lastBackgroundGeneration = feed;
  } catch (error) {
    logger.error({ error }, "[FeedGenerator] Background generation failed");
  } finally {
    backgroundGenerationInProgress = false;
  }
}

export function getLastBackgroundFeed(): OpenAIProductFeed | null {
  return lastBackgroundGeneration;
}

export function isBackgroundGenerationInProgress(): boolean {
  return backgroundGenerationInProgress;
}
