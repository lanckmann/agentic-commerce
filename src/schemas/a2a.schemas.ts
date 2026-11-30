import { z } from "zod";

export const A2AIntentSchema = z.enum([
  "VERIFY_COMPATIBILITY",
  "REQUEST_HUMAN_HANDOFF",
]);

export type A2AIntent = z.infer<typeof A2AIntentSchema>;

export const A2AMessageSchema = z.object({
  message_id: z
    .string()
    .min(1)
    .describe("Unique identifier for this A2A message"),
  sender_agent_id: z
    .string()
    .min(1)
    .describe("Identifier of the sending agent (e.g., 'chatgpt-shopping-agent')"),
  intent: A2AIntentSchema
    .describe("The intent/action requested by the sending agent"),
  payload: z
    .record(z.string(), z.unknown())
    .describe("Free-form payload containing intent-specific data"),
  timestamp: z
    .string()
    .datetime()
    .optional()
    .describe("ISO 8601 timestamp of when the message was created"),
  correlation_id: z
    .string()
    .optional()
    .describe("Optional correlation ID for tracking related messages"),
});

export type A2AMessage = z.infer<typeof A2AMessageSchema>;

export const A2AResponseSchema = z.object({
  message_id: z.string(),
  in_reply_to: z.string(),
  status: z.enum(["success", "error", "pending", "not_supported"]),
  intent: A2AIntentSchema,
  result: z.record(z.string(), z.unknown()),
  timestamp: z.string().datetime(),
});

export type A2AResponse = z.infer<typeof A2AResponseSchema>;

export interface VerifyCompatibilityPayload {
  product_id?: string;
  product_name?: string;
  target_product_id?: string;
  target_product_name?: string;
  compatibility_type?: string;
}

export interface VerifyCompatibilityResult {
  compatible: boolean;
  confidence: number;
  reason: string;
  recommendations?: string[];
}

export interface RequestHumanHandoffPayload {
  reason: string;
  customer_context?: string;
  conversation_history?: string[];
  priority?: "low" | "medium" | "high" | "urgent";
}

export interface RequestHumanHandoffResult {
  handoff_initiated: boolean;
  ticket_id?: string;
  estimated_wait_time_minutes?: number;
  escalation_channel?: string;
}
