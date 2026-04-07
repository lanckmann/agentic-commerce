/**
 * MCP Transport Module
 * Handles SSE and Stdio transport setup for MCP protocol
 * Single Responsibility: Transport layer management
 */

import { Express, Request, Response } from "express";
import crypto from "crypto";
import type { IncomingMessage, ServerResponse } from "http";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import rateLimit from "express-rate-limit";
import express from "express";

import { logger } from "../utils/logger.js";
import { ServerAnalyticsEvents } from "../lib/analytics.js";
import { secureCompare } from "./ap2Auth.js";
import {
  authorizeMerchantAccess,
  bindSessionToMerchants,
  unbindSession,
  getMerchantRecord,
  isMerchantAuthEnforced,
  MerchantAuthResult,
} from "../services/merchantRegistry.js";

// ─── Types ────────────────────────────────────────────────────────────────

export type SessionServerFactory = (sessionId: string) => Server;

export interface TransportManager {
  transports: Map<string, SSEServerTransport>;
  setupSSERoute(app: Express, serverFactory: SessionServerFactory): void;
  setupMessageRoute(app: Express): void;
  startStdio(mcpServer: Server): Promise<void>;
}

// ─── Merchant Authorization Helper ────────────────────────────────────────

async function authorizeMerchantForMessage(
  sessionId: string,
  body: unknown
): Promise<{ error: string; code: string } | null> {
  if (
    !body ||
    typeof body !== "object" ||
    !("method" in body) ||
    (body as Record<string, unknown>).method !== "tools/call"
  ) {
    return null;
  }

  const params = (body as Record<string, unknown>).params as
    | Record<string, unknown>
    | undefined;
  const args = params?.arguments as Record<string, unknown> | undefined;
  const merchantDomain = args?.merchant_domain;

  if (typeof merchantDomain !== "string" || merchantDomain.length === 0) {
    return null;
  }

  if (!isMerchantAuthEnforced()) {
    logger.warn(
      { sessionId, merchantDomain },
      "[MCP] Merchant auth not enforced (dev/test mode) — allowing access"
    );
    return null;
  }

  const authResult: MerchantAuthResult = await authorizeMerchantAccess(
    sessionId,
    merchantDomain
  );

  if (!authResult.authorized) {
    logger.warn(
      { sessionId, merchantDomain, reason: authResult.error },
      "[MCP] BLOCKED tool call — merchant authorization failed"
    );
    return {
      error: authResult.error || "Merchant access denied",
      code: "MERCHANT_ACCESS_DENIED",
    };
  }

  return null;
}

// ─── Rate Limiter ─────────────────────────────────────────────────────────

const mcpRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  message: { error: "Too many requests, please try again later" },
  standardHeaders: true,
  legacyHeaders: false,
});

// ─── Transport Manager Factory ────────────────────────────────────────────

export function createTransportManager(): TransportManager {
  const transports = new Map<string, SSEServerTransport>();
  const sessionServers = new Map<string, Server>();

  return {
    transports,

    setupSSERoute(app: Express, serverFactory: SessionServerFactory): void {
      app.get("/mcp/sse", async (req: Request, res: Response) => {
        const mcpApiKey = process.env.MCP_API_KEY;
        const isProduction = process.env.NODE_ENV === "production";

        // SECURITY: In production, MCP_API_KEY is REQUIRED
        // Refuse all connections if not configured to prevent unauthorized access
        if (isProduction && !mcpApiKey) {
          logger.error(
            "[MCP] CRITICAL SECURITY ERROR: MCP_API_KEY is not configured in production. " +
            "All SSE connections are being rejected. Set MCP_API_KEY environment variable immediately."
          );
          res.status(503).json({ 
            error: "Service unavailable - MCP endpoint not configured",
            code: "MCP_NOT_CONFIGURED"
          });
          return;
        }

        if (mcpApiKey) {
          const authHeader = req.headers.authorization;
          const queryToken = req.query.token as string | undefined;
          const providedToken = authHeader?.startsWith("Bearer ")
            ? authHeader.slice(7)
            : queryToken;

          if (!providedToken || !secureCompare(providedToken, mcpApiKey)) {
            res.status(401).json({ error: "Unauthorized - valid MCP API key required" });
            return;
          }
        } else {
          // Development mode without API key - log warning
          logger.warn(
            "[MCP] WARNING: MCP_API_KEY not set. SSE endpoint is unprotected. " +
            "This is acceptable for development but MUST be configured in production."
          );
        }

        const sessionId = `session_${crypto.randomUUID()}`;

        const rawMerchantDomains = req.query.merchant_domain as string | undefined;
        const agentId = (req.query.agent_id as string | undefined) || "anonymous";

        if (isMerchantAuthEnforced()) {
          if (!rawMerchantDomains || rawMerchantDomains.trim().length === 0) {
            res.status(400).json({
              error: "Missing required query parameter: merchant_domain",
              hint: "Connect with ?merchant_domain=your-store.myshopify.com",
            });
            return;
          }

          const requestedDomains = rawMerchantDomains.split(",").map((d) => d.trim()).filter((d) => d.length > 0);
          for (const domain of requestedDomains) {
            const record = await getMerchantRecord(domain);
            if (!record || !record.enabled) {
              res.status(403).json({
                error: `Merchant '${domain}' is not registered or is disabled`,
                code: "MERCHANT_NOT_FOUND",
              });
              return;
            }
            if (record.authorizedAgentIds.length > 0 && !record.authorizedAgentIds.includes(agentId)) {
              res.status(403).json({
                error: `Agent '${agentId}' is not authorized for merchant '${domain}'`,
                code: "AGENT_NOT_AUTHORIZED",
              });
              return;
            }
          }

          await bindSessionToMerchants(sessionId, agentId, requestedDomains);
        } else {
          if (rawMerchantDomains && rawMerchantDomains.trim().length > 0) {
            const requestedDomains = rawMerchantDomains.split(",").map((d) => d.trim()).filter((d) => d.length > 0);
            await bindSessionToMerchants(sessionId, agentId, requestedDomains);
          } else {
            const envDomain = process.env.SHOPIFY_STORE_DOMAIN;
            if (envDomain) {
              await bindSessionToMerchants(sessionId, agentId, [envDomain]);
              logger.info({ sessionId, merchant: envDomain }, "[MCP] Dev mode — auto-bound session to env merchant");
            } else {
              logger.warn({ sessionId }, "[MCP] Dev mode — no merchant binding (SHOPIFY_STORE_DOMAIN not set)");
            }
          }
        }

        res.setHeader("Content-Type", "text/event-stream");
        res.setHeader("Cache-Control", "no-cache");
        res.setHeader("Connection", "keep-alive");
        res.setHeader("X-Session-Id", sessionId);

        const transport = new SSEServerTransport("/mcp/message", res);
        transports.set(sessionId, transport);

        // Create a dedicated MCP Server for this session so multiple
        // clients can connect concurrently without evicting each other.
        const sessionServer = serverFactory(sessionId);
        sessionServers.set(sessionId, sessionServer);

        const merchantDomain = rawMerchantDomains?.split(",")[0]?.trim() || process.env.SHOPIFY_STORE_DOMAIN || "unknown";
        ServerAnalyticsEvents.mcpSessionStarted(merchantDomain, sessionId, agentId);

        res.on("close", () => {
          transports.delete(sessionId);
          const server = sessionServers.get(sessionId);
          if (server) {
            server.close().catch(() => {});
            sessionServers.delete(sessionId);
          }
          unbindSession(sessionId).catch((err) => {
            logger.error({ error: err, sessionId }, "[MCP] Failed to unbind session on close");
          });
        });

        await sessionServer.connect(transport as unknown as Transport);
      });
    },

    setupMessageRoute(app: Express): void {
      app.post("/mcp/message", mcpRateLimiter, express.json({ limit: "1mb" }), async (req: Request, res: Response) => {
        const sessionId = req.headers["x-session-id"] as string;

        if (!sessionId) {
          res.status(400).json({ error: "Missing X-Session-Id header" });
          return;
        }

        const transport = transports.get(sessionId);

        if (!transport) {
          res.status(404).json({ error: "Session not found" });
          return;
        }

        const authError = await authorizeMerchantForMessage(sessionId, req.body);
        if (authError) {
          res.status(403).json(authError);
          return;
        }

        try {
          const handlePost = transport.handlePostMessage.bind(transport) as (
            req: IncomingMessage,
            res: ServerResponse,
            parsedBody?: unknown,
          ) => Promise<void>;
          await handlePost(req, res, req.body);
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : "Unknown error";
          res.status(500).json({ error: errorMessage });
        }
      });
    },

    async startStdio(mcpServer: Server): Promise<void> {
      const transport = new StdioServerTransport();
      await mcpServer.connect(transport as unknown as Transport);
      logger.info("MCP Catalog Server started on stdio");
    },
  };
}
