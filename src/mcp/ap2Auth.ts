/**
 * AP2 Authentication Module
 * Handles AP2 token parsing, verification, and validation
 */

import crypto from "crypto";

// ─── Type Definitions ────────────────────────────────────────────────────

export interface AP2TokenPayload {
  token: string;
  signature: string;
  timestamp: number;
  agent_id: string;
}

// ─── High-Constant-Time Comparison ──────────────────────────────────────

/**
 * HIGH-01 FIX: Constant-time comparison for API key verification.
 * Prevents timing oracle attacks that could brute-force the key one byte
 * at a time by measuring response latency differences.
 */
export function secureCompare(provided: string, expected: string): boolean {
  if (provided.length !== expected.length) {
    // Length mismatch: still perform a dummy comparison to avoid leaking
    // the expected length through early return timing.
    crypto.timingSafeEqual(
      Buffer.from(provided),
      Buffer.from(provided)
    );
    return false;
  }
  return crypto.timingSafeEqual(
    Buffer.from(provided),
    Buffer.from(expected)
  );
}

// ─── AP2 Token Parsing and Verification ─────────────────────────────────

export function parseAP2Token(tokenString: string): AP2TokenPayload | null {
  try {
    const decoded = Buffer.from(tokenString, "base64").toString("utf8");
    const parsed = JSON.parse(decoded);

    if (!parsed.token || !parsed.signature || !parsed.timestamp || !parsed.agent_id) {
      return null;
    }

    return parsed as AP2TokenPayload;
  } catch {
    return null;
  }
}

export function verifyAP2Signature(
  payload: AP2TokenPayload,
  publicKey: string
): { valid: boolean; error?: string } {
  const AP2_PUBLIC_KEY = process.env.AP2_PUBLIC_KEY || publicKey;

  if (!AP2_PUBLIC_KEY) {
    return { valid: false, error: "AP2 public key not configured" };
  }

  const maxAgeMs = 5 * 60 * 1000;
  const tokenAge = Date.now() - payload.timestamp;

  if (tokenAge > maxAgeMs) {
    return { valid: false, error: "AP2 token has expired" };
  }

  if (tokenAge < 0) {
    return { valid: false, error: "AP2 token timestamp is in the future" };
  }

  try {
    const dataToVerify = `${payload.token}:${payload.timestamp}:${payload.agent_id}`;

    const verifier = crypto.createVerify("SHA256");
    verifier.update(dataToVerify);
    verifier.end();

    const isValid = verifier.verify(AP2_PUBLIC_KEY, payload.signature, "base64");

    if (!isValid) {
      return { valid: false, error: "Invalid AP2 signature" };
    }

    return { valid: true };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    return { valid: false, error: `AP2 verification failed: ${errorMessage}` };
  }
}

export function validateAP2Token(
  tokenString: string
): { valid: boolean; payload?: AP2TokenPayload; error?: string } {
  // AP2_SKIP_VERIFICATION escape hatch has been REMOVED (Phase 3 lockdown).
  // AP2 token verification is always enforced in all environments.

  const payload = parseAP2Token(tokenString);

  if (!payload) {
    return { valid: false, error: "Malformed or invalid AP2 token format" };
  }

  const verification = verifyAP2Signature(payload, "");

  if (!verification.valid) {
    return { valid: false, error: verification.error };
  }

  return { valid: true, payload };
}
