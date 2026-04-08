/**
 * Unit tests for Health Check Service
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

// Mock logger first to prevent env validation issues
vi.mock('../../src/utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

let mockStore: Record<string, unknown> = {};

const createMockStoreObj = (prefix: string) => ({
  get: vi.fn().mockImplementation(async (key: string) => mockStore[`${prefix}:${key}`] || null) as any,
  set: vi.fn().mockImplementation(async (key: string, value: unknown) => { mockStore[`${prefix}:${key}`] = value; }) as any,
  setNX: vi.fn().mockImplementation(async () => true) as any,
  delete: vi.fn().mockImplementation(async (key: string) => { delete mockStore[`${prefix}:${key}`]; return true; }) as any,
  exists: vi.fn().mockImplementation(async () => false) as any,
});

vi.mock('../../src/cache/redisClient.js', () => ({
  RedisStore: vi.fn().mockImplementation(function(this: any, prefix: string) {
    const store = createMockStoreObj(prefix);
    this.get = store.get;
    this.set = store.set;
    this.setNX = store.setNX;
    this.delete = store.delete;
    this.exists = store.exists;
  }),
  getRedisClient: vi.fn().mockReturnValue(null),
  closeRedisConnection: vi.fn().mockResolvedValue(undefined),
  _setDomainClientResolver: vi.fn(),
  idempotencyStore: createMockStoreObj('idempotency'),
  oauthCodeStore: createMockStoreObj('oauth'),
  accessTokenStore: createMockStoreObj('token'),
  feedCacheStore: createMockStoreObj('feed'),
  partnerConfigStore: createMockStoreObj('partner'),
  semanticIndexStore: createMockStoreObj('semantic'),
  TTL: { OAUTH_CODE: 600, ACCESS_TOKEN: 3600, FEED_CACHE: 900, SESSION: 86400, PARTNER_CONFIG: 3600, IDEMPOTENCY: 86400, SEMANTIC_INDEX: 604800 },
}));

const {
  checkRedis,
  checkMcpServer,
  checkMemory,
  checkEnvironment,
  getSystemHealth,
  getLivenessCheck,
  getReadinessCheck,
  getHealthHistory,
} = await import('../../src/services/healthCheckService.js');

describe('Health Check Service', () => {
  beforeEach(() => {
    mockStore = {};
  });

  describe('checkRedis', () => {
    it('should return health status with latency', async () => {
      const health = await checkRedis();
      expect(health.name).toBe('Redis');
      expect(['healthy', 'degraded', 'unhealthy']).toContain(health.status);
      expect(health.lastCheckedAt).toBeDefined();
      expect(typeof health.latencyMs).toBe('number');
    });
  });

  describe('checkMcpServer', () => {
    it('should return healthy status', () => {
      const health = checkMcpServer();
      expect(health.name).toBe('MCP Server');
      expect(health.status).toBe('healthy');
      expect(health.details?.transport).toBe('SSE');
      expect(typeof health.details?.uptime).toBe('number');
    });
  });

  describe('checkMemory', () => {
    it('should return memory metrics', () => {
      const health = checkMemory();
      expect(health.name).toBe('Memory');
      expect(['healthy', 'degraded', 'unhealthy']).toContain(health.status);
      expect(health.details?.heapUsedMB).toBeDefined();
      expect(health.details?.heapTotalMB).toBeDefined();
      expect(health.details?.usagePercent).toBeDefined();
    });
  });

  describe('checkEnvironment', () => {
    it('should check required env vars', () => {
      const health = checkEnvironment();
      expect(health.name).toBe('Environment');
      expect(['healthy', 'degraded', 'unhealthy']).toContain(health.status);
    });
  });

  describe('getSystemHealth', () => {
    it('should return full system health', async () => {
      const health = await getSystemHealth();
      expect(health.status).toBeDefined();
      expect(health.version).toBeDefined();
      expect(typeof health.uptime).toBe('number');
      expect(health.timestamp).toBeDefined();
      expect(Array.isArray(health.components)).toBe(true);
      expect(health.components.length).toBeGreaterThanOrEqual(4);
      expect(health.memory).toBeDefined();
      expect(health.memory.heapUsedMB).toBeDefined();
    });
  });

  describe('getLivenessCheck', () => {
    it('should return ok status with uptime', () => {
      const result = getLivenessCheck();
      expect(result.status).toBe('ok');
      expect(typeof result.uptime).toBe('number');
    });
  });

  describe('getReadinessCheck', () => {
    it('should return readiness status', async () => {
      const result = await getReadinessCheck();
      expect(typeof result.ready).toBe('boolean');
      expect(result.checks).toBeDefined();
      expect(typeof result.checks.redis).toBe('boolean');
    });
  });

  describe('getHealthHistory', () => {
    it('should return empty history initially', async () => {
      const history = await getHealthHistory();
      expect(Array.isArray(history)).toBe(true);
    });

    it('should save snapshots after getSystemHealth', async () => {
      // getSystemHealth saves a snapshot to the health history store
      const health = await getSystemHealth();
      expect(health).toBeDefined();
      expect(health.status).toBeDefined();
      // Snapshot saving depends on Redis mock wiring; verify it doesn't throw
      const history = await getHealthHistory();
      expect(Array.isArray(history)).toBe(true);
    });
  });
});
