/**
 * Merchant Repository
 * 
 * Abstracts PostgreSQL access for merchant data.
 * Maintains backward compatibility with existing MerchantRegistry API.
 */

import { prisma } from "../prismaClient.js";
import { encrypt, decrypt } from "../../lib/encryption.js";
import { logger } from "../../utils/logger.js";
import type { Merchant } from "@prisma/client";

// ─────────────────────────────────────────────────────────────────────────────
// Types (compatible with existing MerchantRegistry)
// ─────────────────────────────────────────────────────────────────────────────

export interface MerchantCredentials {
  storeDomain: string;
  accessToken: string;
  storefrontAccessToken: string;
  apiVersion?: string;
}

export interface MerchantRecord {
  credentials: MerchantCredentials;
  authorizedAgentIds: string[];
  enabled: boolean;
  registeredAt: string;
  billingPlan?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function normalizeDomain(domain: string): string {
  return domain.replace(/^https?:\/\//, "").toLowerCase().trim();
}

function dbToRecord(merchant: Merchant): MerchantRecord {
  return {
    credentials: {
      storeDomain: merchant.storeDomain,
      accessToken: decrypt(merchant.encryptedAccessToken),
      storefrontAccessToken: merchant.encryptedStorefrontToken
        ? decrypt(merchant.encryptedStorefrontToken)
        : "",
      apiVersion: merchant.apiVersion || undefined,
    },
    authorizedAgentIds: merchant.authorizedAgentIds,
    enabled: merchant.enabled,
    registeredAt: merchant.registeredAt.toISOString(),
    billingPlan: merchant.billingPlan,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Repository Methods
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Register or update a merchant
 */
export async function upsertMerchant(record: MerchantRecord): Promise<Merchant> {
  const domain = normalizeDomain(record.credentials.storeDomain);

  const data = {
    storeDomain: domain,
    encryptedAccessToken: encrypt(record.credentials.accessToken),
    encryptedStorefrontToken: record.credentials.storefrontAccessToken
      ? encrypt(record.credentials.storefrontAccessToken)
      : null,
    apiVersion: record.credentials.apiVersion || null,
    authorizedAgentIds: record.authorizedAgentIds,
    enabled: record.enabled,
    billingPlan: record.billingPlan || "free",
  };

  const merchant = await prisma.merchant.upsert({
    where: { storeDomain: domain },
    create: {
      ...data,
      registeredAt: record.registeredAt ? new Date(record.registeredAt) : new Date(),
    },
    update: data,
  });

  logger.info(
    { domain, agentCount: record.authorizedAgentIds.length },
    "[MerchantRepo] Merchant upserted"
  );

  return merchant;
}

/**
 * Get merchant by domain
 */
export async function getMerchantByDomain(
  storeDomain: string
): Promise<MerchantRecord | null> {
  const domain = normalizeDomain(storeDomain);

  const merchant = await prisma.merchant.findUnique({
    where: { storeDomain: domain },
  });

  if (!merchant) return null;

  return dbToRecord(merchant);
}

/**
 * Get merchant ID by domain (for relations)
 */
export async function getMerchantId(storeDomain: string): Promise<string | null> {
  const domain = normalizeDomain(storeDomain);

  const merchant = await prisma.merchant.findUnique({
    where: { storeDomain: domain },
    select: { id: true },
  });

  return merchant?.id || null;
}

/**
 * Delete merchant and all related data (cascades)
 */
export async function deleteMerchant(storeDomain: string): Promise<boolean> {
  const domain = normalizeDomain(storeDomain);

  try {
    await prisma.merchant.delete({
      where: { storeDomain: domain },
    });
    logger.info({ domain }, "[MerchantRepo] Merchant deleted");
    return true;
  } catch {
    return false;
  }
}

/**
 * Update merchant enabled status
 */
export async function setMerchantEnabled(
  storeDomain: string,
  enabled: boolean
): Promise<boolean> {
  const domain = normalizeDomain(storeDomain);

  try {
    await prisma.merchant.update({
      where: { storeDomain: domain },
      data: { enabled },
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Update merchant billing plan
 */
export async function updateMerchantPlan(
  storeDomain: string,
  billingPlan: string
): Promise<boolean> {
  const domain = normalizeDomain(storeDomain);

  try {
    await prisma.merchant.update({
      where: { storeDomain: domain },
      data: { billingPlan },
    });
    logger.info({ domain, billingPlan }, "[MerchantRepo] Plan updated");
    return true;
  } catch {
    return false;
  }
}

/**
 * List all merchants (for admin/migration)
 */
export async function listAllMerchants(): Promise<MerchantRecord[]> {
  const merchants = await prisma.merchant.findMany({
    orderBy: { registeredAt: "desc" },
  });

  return merchants.map(dbToRecord);
}

/**
 * Count merchants by plan
 */
export async function countMerchantsByPlan(): Promise<Record<string, number>> {
  const counts = await prisma.merchant.groupBy({
    by: ["billingPlan"],
    _count: { id: true },
  });

  return counts.reduce(
    (acc, { billingPlan, _count }) => {
      acc[billingPlan] = _count.id;
      return acc;
    },
    {} as Record<string, number>
  );
}
