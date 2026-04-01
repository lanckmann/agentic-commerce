/**
 * Database Module Index
 * 
 * Centralized exports for PostgreSQL database access.
 */

// Prisma client and connection management
export {
  prisma,
  connectDatabase,
  disconnectDatabase,
  checkDatabaseHealth,
} from "./prismaClient.js";

// All repositories
export * from "./repositories/index.js";
