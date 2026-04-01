/**
 * Prisma Repository Implementations
 * 
 * PostgreSQL-backed repositories that serve as the source of truth.
 * These can be wrapped with CachedRepository for Redis caching.
 */

export { PrismaMerchantRepository } from "./PrismaMerchantRepository.js";
export { PrismaAuditLogRepository } from "./PrismaAuditLogRepository.js";
