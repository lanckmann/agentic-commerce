/**
 * Webhook Routes Module
 * Single Responsibility: Billing webhook and callback endpoints
 */

import { Express, Request, Response } from "express";
import { logger } from "../utils/logger.js";
import { setupBillingWebhook } from "../webhooks/billingWebhook.js";

export function setupBillingCallbackRoute(app: Express): void {
  app.get("/api/billing/callback", async (req: Request, res: Response) => {
    const { charge_id, shop } = req.query;

    if (!charge_id || !shop) {
      res.status(400).json({ error: "Missing charge_id or shop parameter" });
      return;
    }

    const shopStr = String(shop);
    if (!/^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/.test(shopStr)) {
      res.status(400).json({ error: "Invalid shop parameter format" });
      return;
    }

    logger.info({ chargeId: charge_id, shop: shopStr }, "[Billing] Charge confirmed");

    res.redirect(`/?shop=${encodeURIComponent(shopStr)}&billing_confirmed=true`);
  });
}

export function setupWebhookRoutes(app: Express): void {
  setupBillingWebhook(app);
  setupBillingCallbackRoute(app);
}
