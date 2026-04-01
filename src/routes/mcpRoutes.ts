/**
 * MCP Routes Module
 * Single Responsibility: UCP discovery and MCP-related endpoints
 */

import { Express, Request, Response } from "express";
import { UCP_CAPABILITIES_MANIFEST } from "../mcp/mcpServer.js";

export function setupUCPDiscoveryRoute(app: Express): void {
  app.get("/.well-known/ucp", (_req: Request, res: Response) => {
    res.json(UCP_CAPABILITIES_MANIFEST);
  });
}

export function setupMCPRoutes(app: Express): void {
  setupUCPDiscoveryRoute(app);
}
