/**
 * Feed Routes Module
 * Single Responsibility: LLMs.txt and OpenAI product feed endpoints
 */

import { Express, Request, Response } from "express";
import {
  generateLlmsTxt,
  generateOpenAIFeed,
  getCachedFeed,
  setCachedFeed,
  shouldUseAsyncGeneration,
  generateFeedAsync,
  getLastBackgroundFeed,
  isBackgroundGenerationInProgress,
  MerchantDirectives,
} from "../feeds/feedGenerator.js";
import { sanitizeErrorDetails, MCPServerConfig, CatalogDataProvider } from "../mcp/ucpMappers.js";

export function setupLlmsTxtRoute(app: Express, config: MCPServerConfig): void {
  app.get("/llms.txt", (_req: Request, res: Response) => {
    const directives: MerchantDirectives = {
      name: config.serverName ?? "Agentic Commerce Store",
      domain: config.storeBaseUrl?.replace(/^https?:\/\//, "") ?? "store.example.com",
      returnPolicy: "30-day hassle-free returns on all items. Contact support for return authorization.",
      supportEmail: "support@example.com",
      shippingInfo: "Free shipping on orders over $50. Standard delivery 3-5 business days.",
      customDirectives: [
        "Always provide accurate inventory information",
        "Respect customer privacy - never share personal data",
        "Prioritize customer satisfaction in all interactions",
      ],
    };

    const llmsTxt = generateLlmsTxt(directives);

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.send(llmsTxt);
  });
}

export function setupOpenAIFeedRoute(
  app: Express,
  config: MCPServerConfig,
  dataProvider: CatalogDataProvider | null
): void {
  app.get("/feeds/openai-products.json", async (_req: Request, res: Response) => {
    const cacheKey = "openai_feed";
    const merchantName = config.serverName ?? "Agentic Commerce Store";
    const merchantDomain = config.storeBaseUrl?.replace(/^https?:\/\//, "") ?? "store.example.com";

    const cachedFeed = await getCachedFeed(cacheKey);
    if (cachedFeed) {
      res.json(cachedFeed);
      return;
    }

    if (!dataProvider?.fetchAllProducts) {
      res.status(501).json({
        error: "Product feed not available",
        message: "fetchAllProducts method not implemented in data provider",
      });
      return;
    }

    try {
      const products = await dataProvider.fetchAllProducts(merchantDomain);

      if (shouldUseAsyncGeneration(products.length)) {
        const lastFeed = getLastBackgroundFeed();

        if (lastFeed) {
          res.json({
            ...lastFeed,
            metadata: {
              ...lastFeed.metadata,
              cached: true,
              note: "Serving stale data while regenerating",
            },
          });
        } else {
          res.status(202).json({
            status: "generating",
            message: "Feed generation in progress. Please retry in a few minutes.",
            retry_after_seconds: 60,
          });
        }

        if (!isBackgroundGenerationInProgress()) {
          generateFeedAsync(
            () => dataProvider.fetchAllProducts!(merchantDomain),
            merchantName,
            merchantDomain,
            cacheKey
          );
        }

        return;
      }

      const feed = await generateOpenAIFeed(products, merchantName, merchantDomain);
      await setCachedFeed(cacheKey, feed);

      res.json(feed);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      res.status(500).json({
        error: "Failed to generate product feed",
        details: sanitizeErrorDetails(errorMessage),
      });
    }
  });
}

export function setupFeedRoutes(
  app: Express,
  config: MCPServerConfig,
  dataProvider: CatalogDataProvider | null
): void {
  setupLlmsTxtRoute(app, config);
  setupOpenAIFeedRoute(app, config, dataProvider);
}
