/**
 * Demo Catalog Provider
 * ─────────────────────────────────────────────────────────────────────────────
 * Mock data provider activated when DEMO_MODE=true. Provides realistic
 * e-commerce data without requiring a real Shopify store connection.
 *
 * Features:
 * - 10 demo products across 3 collections
 * - Simulated Shopify GraphQL responses
 * - Pre-filled dashboard metrics
 * - Works with all 12 MCP tools
 * - Deterministic data for consistent testing
 */

import { logger } from "../utils/logger.js";
import type { CatalogDataProvider } from "../mcp/ucpMappers.js";

// ─── Demo Data ──────────────────────────────────────────────────────────────

export const DEMO_PRODUCTS = [
  {
    id: "gid://shopify/Product/demo-001",
    title: "Classic White Sneakers",
    description: "Minimalist white leather sneakers with memory foam insole. Perfect for everyday wear.",
    vendor: "AceShoe Co.",
    productType: "Shoes",
    tags: ["sneakers", "white", "leather", "casual", "unisex"],
    price: 89.99,
    compareAtPrice: 119.99,
    currency: "USD",
    availability: "in_stock" as const,
    imageUrl: "https://demo.agentic-commerce.com/images/white-sneakers.jpg",
    variantId: "gid://shopify/ProductVariant/demo-001-1",
    sku: "WS-001",
    inventory: 150,
    category: "Footwear",
    collections: ["Best Sellers", "New Arrivals"],
  },
  {
    id: "gid://shopify/Product/demo-002",
    title: "Organic Cotton T-Shirt",
    description: "100% organic cotton crew neck t-shirt. GOTS certified, pre-shrunk, available in 5 colors.",
    vendor: "EcoWear",
    productType: "Apparel",
    tags: ["t-shirt", "organic", "cotton", "sustainable", "unisex"],
    price: 34.99,
    compareAtPrice: null,
    currency: "USD",
    availability: "in_stock" as const,
    imageUrl: "https://demo.agentic-commerce.com/images/organic-tshirt.jpg",
    variantId: "gid://shopify/ProductVariant/demo-002-1",
    sku: "OC-002",
    inventory: 500,
    category: "Apparel",
    collections: ["Best Sellers", "Sustainable"],
  },
  {
    id: "gid://shopify/Product/demo-003",
    title: "Wireless Noise-Cancelling Headphones",
    description: "Premium ANC headphones with 30-hour battery, USB-C charging, and multi-device pairing.",
    vendor: "SoundMax",
    productType: "Electronics",
    tags: ["headphones", "wireless", "noise-cancelling", "bluetooth", "premium"],
    price: 249.99,
    compareAtPrice: 299.99,
    currency: "USD",
    availability: "in_stock" as const,
    imageUrl: "https://demo.agentic-commerce.com/images/headphones.jpg",
    variantId: "gid://shopify/ProductVariant/demo-003-1",
    sku: "NC-003",
    inventory: 75,
    category: "Electronics",
    collections: ["Best Sellers"],
  },
  {
    id: "gid://shopify/Product/demo-004",
    title: "Stainless Steel Water Bottle",
    description: "Double-wall vacuum insulated 750ml bottle. Keeps drinks cold 24h or hot 12h.",
    vendor: "HydroLife",
    productType: "Accessories",
    tags: ["water-bottle", "stainless-steel", "insulated", "eco-friendly"],
    price: 29.99,
    compareAtPrice: null,
    currency: "USD",
    availability: "in_stock" as const,
    imageUrl: "https://demo.agentic-commerce.com/images/water-bottle.jpg",
    variantId: "gid://shopify/ProductVariant/demo-004-1",
    sku: "WB-004",
    inventory: 300,
    category: "Accessories",
    collections: ["Sustainable"],
  },
  {
    id: "gid://shopify/Product/demo-005",
    title: "Yoga Mat Premium",
    description: "6mm thick non-slip yoga mat with alignment lines. TPE material, eco-friendly.",
    vendor: "ZenFit",
    productType: "Fitness",
    tags: ["yoga", "mat", "fitness", "eco-friendly", "non-slip"],
    price: 59.99,
    compareAtPrice: 79.99,
    currency: "USD",
    availability: "in_stock" as const,
    imageUrl: "https://demo.agentic-commerce.com/images/yoga-mat.jpg",
    variantId: "gid://shopify/ProductVariant/demo-005-1",
    sku: "YM-005",
    inventory: 200,
    category: "Fitness",
    collections: ["New Arrivals"],
  },
  {
    id: "gid://shopify/Product/demo-006",
    title: "Leather Laptop Sleeve 14\"",
    description: "Genuine leather laptop sleeve with magnetic closure. Fits 13-14\" laptops.",
    vendor: "CraftBag",
    productType: "Accessories",
    tags: ["laptop", "sleeve", "leather", "protection", "premium"],
    price: 69.99,
    compareAtPrice: null,
    currency: "USD",
    availability: "in_stock" as const,
    imageUrl: "https://demo.agentic-commerce.com/images/laptop-sleeve.jpg",
    variantId: "gid://shopify/ProductVariant/demo-006-1",
    sku: "LS-006",
    inventory: 120,
    category: "Accessories",
    collections: ["New Arrivals"],
  },
  {
    id: "gid://shopify/Product/demo-007",
    title: "Bamboo Sunglasses",
    description: "Polarized bamboo frame sunglasses with UV400 protection. Lightweight and durable.",
    vendor: "EcoShade",
    productType: "Accessories",
    tags: ["sunglasses", "bamboo", "polarized", "eco-friendly", "uv-protection"],
    price: 45.99,
    compareAtPrice: 59.99,
    currency: "USD",
    availability: "in_stock" as const,
    imageUrl: "https://demo.agentic-commerce.com/images/bamboo-sunglasses.jpg",
    variantId: "gid://shopify/ProductVariant/demo-007-1",
    sku: "BS-007",
    inventory: 80,
    category: "Accessories",
    collections: ["Sustainable", "New Arrivals"],
  },
  {
    id: "gid://shopify/Product/demo-008",
    title: "Running Jacket Windproof",
    description: "Lightweight windproof running jacket with reflective elements. Water-resistant, packable.",
    vendor: "RunElite",
    productType: "Apparel",
    tags: ["jacket", "running", "windproof", "reflective", "sports"],
    price: 129.99,
    compareAtPrice: 159.99,
    currency: "USD",
    availability: "in_stock" as const,
    imageUrl: "https://demo.agentic-commerce.com/images/running-jacket.jpg",
    variantId: "gid://shopify/ProductVariant/demo-008-1",
    sku: "RJ-008",
    inventory: 60,
    category: "Apparel",
    collections: ["Best Sellers"],
  },
  {
    id: "gid://shopify/Product/demo-009",
    title: "Smart Fitness Tracker",
    description: "Heart rate, sleep, and activity tracking. 7-day battery, waterproof to 50m.",
    vendor: "FitTech",
    productType: "Electronics",
    tags: ["fitness-tracker", "smart", "waterproof", "health", "wearable"],
    price: 79.99,
    compareAtPrice: null,
    currency: "USD",
    availability: "low_stock" as const,
    imageUrl: "https://demo.agentic-commerce.com/images/fitness-tracker.jpg",
    variantId: "gid://shopify/ProductVariant/demo-009-1",
    sku: "FT-009",
    inventory: 25,
    category: "Electronics",
    collections: ["New Arrivals"],
  },
  {
    id: "gid://shopify/Product/demo-010",
    title: "Ceramic Pour-Over Coffee Set",
    description: "Handmade ceramic dripper with double-wall glass server. Includes 40 paper filters.",
    vendor: "BrewCraft",
    productType: "Kitchen",
    tags: ["coffee", "pour-over", "ceramic", "handmade", "gift"],
    price: 54.99,
    compareAtPrice: 69.99,
    currency: "USD",
    availability: "in_stock" as const,
    imageUrl: "https://demo.agentic-commerce.com/images/coffee-set.jpg",
    variantId: "gid://shopify/ProductVariant/demo-010-1",
    sku: "CS-010",
    inventory: 90,
    category: "Kitchen",
    collections: ["Best Sellers", "Sustainable"],
  },
];

export const DEMO_COLLECTIONS = [
  { id: "col-best-sellers", title: "Best Sellers", productsCount: 5 },
  { id: "col-new-arrivals", title: "New Arrivals", productsCount: 5 },
  { id: "col-sustainable", title: "Sustainable", productsCount: 4 },
];

export const DEMO_DASHBOARD_STATS = {
  totalProducts: 10,
  totalOrders: 847,
  totalRevenue: 42350.0,
  currency: "USD",
  aiOrders: 312,
  aiRevenue: 18720.0,
  aiConversionRate: 4.8,
  avgOrderValue: 60.12,
  mcpSessions: 6521,
  mcpToolCalls: 28934,
  topTools: [
    { name: "search_catalog", calls: 18200, avgLatencyMs: 85 },
    { name: "create_checkout_session", calls: 5400, avgLatencyMs: 120 },
    { name: "complete_checkout", calls: 3200, avgLatencyMs: 95 },
    { name: "list_active_promotions", calls: 2134, avgLatencyMs: 45 },
  ],
  roiMultiplier: 12.4,
  plan: "growth",
};

// ─── Demo Catalog Provider ──────────────────────────────────────────────────

export function createDemoCatalogProvider(): CatalogDataProvider {
  logger.info("[DemoMode] Demo catalog provider initialized with 10 products");

  return {
    searchProducts: async (query: string, limit = 10) => {
      const q = query.toLowerCase();
      const results = DEMO_PRODUCTS.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.tags.some((t) => t.includes(q)) ||
          p.category.toLowerCase().includes(q) ||
          p.productType.toLowerCase().includes(q)
      ).slice(0, limit);

      // If no matches, return random selection
      if (results.length === 0) {
        return DEMO_PRODUCTS.slice(0, Math.min(limit, 5));
      }
      return results;
    },

    getProduct: async (productId: string) => {
      return DEMO_PRODUCTS.find((p) => p.id === productId) || null;
    },

    getProducts: async (limit = 10, cursor?: string) => {
      const startIdx = cursor ? parseInt(cursor, 10) : 0;
      return {
        products: DEMO_PRODUCTS.slice(startIdx, startIdx + limit),
        nextCursor: startIdx + limit < DEMO_PRODUCTS.length ? String(startIdx + limit) : undefined,
        totalCount: DEMO_PRODUCTS.length,
      };
    },

    getCollections: async () => {
      return DEMO_COLLECTIONS;
    },

    getPromotions: async () => {
      return [
        {
          id: "promo-spring",
          title: "Spring Sale - 20% Off",
          description: "20% off all sustainable products",
          discountPercent: 20,
          applicableCollections: ["Sustainable"],
          startsAt: "2026-03-01T00:00:00Z",
          endsAt: "2026-04-30T23:59:59Z",
          active: true,
        },
        {
          id: "promo-new-customer",
          title: "Welcome Offer - Free Shipping",
          description: "Free shipping on your first AI-assisted order",
          discountPercent: 0,
          freeShipping: true,
          applicableCollections: ["Best Sellers", "New Arrivals", "Sustainable"],
          startsAt: "2026-01-01T00:00:00Z",
          endsAt: "2026-12-31T23:59:59Z",
          active: true,
        },
      ];
    },
  };
}

// ─── Demo Mode Check ────────────────────────────────────────────────────────

export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === "true";
}

export function getDemoDashboardStats() {
  return DEMO_DASHBOARD_STATS;
}
