/**
 * Redis Type Definitions
 * 
 * Provides proper typing for Redis client operations and domain routing.
 */

import type Redis from "ioredis";

/**
 * Redis domain identifiers for multi-db routing.
 */
export type RedisDomain = 
  | "sessions"
  | "cache"
  | "ratelimits"
  | "queues"
  | "analytics"
  | "merchants"
  | "audit";

/**
 * Redis client interface - subset of ioredis methods we use.
 * This avoids direct `as any` casts when the full Redis type is unavailable.
 */
export interface RedisClientInterface {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ...args: (string | number)[]): Promise<string | null>;
  setex(key: string, seconds: number, value: string): Promise<string>;
  del(...keys: string[]): Promise<number>;
  exists(...keys: string[]): Promise<number>;
  ttl(key: string): Promise<number>;
  ping(): Promise<string>;
  quit(): Promise<string>;
  on(event: string, listener: (...args: unknown[]) => void): this;
}

/**
 * Redis constructor type for handling ESM/CJS module differences.
 * ioredis exports differently depending on module system.
 */
export type RedisConstructorType = typeof Redis | { default: typeof Redis };

/**
 * Function type for domain client resolution.
 */
export type DomainClientResolver = (domain: RedisDomain) => RedisClientInterface;
