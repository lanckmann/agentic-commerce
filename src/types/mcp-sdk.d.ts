/**
 * Type declarations for @modelcontextprotocol/sdk modules
 */

declare module "@modelcontextprotocol/sdk/server/index.js" {
  import { Server } from "@modelcontextprotocol/sdk/server";
  export { Server };
  export * from "@modelcontextprotocol/sdk/server";
}

declare module "@modelcontextprotocol/sdk/server/sse.js" {
  import { Response } from "express";
  
  export class SSEServerTransport {
    constructor(endpoint: string, res: Response);
    handlePostMessage(req: unknown, res: Response): Promise<void>;
  }
}

declare module "@modelcontextprotocol/sdk/server/stdio.js" {
  export class StdioServerTransport {
    constructor();
  }
}

declare module "@modelcontextprotocol/sdk/types.js" {
  export const CallToolRequestSchema: unknown;
  export const ListToolsRequestSchema: unknown;
  export const ListResourcesRequestSchema: unknown;
  export const ReadResourceRequestSchema: unknown;
  
  export interface CallToolRequest {
    params: {
      name: string;
      arguments?: Record<string, unknown>;
    };
  }
  
  export interface Tool {
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
  }
}
