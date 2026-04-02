/**
 * Encryption Utilities
 * 
 * AES-256-GCM encryption for sensitive data (credentials, tokens).
 * Uses the same encryption approach as EncryptedRedisStore.
 */

import crypto from "node:crypto";
import { logger } from "../utils/logger.js";
import { isProduction } from "./envValidator.js";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 16;
const AUTH_TAG_LENGTH = 16;

// Cached encryption key and dev-mode generated key
let cachedKey: Buffer | null = null;
let devModeKey: Buffer | null = null;

/**
 * Validate encryption configuration at startup.
 * In production: throws if ENCRYPTION_SECRET is not set.
 * In development: generates a random key and logs a warning.
 * Call this early in app initialization to fail fast.
 */
export function validateEncryptionConfig(): void {
  const secret = process.env.ENCRYPTION_SECRET || process.env.SESSION_SECRET;
  
  if (!secret) {
    if (isProduction()) {
      const errorMsg = 
        "[SECURITY FATAL] ENCRYPTION_SECRET environment variable is required in production. " +
        "Application cannot start without encryption key. " +
        "Generate with: openssl rand -base64 32";
      logger.error(errorMsg);
      throw new Error(errorMsg);
    }
    
    // Development mode: generate ephemeral key
    if (!devModeKey) {
      devModeKey = crypto.randomBytes(32);
      logger.warn(
        "[Encryption] WARNING: No ENCRYPTION_SECRET set. Using randomly generated ephemeral key. " +
        "Data encrypted in this session will NOT be decryptable after restart. " +
        "DO NOT USE IN PRODUCTION!"
      );
    }
  }
}

/**
 * Derive encryption key from environment.
 * In production: requires ENCRYPTION_SECRET, crashes if missing.
 * In development: uses ephemeral random key if secret not set.
 */
function getEncryptionKey(): Buffer {
  // Return cached key if available
  if (cachedKey) {
    return cachedKey;
  }

  const secret = process.env.ENCRYPTION_SECRET || process.env.SESSION_SECRET;
  
  if (!secret) {
    if (isProduction()) {
      // This should never happen if validateEncryptionConfig() was called at startup
      const errorMsg = 
        "[SECURITY FATAL] ENCRYPTION_SECRET is required in production. " +
        "Application must crash to prevent insecure operation.";
      logger.error(errorMsg);
      throw new Error(errorMsg);
    }
    
    // Development mode: use ephemeral key
    if (!devModeKey) {
      devModeKey = crypto.randomBytes(32);
      logger.warn(
        "[Encryption] Using ephemeral random key for development. " +
        "Set ENCRYPTION_SECRET for persistent encryption."
      );
    }
    return devModeKey;
  }
  
  // Derive key with random salt for enhanced security
  const salt = crypto.createHash("sha256").update("agentic-commerce-salt").digest();
  cachedKey = crypto.scryptSync(secret, salt, 32, { N: 16384, r: 8, p: 1 });
  return cachedKey;
}

/**
 * Clear the cached encryption key.
 * Call during key rotation or testing.
 */
export function clearEncryptionKeyCache(): void {
  cachedKey = null;
  devModeKey = null;
  logger.info("[Encryption] Key cache cleared");
}

/**
 * Encrypt a string value using AES-256-GCM
 * Returns base64-encoded string: IV + AuthTag + Ciphertext
 */
export function encrypt(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  
  let encrypted = cipher.update(plaintext, "utf8");
  encrypted = Buffer.concat([encrypted, cipher.final()]);
  
  const authTag = cipher.getAuthTag();
  
  // Combine: IV (16) + AuthTag (16) + Ciphertext
  const combined = Buffer.concat([iv, authTag, encrypted]);
  
  return combined.toString("base64");
}

/**
 * Decrypt a base64-encoded encrypted string
 */
export function decrypt(encryptedBase64: string): string {
  try {
    const key = getEncryptionKey();
    const combined = Buffer.from(encryptedBase64, "base64");
    
    // Extract components
    const iv = combined.subarray(0, IV_LENGTH);
    const authTag = combined.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
    const ciphertext = combined.subarray(IV_LENGTH + AUTH_TAG_LENGTH);
    
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
    decipher.setAuthTag(authTag);
    
    let decrypted = decipher.update(ciphertext);
    decrypted = Buffer.concat([decrypted, decipher.final()]);
    
    return decrypted.toString("utf8");
  } catch (error) {
    logger.error({ error }, "[Encryption] Decryption failed");
    throw new Error("Decryption failed - data may be corrupted or key mismatch");
  }
}

/**
 * Check if a string appears to be encrypted (base64 with correct length structure)
 */
export function isEncrypted(value: string): boolean {
  try {
    const buffer = Buffer.from(value, "base64");
    // Must be at least IV + AuthTag + 1 byte of data
    return buffer.length >= IV_LENGTH + AUTH_TAG_LENGTH + 1;
  } catch {
    return false;
  }
}

/**
 * Generate a secure random token
 */
export function generateSecureToken(length: number = 32): string {
  return crypto.randomBytes(length).toString("base64url");
}

/**
 * Hash a value with SHA-256 (for non-reversible hashing)
 */
export function hashSHA256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}
