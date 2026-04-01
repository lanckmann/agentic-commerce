/**
 * Billing Repository
 * 
 * PostgreSQL-backed billing records for audit and reporting.
 */

import { prisma } from "../prismaClient.js";
import { getMerchantId } from "./merchantRepository.js";
import { logger } from "../../utils/logger.js";
import { Decimal } from "@prisma/client/runtime/library";
import type { BillingRecord, Prisma } from "@prisma/client";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export type BillingRecordType = "subscription" | "usage" | "plan_change";

export interface BillingRecordInput {
  merchantDomain: string;
  recordType: BillingRecordType;
  planSlug: string;
  planName: string;
  periodStart: Date;
  periodEnd: Date;
  amount: number;
  currency?: string;
  aiOrderCount?: number;
  attributedRevenue?: number;
  shopifyChargeId?: string;
  status?: string;
}

export interface BillingRecordOutput {
  id: string;
  merchantDomain: string;
  recordType: BillingRecordType;
  planSlug: string;
  planName: string;
  periodStart: string;
  periodEnd: string;
  amount: number;
  currency: string;
  aiOrderCount: number | null;
  attributedRevenue: number | null;
  shopifyChargeId: string | null;
  status: string;
  createdAt: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function dbToOutput(
  record: BillingRecord & { merchant?: { storeDomain: string } }
): BillingRecordOutput {
  return {
    id: record.id,
    merchantDomain: record.merchant?.storeDomain || "",
    recordType: record.recordType as BillingRecordType,
    planSlug: record.planSlug,
    planName: record.planName,
    periodStart: record.periodStart.toISOString(),
    periodEnd: record.periodEnd.toISOString(),
    amount: Number(record.amount),
    currency: record.currency,
    aiOrderCount: record.aiOrderCount,
    attributedRevenue: record.attributedRevenue ? Number(record.attributedRevenue) : null,
    shopifyChargeId: record.shopifyChargeId,
    status: record.status,
    createdAt: record.createdAt.toISOString(),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Repository Methods
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Create a billing record
 */
export async function createBillingRecord(
  input: BillingRecordInput
): Promise<BillingRecordOutput> {
  const merchantId = await getMerchantId(input.merchantDomain);
  if (!merchantId) {
    throw new Error(`Merchant not found: ${input.merchantDomain}`);
  }

  const record = await prisma.billingRecord.create({
    data: {
      merchantId,
      recordType: input.recordType,
      planSlug: input.planSlug,
      planName: input.planName,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      amount: new Decimal(input.amount),
      currency: input.currency || "USD",
      aiOrderCount: input.aiOrderCount || null,
      attributedRevenue: input.attributedRevenue
        ? new Decimal(input.attributedRevenue)
        : null,
      shopifyChargeId: input.shopifyChargeId || null,
      status: input.status || "pending",
    },
    include: { merchant: { select: { storeDomain: true } } },
  });

  logger.info(
    {
      merchant: input.merchantDomain,
      type: input.recordType,
      amount: input.amount,
    },
    "[BillingRepo] Record created"
  );

  return dbToOutput(record);
}

/**
 * Get billing records for a merchant
 */
export async function getBillingRecords(
  merchantDomain: string,
  options?: {
    recordType?: BillingRecordType;
    startDate?: Date;
    endDate?: Date;
    limit?: number;
  }
): Promise<BillingRecordOutput[]> {
  const merchantId = await getMerchantId(merchantDomain);
  if (!merchantId) return [];

  const where: Prisma.BillingRecordWhereInput = { merchantId };

  if (options?.recordType) {
    where.recordType = options.recordType;
  }

  if (options?.startDate || options?.endDate) {
    where.periodStart = {};
    if (options?.startDate) where.periodStart.gte = options.startDate;
    if (options?.endDate) where.periodStart.lte = options.endDate;
  }

  const records = await prisma.billingRecord.findMany({
    where,
    include: { merchant: { select: { storeDomain: true } } },
    orderBy: { createdAt: "desc" },
    take: options?.limit || 100,
  });

  return records.map(dbToOutput);
}

/**
 * Get current billing period for a merchant
 */
export async function getCurrentBillingPeriod(merchantDomain: string): Promise<{
  periodStart: Date;
  periodEnd: Date;
  currentPlan: string;
  aiOrderCount: number;
  attributedRevenue: number;
} | null> {
  const merchantId = await getMerchantId(merchantDomain);
  if (!merchantId) return null;

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);

  // Get latest subscription record
  const subscription = await prisma.billingRecord.findFirst({
    where: {
      merchantId,
      recordType: "subscription",
    },
    orderBy: { createdAt: "desc" },
  });

  // Aggregate usage for current period
  const usage = await prisma.billingRecord.aggregate({
    where: {
      merchantId,
      recordType: "usage",
      periodStart: { gte: startOfMonth },
    },
    _sum: {
      aiOrderCount: true,
      attributedRevenue: true,
    },
  });

  return {
    periodStart: startOfMonth,
    periodEnd: endOfMonth,
    currentPlan: subscription?.planSlug || "free",
    aiOrderCount: usage._sum.aiOrderCount || 0,
    attributedRevenue: Number(usage._sum.attributedRevenue || 0),
  };
}

/**
 * Update billing record status
 */
export async function updateBillingRecordStatus(
  recordId: string,
  status: string,
  shopifyChargeId?: string
): Promise<boolean> {
  try {
    await prisma.billingRecord.update({
      where: { id: recordId },
      data: {
        status,
        shopifyChargeId: shopifyChargeId || undefined,
      },
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Get billing summary across all merchants (admin)
 */
export async function getBillingSummary(options?: {
  startDate?: Date;
  endDate?: Date;
}): Promise<{
  totalRevenue: number;
  totalMerchants: number;
  byPlan: Record<string, { count: number; revenue: number }>;
}> {
  const where: Prisma.BillingRecordWhereInput = {
    recordType: "subscription",
    status: "confirmed",
  };

  if (options?.startDate || options?.endDate) {
    where.periodStart = {};
    if (options?.startDate) where.periodStart.gte = options.startDate;
    if (options?.endDate) where.periodStart.lte = options.endDate;
  }

  const records = await prisma.billingRecord.findMany({
    where,
    select: {
      planSlug: true,
      amount: true,
      merchantId: true,
    },
  });

  const byPlan: Record<string, { count: number; revenue: number }> = {};
  const merchantIds = new Set<string>();
  let totalRevenue = 0;

  for (const record of records) {
    merchantIds.add(record.merchantId);
    totalRevenue += Number(record.amount);

    if (!byPlan[record.planSlug]) {
      byPlan[record.planSlug] = { count: 0, revenue: 0 };
    }
    byPlan[record.planSlug].count++;
    byPlan[record.planSlug].revenue += Number(record.amount);
  }

  return {
    totalRevenue: Math.round(totalRevenue * 100) / 100,
    totalMerchants: merchantIds.size,
    byPlan,
  };
}
