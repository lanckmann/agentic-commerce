/**
 * A2A Routes Module
 * Single Responsibility: Agent-to-Agent communication endpoints
 */

import { Express, Request, Response } from "express";
import express from "express";
import { handleA2AMessage, getA2ACapabilities } from "../mcp/a2aHandlers.js";
import { createRateLimiters } from "../app.js";
import { MCPServerConfig } from "../mcp/ucpMappers.js";

export function setupA2ARoutes(app: Express, config: MCPServerConfig): void {
  const { mcp: mcpRateLimiter } = createRateLimiters();

  app.post("/a2a/inbox", mcpRateLimiter, express.json({ limit: "1mb" }), async (req: Request, res: Response) => {
    await handleA2AMessage(req, res, config.serverName ?? "agentic-catalog-server");
  });

  app.get("/a2a/capabilities", (_req: Request, res: Response) => {
    res.json(getA2ACapabilities(config.serverName ?? "agentic-catalog-server"));
  });
}
