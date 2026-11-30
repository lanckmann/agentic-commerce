/**
 * Zod Validation Schemas for API inputs
 *
 * Validates req.body, req.params, and req.query for all /api/* routes.
 */

import { z } from "zod";

// ── Common ───────────────────────────────────────────────────────

export const ShopDomainSchema = z
  .string()
  .min(1)
  .max(255)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/, "Invalid Shopify domain format");

export const PaginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

// ── Developer API ────────────────────────────────────────────────

const ApiScopeSchema = z.enum(["catalog:read", "catalog:write", "orders:read", "analytics:read", "templates:read"]);

export const CreateApiKeySchema = z.object({
  name: z.string().min(1).max(100),
  scopes: z.array(ApiScopeSchema).min(1).max(5),
});

export const KeyIdParamSchema = z.object({
  keyId: z.string().min(1).max(255),
});

// ── Audit Logs ───────────────────────────────────────────────────

export const AuditLogQuerySchema = z.object({
  shop: ShopDomainSchema.optional(),
  action: z.string().max(100).optional(),
  severity: z.enum(["info", "warning", "error", "critical"]).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

// ── Exports ──────────────────────────────────────────────────────

export const CreateExportSchema = z.object({
  type: z.enum([
    "analytics_funnel", "analytics_revenue", "audit_logs", "api_usage", "webhook_history",
  ]),
  format: z.enum(["csv", "json"]),
  filters: z.record(z.string(), z.unknown()).optional(),
});

export const ExportIdParamSchema = z.object({
  exportId: z.string().min(1).max(255),
});

export const ProcessExportSchema = z.object({
  data: z.array(z.record(z.string(), z.unknown())).min(0).max(100_000),
});

// ── Scheduler ────────────────────────────────────────────────────

export const CreateTaskSchema = z.object({
  id: z.string().min(1).max(100).regex(/^[a-z0-9_-]+$/, "Task ID must be lowercase alphanumeric with hyphens/underscores"),
  name: z.string().min(1).max(200),
  description: z.string().max(1000).default(""),
  cronExpression: z.string().min(1).max(100),
  handler: z.string().min(1).max(100),
  config: z.record(z.string(), z.unknown()).optional(),
});

export const UpdateTaskSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(1000).optional(),
  cronExpression: z.string().min(1).max(100).optional(),
  enabled: z.boolean().optional(),
  config: z.record(z.string(), z.unknown()).optional(),
});

export const TaskIdParamSchema = z.object({
  taskId: z.string().min(1).max(100),
});

// ── Webhook Queue ────────────────────────────────────────────────

export const JobIdParamSchema = z.object({
  jobId: z.string().min(1).max(255),
});

export const WebhookProcessQuerySchema = z.object({
  max: z.coerce.number().int().min(1).max(1000).default(50),
});

// ── Notifications ───────────────────────────────────────────────

export const NotificationQuerySchema = z.object({
  shop: ShopDomainSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(20),
  unread_only: z.enum(["true", "false"]).default("false"),
});

export const MarkReadSchema = z.object({
  notification_ids: z.array(z.string().min(1).max(255)).min(1).max(100),
});

// ── Analytics ───────────────────────────────────────────────────

export const AnalyticsFunnelQuerySchema = z.object({
  shop: ShopDomainSchema.optional(),
  days: z.coerce.number().int().min(1).max(365).default(30),
});

// ── A2A Inbox ───────────────────────────────────────────────────

export const A2AInboxQuerySchema = z.object({
  shop: ShopDomainSchema.optional(),
  limit: z.coerce.number().int().min(1).max(500).default(50),
  intent: z.string().max(100).optional(),
  agent_id: z.string().max(255).optional(),
});

// ── Health ───────────────────────────────────────────────────────

export const HealthHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(50),
});

// ── Validation Middleware Helper ──────────────────────────────────

import { Request, Response, NextFunction } from "express";

type ZodSchema = z.ZodTypeAny;

/**
 * Express middleware factory for Zod validation.
 * Validates body, query, and/or params against provided schemas.
 */
export function validate(schemas: {
  body?: ZodSchema;
  query?: ZodSchema;
  params?: ZodSchema;
}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const errors: Array<{ location: string; issues: z.ZodIssue[] }> = [];

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body);
      if (!result.success) {
        errors.push({ location: "body", issues: result.error.issues });
      } else {
        req.body = result.data;
      }
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query);
      if (!result.success) {
        errors.push({ location: "query", issues: result.error.issues });
      } else {
        // Merge validated query params back
        Object.assign(req.query, result.data);
      }
    }

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params);
      if (!result.success) {
        errors.push({ location: "params", issues: result.error.issues });
      }
    }

    if (errors.length > 0) {
      const details = errors.map((e) => ({
        location: e.location,
        errors: e.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      }));

      res.status(400).json({
        error: "Validation Error",
        message: "Request validation failed",
        details,
      });
      return;
    }

    next();
  };
}
